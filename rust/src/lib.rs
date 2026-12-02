//! Hot-loop kernels for the Living World. No dependencies, no_std, hand-written C ABI.
//! JS owns all state; it passes byte offsets into this module's linear memory.
//! Every kernel mirrors a JS reference implementation (js/nn.js, js/civ.js `sense`) and is
//! equivalence-tested against it in tests/unit/kernels.test.js.
#![no_std]

use core::arch::wasm32::*;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

// ---------------------------------------------------------------- memory
// JS supplies the (fixed-size, imported) memory and keeps its own free lists, so memory never grows
// and typed-array views on it never detach. `alloc` is a bump pointer above the linker's heap base.
extern "C" {
    static __heap_base: u8;
}
static mut BUMP: usize = 0;

/// Returns a 16-byte aligned offset, or 0 when the memory is exhausted (JS then falls back to plain arrays).
#[no_mangle]
pub extern "C" fn alloc(bytes: usize) -> usize {
    unsafe {
        if BUMP == 0 {
            BUMP = &__heap_base as *const u8 as usize;
        }
        let p = (BUMP + 15) & !15;
        let end = p + bytes;
        if end > memory_size(0) * 65536 {
            return 0;
        }
        BUMP = end;
        p
    }
}

// ---------------------------------------------------------------- math
/// exp(x) in f64: x = k*ln2 + r, Taylor on |r| <= 0.35 (10 terms, ~1e-10 relative error: far below float32 rounding).
#[inline]
fn exp(x: f64) -> f64 {
    const LN2: f64 = core::f64::consts::LN_2;
    let kf = {
        let t = x / LN2;
        if t >= 0.0 { (t + 0.5) as i64 } else { -((-t + 0.5) as i64) }
    };
    let r = x - kf as f64 * LN2;
    // Horner form of the Taylor series (reciprocal factorials are constants: no divisions)
    let sum = 1.0 + r * (1.0 + r * (1.0 / 2.0 + r * (1.0 / 6.0 + r * (1.0 / 24.0 + r * (1.0 / 120.0 + r * (1.0 / 720.0 + r * (1.0 / 5040.0 + r * (1.0 / 40320.0 + r * (1.0 / 362880.0)))))))));      // |r| <= 0.35: error below 1e-10
    // 2^k via the exponent bits (k is clamped by the caller)
    let scale = f64::from_bits(((kf + 1023) as u64) << 52);
    sum * scale
}

#[inline]
fn tanh(x: f64) -> f64 {
    if x > 19.0 {
        1.0
    } else if x < -19.0 {
        -1.0
    } else if x.abs() < 1e-5 {
        x - x * x * x / 3.0
    } else {
        let e = exp(2.0 * x);
        (e - 1.0) / (e + 1.0)
    }
}

#[no_mangle]
pub extern "C" fn k_tanh(x: f64) -> f64 {
    tanh(x)
}

// ---------------------------------------------------------------- neural network
/// Dense tanh network, layer by layer, f64 accumulation (matches js/nn.js `forward`).
/// `sizes`: u32[n_layers]; `genome`: f32 weights laid out [for each neuron: nin weights, bias];
/// `acts`: f32 activations, layer 0 (the input) first, all layers contiguous.
#[no_mangle]
pub unsafe extern "C" fn nn_forward(sizes: *const u32, n_layers: usize, genome: *const f32, acts: *mut f32) {
    let mut g = genome;
    let mut x = acts;
    for l in 1..n_layers {
        let nin = *sizes.add(l - 1) as usize;
        let nout = *sizes.add(l) as usize;
        let y = x.add(nin);
        for j in 0..nout {
            // SIMD: f32x4 multiply-accumulate with two accumulators (tolerance ~1e-6 vs the f64 JS reference)
            let mut va = f32x4_splat(0.0);
            let mut vb = f32x4_splat(0.0);
            let mut i = 0;
            while i + 8 <= nin {
                va = f32x4_add(va, f32x4_mul(v128_load(g.add(i) as *const v128), v128_load(x.add(i) as *const v128)));
                vb = f32x4_add(vb, f32x4_mul(v128_load(g.add(i + 4) as *const v128), v128_load(x.add(i + 4) as *const v128)));
                i += 8;
            }
            let v = f32x4_add(va, vb);
            let mut acc = (f32x4_extract_lane::<0>(v) + f32x4_extract_lane::<1>(v)) + (f32x4_extract_lane::<2>(v) + f32x4_extract_lane::<3>(v));
            while i < nin {
                acc += *g.add(i) * *x.add(i);
                i += 1;
            }
            let s = acc as f64 + *g.add(nin) as f64;
            *y.add(j) = tanh(s) as f32;
            g = g.add(nin + 1);
        }
        x = y;
    }
}

// ---------------------------------------------------------------- tile scan
/// Nearest food / wood / stone / water / hospital / market / home-or-fire around (px, py),
/// radius `r` (square window, circular cut d2 <= `d2max`). Mirrors the loop in `World.sense`.
/// `btype`: 0 none, 1 hospital, 2 market, 3 house or fire, 4 other.
/// Writes 24 f64s to `out`: [dist2, dx, dy, amount] x {food, wood, stone}, [dist2, dx, dy] x {water, home, hospital, market}.
#[no_mangle]
pub unsafe extern "C" fn scan_tiles(
    food: *const f32, wood: *const f32, stone: *const f32, terrain: *const u8, btype: *const u8,
    w: i32, h: i32, px: i32, py: i32, r: i32, d2max: i32, out: *mut f64,
) {
    let (mut bf, mut fx, mut fy, mut fa) = (1e9f64, 0i32, 0i32, 0.0f64);
    let (mut bw, mut wx, mut wy, mut wa) = (1e9f64, 0i32, 0i32, 0.0f64);
    let (mut bs, mut sx, mut sy, mut sa) = (1e9f64, 0i32, 0i32, 0.0f64);
    let (mut bq, mut qx, mut qy) = (1e9f64, 0i32, 0i32);
    let (mut bb, mut hx, mut hy) = (1e9f64, 0i32, 0i32);
    let (mut bh, mut hox, mut hoy) = (1e9f64, 0i32, 0i32);
    let (mut bm, mut mkx, mut mky) = (1e9f64, 0i32, 0i32);
    for dy in -r..=r {
        let y = py + dy;
        if y < 0 || y >= h { continue; }
        for dx in -r..=r {
            let x = px + dx;
            if x < 0 || x >= w { continue; }
            let d2i = dx * dx + dy * dy;
            if d2i > d2max { continue; }
            let d2 = d2i as f64;
            let i = (y * w + x) as usize;
            let f = *food.add(i);
            if f > 0.5 && d2 < bf { bf = d2; fx = dx; fy = dy; fa = f as f64; }
            let wd = *wood.add(i);
            if wd > 1.0 && d2 < bw { bw = d2; wx = dx; wy = dy; wa = wd as f64; }
            let st = *stone.add(i);
            if st > 1.0 && d2 < bs { bs = d2; sx = dx; sy = dy; sa = st as f64; }
            if *terrain.add(i) <= 1 && d2 < bq { bq = d2; qx = dx; qy = dy; }
            match *btype.add(i) {
                1 => if d2 < bh { bh = d2; hox = dx; hoy = dy; },
                2 => if d2 < bm { bm = d2; mkx = dx; mky = dy; },
                3 => if d2 < bb { bb = d2; hx = dx; hy = dy; },
                _ => {}
            }
        }
    }
    let o = [
        bf, fx as f64, fy as f64, fa, bw, wx as f64, wy as f64, wa, bs, sx as f64, sy as f64, sa,
        bq, qx as f64, qy as f64, bb, hx as f64, hy as f64, bh, hox as f64, hoy as f64, bm, mkx as f64, mky as f64,
    ];
    for (k, v) in o.iter().enumerate() { *out.add(k) = *v; }
}

// ---------------------------------------------------------------- neighbour grid
// A uniform 7x7-tile grid over a snapshot of everyone's position, rebuilt once per tick (counting sort, stable),
// then queried once per deciding person. Cell key and visiting order mirror the JS `grid` Map exactly (key = gy*64+gx,
// cells in row-major order, people in insertion order), so ties break the same way.
const NCELL: usize = 64 * 32;
static mut CELL_START: [u32; NCELL + 1] = [0; NCELL + 1];
static mut CELL_ITEMS: [u32; 8192] = [0; 8192];
static mut N_PEOPLE: usize = 0;
static mut XS: *const f64 = core::ptr::null();
static mut YS: *const f64 = core::ptr::null();
static mut FL: *const u8 = core::ptr::null();

/// Flags: bit0 female, bit1 can-be-a-mate (adult, not pregnant), bit2 ready to mate (cooldown 0), bit3 wanted, bit4 hurt or ill.
#[no_mangle]
pub unsafe extern "C" fn neigh_build(n: usize, xs: *const f64, ys: *const f64, flags: *const u8) -> i32 {
    if n > 8192 { return 0; }
    XS = xs; YS = ys; FL = flags; N_PEOPLE = n;
    let start = &mut *core::ptr::addr_of_mut!(CELL_START);
    let items = &mut *core::ptr::addr_of_mut!(CELL_ITEMS);
    let mut keys = [0u16; 8192];
    for c in start.iter_mut() { *c = 0; }
    for i in 0..n {
        let k = (((*ys.add(i) / 7.0) as i32 as usize) * 64 + ((*xs.add(i) / 7.0) as i32 as usize)).min(NCELL - 1);
        keys[i] = k as u16;
        start[k + 1] += 1;
    }
    for c in 0..NCELL { start[c + 1] += start[c]; }
    let mut fill = [0u32; NCELL];
    for i in 0..n {
        let k = keys[i] as usize;
        items[(start[k] + fill[k]) as usize] = i as u32;
        fill[k] += 1;
    }
    1
}

/// Scans the 3x3 cells around person `me` at live position (px, py). Writes 14 f64s to `out`:
/// crowd, [dist2, dx, dy] nearest person, [dist2, dx, dy, ready] nearest mate, [dist2, dx, dy] nearest wanted, [dist2, dx, dy] nearest hurt.
#[no_mangle]
pub unsafe extern "C" fn neigh_query(me: usize, px: f64, py: f64, female: i32, out: *mut f64) {
    let start = &*core::ptr::addr_of!(CELL_START);
    let items = &*core::ptr::addr_of!(CELL_ITEMS);
    let cx = (px / 7.0) as i32;
    let cy = (py / 7.0) as i32;
    let mut crowd = 0.0f64;
    let (mut pd, mut pxo, mut pyo) = (1e9f64, 0.0f64, 0.0f64);
    let (mut md, mut mxo, mut myo, mut mok) = (1e9f64, 0.0f64, 0.0f64, 0.0f64);
    let (mut td, mut txo, mut tyo) = (1e9f64, 0.0f64, 0.0f64);
    let (mut ad, mut axo, mut ayo) = (1e9f64, 0.0f64, 0.0f64);
    for gy in (cy - 1)..=(cy + 1) {
        if gy < 0 { continue; }
        for gx in (cx - 1)..=(cx + 1) {
            if gx < 0 || gx >= 64 { continue; }
            let k = gy as usize * 64 + gx as usize;
            if k >= NCELL { continue; }
            let mut s = start[k] as usize;
            let e = start[k + 1] as usize;
            while s < e {
                let o = items[s] as usize;
                s += 1;
                if o == me { continue; }
                let dx = *XS.add(o) - px;
                let dy = *YS.add(o) - py;
                let d2 = dx * dx + dy * dy;
                let f = *FL.add(o);
                if d2 < 16.0 { crowd += 1.0; }
                if d2 < pd { pd = d2; pxo = dx; pyo = dy; }
                if ((f & 1) != 0) != (female != 0) && d2 < md && (f & 2) != 0 { md = d2; mxo = dx; myo = dy; mok = if (f & 4) != 0 { 1.0 } else { 0.3 }; }
                if d2 < td && (f & 8) != 0 { td = d2; txo = dx; tyo = dy; }
                if (f & 16) != 0 && d2 < ad { ad = d2; axo = dx; ayo = dy; }
            }
        }
    }
    let o = [crowd, pd, pxo, pyo, md, mxo, myo, mok, td, txo, tyo, ad, axo, ayo];
    for (k, v) in o.iter().enumerate() { *out.add(k) = *v; }
}

/// The `max` nearest people (sorted by distance) within sqrt(r2) of (px, py), as snapshot indices and squared distances.
/// Returns how many were found. Same 3x3 cell scan as `neigh_query`, so JS only has to look at the few that matter.
#[no_mangle]
pub unsafe extern "C" fn neigh_list(me: usize, px: f64, py: f64, r2: f64, out_idx: *mut u32, out_d: *mut f32, max: usize) -> usize {
    let start = &*core::ptr::addr_of!(CELL_START);
    let items = &*core::ptr::addr_of!(CELL_ITEMS);
    let cx = (px / 7.0) as i32;
    let cy = (py / 7.0) as i32;
    let mut n = 0usize;
    for gy in (cy - 1)..=(cy + 1) {
        if gy < 0 { continue; }
        for gx in (cx - 1)..=(cx + 1) {
            if gx < 0 || gx >= 64 { continue; }
            let k = gy as usize * 64 + gx as usize;
            if k >= NCELL { continue; }
            let mut s = start[k] as usize;
            let e = start[k + 1] as usize;
            while s < e {
                let o = items[s] as usize;
                s += 1;
                if o == me { continue; }
                let dx = *XS.add(o) - px;
                let dy = *YS.add(o) - py;
                let d2 = dx * dx + dy * dy;
                if d2 >= r2 { continue; }
                let d = d2 as f32;
                if n == max && d >= *out_d.add(n - 1) { continue; }
                let mut j = if n < max { n } else { n - 1 };
                while j > 0 && *out_d.add(j - 1) > d { *out_d.add(j) = *out_d.add(j - 1); *out_idx.add(j) = *out_idx.add(j - 1); j -= 1; }
                *out_d.add(j) = d; *out_idx.add(j) = o as u32;
                if n < max { n += 1; }
            }
        }
    }
    n
}

// ================================================================ ecology and geography kernels
/// One regrowth round for every tile (the simulation calls it every 15 ticks): crops and wild food grow back towards their maximum,
/// wood and stone slowly regenerate. Same arithmetic as the JS reference, in f64, stored as f32.
#[no_mangle]
pub unsafe extern "C" fn regrow(
    n: usize, food: *mut f32, fmax: *const f32, wood: *mut f32, wmax: *const f32, stone: *mut f32, smax: *const f32, farm: *const u8,
    farm_rate: f64, wild_rate: f64, wood_rate: f64, stone_rate: f64,
) {
    for i in 0..n {
        let fm = *fmax.add(i) as f64;
        let f = *food.add(i) as f64;
        if *farm.add(i) != 0 {
            if f < fm { let v = f + farm_rate; *food.add(i) = (if v < fm { v } else { fm }) as f32; }
        } else if f < fm {
            let v = f + wild_rate;
            *food.add(i) = (if v < fm { v } else { fm }) as f32;
        }
        let wm = *wmax.add(i) as f64;
        let w = *wood.add(i) as f64;
        if w < wm { let v = w + wood_rate; *wood.add(i) = (if v < wm { v } else { wm }) as f32; }
        let sm = *smax.add(i) as f64;
        let s = *stone.add(i) as f64;
        if s < sm { let v = s + stone_rate; *stone.add(i) = (if v < sm { v } else { sm }) as f32; }
    }
}

/// Territory: every land tile belongs to the nation whose stamp (circle) is nearest. `stamps` holds x, y, radius, nation per entry, in the
/// order they must be applied (ties go to the earlier stamp, as in the JS reference). `best` is scratch (f32 per tile).
#[no_mangle]
pub unsafe extern "C" fn territory(terrain: *const u8, own: *mut u8, best: *mut f32, w: i32, h: i32, stamps: *const i32, count: usize) {
    let n = (w * h) as usize;
    for i in 0..n { *own.add(i) = 0; *best.add(i) = 1e9; }
    for k in 0..count {
        let x = *stamps.add(k * 4);
        let y = *stamps.add(k * 4 + 1);
        let r = *stamps.add(k * 4 + 2);
        let nid = *stamps.add(k * 4 + 3) as u8;
        let r2 = r * r;
        for dy in -r..=r {
            let yy = y + dy;
            if yy < 0 || yy >= h { continue; }
            for dx in -r..=r {
                let xx = x + dx;
                if xx < 0 || xx >= w { continue; }
                let d2 = dx * dx + dy * dy;
                if d2 > r2 { continue; }
                let i = (yy * w + xx) as usize;
                if *terrain.add(i) < 2 { continue; }
                let d = d2 as f32;
                if d < *best.add(i) { *best.add(i) = d; *own.add(i) = nid; }
            }
        }
    }
}

/// Breadth-first route over sea tiles (8-neighbour, never cutting a land corner). `sea` is 1 where a ship can sail, `goal` 1 at destination tiles.
/// `par` and `queue` are scratch i32 buffers (one entry per tile). Returns the goal tile reached or -1; follow `par` back to the start (-1).
#[no_mangle]
pub unsafe extern "C" fn sea_bfs(sea: *const u8, goal: *const u8, w: i32, h: i32, start: i32, par: *mut i32, queue: *mut i32) -> i32 {
    let n = (w * h) as usize;
    for i in 0..n { *par.add(i) = -2; }
    if *sea.add(start as usize) == 0 { return -1; }
    let (mut head, mut tail) = (0usize, 0usize);
    *queue.add(tail) = start; tail += 1; *par.add(start as usize) = -1;
    let nb: [(i32, i32); 8] = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)];
    while head < tail {
        let i = *queue.add(head); head += 1;
        if *goal.add(i as usize) != 0 { return i; }
        let x = i % w;
        let y = i / w;
        for &(dx, dy) in nb.iter() {
            let xx = x + dx;
            let yy = y + dy;
            if xx < 0 || yy < 0 || xx >= w || yy >= h { continue; }
            let j = yy * w + xx;
            if *par.add(j as usize) != -2 || *sea.add(j as usize) == 0 { continue; }
            if dx != 0 && dy != 0 && (*sea.add((y * w + xx) as usize) == 0 || *sea.add((yy * w + x) as usize) == 0) { continue; }
            *par.add(j as usize) = i;
            *queue.add(tail) = j; tail += 1;
        }
    }
    -1
}

// World generator: continents shaped by the map type, domain-warped noise with mountain ranges, climate (temperature from latitude and
// altitude, moisture from the sea and noise), nine biomes, drainage-correct rivers (priority-flood) and natural lakes.
// Pure function of (seed, options): returns tile arrays for the simulation plus a smooth elevation field the renderer upsamples.
(function (G) {
  let W = 128, H = 84, N = W * H, AF = 1, RS = 1; const T = { DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, FOREST: 4, HILL: 5, MOUNT: 6 };
  const B = { deep: 0, water: 1, beach: 2, desert: 3, grass: 4, savanna: 5, forest: 6, taiga: 7, tundra: 8, jungle: 9, hills: 10, mount: 11 };
  const BIOME_NAME = ['Deep sea', 'Shallows', 'Beach', 'Desert', 'Grassland', 'Savanna', 'Forest', 'Taiga', 'Tundra', 'Jungle', 'Hills', 'Mountains'];

  // ---------------------------------------------------------------- noise
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function vnoise(x, y, s) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hash(ix, iy, s) * (1 - u) + hash(ix + 1, iy, s) * u) * (1 - v) + (hash(ix, iy + 1, s) * (1 - u) + hash(ix + 1, iy + 1, s) * u) * v; }
  function fbm(x, y, s, oct = 4) { let a = 1, f = 1, t = 0, n = 0; for (let o = 0; o < oct; o++) { t += a * vnoise(x * f, y * f, s + o * 17); n += a; a *= 0.5; f *= 2; } return t / n; }
  const smooth = t => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  function prng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------------------------------------------------------------- map types: where land wants to be
  // water: default share of the map that is sea; blobs(rnd) -> [{x,y,rx,ry}] in tile units
  const TYPES = {
    continents: { name: 'Continents', water: 0.60, desc: 'Three or four continents with seas between them.', blobs: r => scatter(r, Math.round(4 * Math.sqrt(AF)), 0.16 * RS, 0.2 * RS) },
    pangaea: { name: 'Pangaea', water: 0.50, desc: 'One huge supercontinent: everyone shares the land.', blobs: r => [{ x: W / 2 + (r() - 0.5) * 10, y: H / 2 + (r() - 0.5) * 6, rx: W * 0.36, ry: H * 0.38 }, ...scatter(r, Math.round(2 * Math.sqrt(AF)), 0.1 * RS, 0.12 * RS)] },
    twin: { name: 'Twin continents', water: 0.58, desc: 'Two large continents facing each other across an ocean.', blobs: r => [{ x: W * 0.27, y: H * (0.42 + r() * 0.16), rx: W * 0.2, ry: H * 0.34 }, { x: W * 0.73, y: H * (0.42 + r() * 0.16), rx: W * 0.2, ry: H * 0.34 }] },
    islands: { name: 'Large islands', water: 0.68, desc: 'A scatter of big islands: sea trade and naval power matter.', blobs: r => scatter(r, Math.round(9 * Math.sqrt(AF)), 0.09 * RS, 0.14 * RS) },
    archipelago: { name: 'Archipelago', water: 0.76, desc: 'Many small islands and little land: tight, crowded, seafaring worlds.', blobs: r => scatter(r, Math.round(22 * Math.sqrt(AF)), 0.04 * RS, 0.075 * RS) },
    inland: { name: 'Inland sea', water: 0.50, desc: 'A ring of land around a great inland sea.', ring: true, blobs: () => [] },
    lakes: { name: 'Lake lands', water: 0.34, desc: 'Mostly land, broken by many lakes and rivers.', blobs: r => [{ x: W / 2, y: H / 2, rx: W * 0.5, ry: H * 0.5 }] },
  };
  function scatter(r, n, lo, hi) {                        // blobs kept apart by rejection sampling
    const out = []; for (let k = 0, tries = 0; out.length < n && tries < 1500; tries++) { const b = { x: W * (0.12 + r() * 0.76), y: H * (0.14 + r() * 0.72), rx: W * (lo + r() * (hi - lo)) }; b.ry = b.rx * (0.7 + r() * 0.5) * (W / H) * 0.62;
      if (out.every(o => Math.hypot((o.x - b.x) / (o.rx + b.rx), (o.y - b.y) / (o.ry + b.ry)) > (AF > 1.5 ? 1.0 : 0.78))) out.push(b); void k; } return out; }

  function generate(opts = {}) {
    W = opts.W || 128; H = opts.H || 84; N = W * H; AF = N / 10752; RS = 1 / Math.pow(AF, 0.25);
    const seed = opts.seed || 1, typeKey = TYPES[opts.mapType] ? opts.mapType : 'continents', type = TYPES[typeKey];
    const waterFrac = Math.max(0.3, Math.min(0.85, opts.water != null ? opts.water : type.water)), rnd = prng(seed * 31 + 7), blobs = type.blobs(rnd);
    const E = new Float32Array(N), terrain = new Uint8Array(N), biome = new Uint8Array(N), river = new Uint8Array(N), temp = new Float32Array(N), moist = new Float32Array(N);

    // 1. elevation: land mask (by map type) + warped fractal noise + ridged mountain ranges
    const maskAt = (x, y) => {
      let m = 0; if (type.ring) { const dx = (x - W / 2) / (W * 0.46), dy = (y - H / 2) / (H * 0.46), d = Math.hypot(dx, dy); m = smooth(1 - Math.abs(d - 0.66) / 0.3); }
      else for (const b of blobs) { const d = Math.hypot((x - b.x) / b.rx, (y - b.y) / b.ry); m = Math.max(m, smooth(1.12 - d)); }
      const ex = Math.min(x, W - 1 - x) / (W * 0.1), ey = Math.min(y, H - 1 - y) / (H * 0.1); return m * smooth(Math.min(ex, ey, 1));      // the sea always surrounds the map
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const wx = x + (fbm(x / 22, y / 22, seed + 3, 3) - 0.5) * 16, wy = y + (fbm(x / 22 + 90, y / 22 + 90, seed + 5, 3) - 0.5) * 12;
      const m = maskAt(wx, wy), n = fbm(wx / 11, wy / 11, seed, 5), ridge = 1 - Math.abs(2 * fbm(wx / 17 + 50, wy / 17, seed + 11, 4) - 1);
      E[y * W + x] = m * 0.7 + (n - 0.5) * 0.6 + 0.16 + Math.pow(ridge, 3) * 0.3 * smooth(m * 1.6 - 0.3);
    }
    // sea level from the chosen water share, so every seed has the same land area whatever the noise does
    const sorted = Float32Array.from(E).sort(), sea = sorted[Math.floor(waterFrac * (N - 1))];
    const landE = []; for (let i = 0; i < N; i++) if (E[i] > sea + 0.03) landE.push(E[i]); landE.sort((a, b) => a - b); const q = f => landE.length ? landE[Math.floor(f * (landE.length - 1))] : 1, hillAt = q(0.8), mountAt = q(0.93);

    // 2. distance to water (chamfer) for moisture
    const dist = new Float32Array(N).fill(99); for (let i = 0; i < N; i++) if (E[i] <= sea) dist[i] = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (x) dist[i] = Math.min(dist[i], dist[i - 1] + 1); if (y) dist[i] = Math.min(dist[i], dist[i - W] + 1); }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (x < W - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1); if (y < H - 1) dist[i] = Math.min(dist[i], dist[i + W] + 1); }

    // 3. climate and biomes
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, ny = Math.abs(y / (H - 1) * 2 - 1), e = E[i], alt = Math.max(0, (e - sea) / Math.max(0.01, 1 - sea));
      temp[i] = Math.max(0, Math.min(1, 0.92 - 0.8 * Math.pow(ny, 1.25) - 0.45 * alt + (fbm(x / 16 + 300, y / 16, seed + 21, 3) - 0.5) * 0.22));
      moist[i] = Math.max(0, Math.min(1, 0.62 * fbm(x / 13 + 500, y / 13, seed + 33, 4) + 0.45 * Math.exp(-dist[i] / 7) + 0.1));
      let t, b;
      if (e <= sea - 0.075) { t = T.DEEP; b = B.deep; } else if (e <= sea) { t = T.WATER; b = B.water; } else if (e < sea + 0.03) { t = T.SAND; b = B.beach; }
      else if (e >= mountAt) { t = T.MOUNT; b = B.mount; } else if (e >= hillAt) { t = T.HILL; b = B.hills; }
      else { const tp = temp[i], ms = moist[i];
        if (tp < 0.2) { t = T.GRASS; b = B.tundra; } else if (tp < 0.34) { if (ms > 0.45) { t = T.FOREST; b = B.taiga; } else { t = T.GRASS; b = B.tundra; } }
        else if (ms < 0.3 && tp > 0.5) { t = T.SAND; b = B.desert; } else if (ms < 0.42) { t = T.GRASS; b = B.savanna; }
        else if (ms > 0.62 && tp > 0.7) { t = T.FOREST; b = B.jungle; } else if (ms > 0.52) { t = T.FOREST; b = B.forest; } else { t = T.GRASS; b = B.grass; } }
      terrain[i] = t; biome[i] = b;
    }

    // 4. drainage: priority-flood from the sea gives every land tile a downhill neighbour that reaches the water; depressions become lakes
    const filled = Float32Array.from(E), down = new Int32Array(N).fill(-1), seen = new Uint8Array(N), heap = []; const push = i => { heap.push(i); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (filled[heap[p]] <= filled[heap[c]]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { let l = 2 * c + 1, r = l + 1, m = c; if (l < heap.length && filled[heap[l]] < filled[heap[m]]) m = l; if (r < heap.length && filled[heap[r]] < filled[heap[m]]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    for (let i = 0; i < N; i++) if (terrain[i] <= T.WATER) { seen[i] = 1; push(i); }
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    while (heap.length) { const i = pop(), x = i % W, y = (i / W) | 0; for (const [dx, dy] of nb) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (seen[j]) continue; seen[j] = 1; down[j] = i; filled[j] = Math.max(E[j], filled[i] + 1e-4); push(j); } }
    const flow = new Uint16Array(N);                                                                                  // sources are high, wet land; each follows `down` to the sea
    const srcs = []; for (let i = 0; i < N; i++) if (terrain[i] >= T.GRASS && E[i] > sea + (1 - sea) * 0.38 && moist[i] > 0.3) srcs.push(i); const want = Math.round((typeKey === 'pangaea' || typeKey === 'lakes' ? 12 : 8) * (1 - waterFrac + 0.4) * AF);
    for (let k = srcs.length; k > 1; k--) { const j = Math.floor(rnd() * k); [srcs[k - 1], srcs[j]] = [srcs[j], srcs[k - 1]]; }
    const picked = []; for (const s0 of srcs) { if (picked.length >= want) break; const x = s0 % W, y = (s0 / W) | 0; if (picked.every(p => Math.hypot((p % W) - x, ((p / W) | 0) - y) > 9)) picked.push(s0); }
    for (const s0 of picked) { let i = s0, guard = 0; while (i >= 0 && terrain[i] > T.WATER && guard++ < 260) { flow[i]++; i = down[i]; } }
    for (let i = 0; i < N; i++) if (flow[i]) { river[i] = Math.min(255, flow[i]); if (terrain[i] >= T.SAND && terrain[i] <= T.FOREST && (flow[i] >= 2 || terrain[i] <= T.SAND)) { terrain[i] = T.WATER; biome[i] = B.water; } E[i] = Math.min(E[i], sea - 0.02); }
    for (let i = 0; i < N; i++) if (terrain[i] >= T.SAND && terrain[i] <= T.FOREST && filled[i] - E[i] > 0.035) { terrain[i] = T.WATER; biome[i] = B.water; river[i] = river[i] || 1; E[i] = Math.min(E[i], sea - 0.02); }   // lakes

    // 5. what each tile can grow
    const fmax = new Float32Array(N), wmax = new Float32Array(N), smax = new Float32Array(N), riverside = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (river[i] || terrain[i] === T.WATER) { const x = i % W, y = (i / W) | 0; for (const [dx, dy] of nb.slice(0, 4)) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) riverside[yy * W + xx] = 1; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, r = hash(x, y, seed + 5), b = biome[i];
      if (terrain[i] === T.WATER) fmax[i] = river[i] ? 5 : 0; else if (b === B.beach) fmax[i] = 1.2; else if (b === B.desert) fmax[i] = 0.6; else if (b === B.grass) fmax[i] = 4.5 + r; else if (b === B.savanna) fmax[i] = 3.4 + r;
      else if (b === B.tundra) fmax[i] = 1.6; else if (b === B.forest) { fmax[i] = 5.5; wmax[i] = 10 + r * 4; } else if (b === B.taiga) { fmax[i] = 3.5; wmax[i] = 8 + r * 3; } else if (b === B.jungle) { fmax[i] = 6; wmax[i] = 14 + r * 4; }
      else if (b === B.hills) { fmax[i] = 2; wmax[i] = 3; smax[i] = 8 + r * 3; } else if (b === B.mount) smax[i] = 16 + r * 6;
      if (riverside[i] && terrain[i] !== T.WATER && fmax[i] > 0) fmax[i] *= 1.3; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (terrain[i] < T.SAND) continue; const coast = (x > 0 && terrain[i - 1] <= T.WATER && !river[i - 1]) || (x < W - 1 && terrain[i + 1] <= T.WATER && !river[i + 1]) || (y > 0 && terrain[i - W] <= T.WATER && !river[i - W]) || (y < H - 1 && terrain[i + W] <= T.WATER && !river[i + W]); if (coast && terrain[i] <= T.FOREST) fmax[i] = fmax[i] * 1.2 + 1.9; }   // fishing and shellfish on the shore

    const FB = G.FOOD_BOOST || 1; if (FB !== 1) for (let i = 0; i < N; i++) if (terrain[i] >= T.SAND) fmax[i] *= FB;
    // 6. report: land share and the biggest landmass
    let land = 0; for (let i = 0; i < N; i++) if (terrain[i] >= T.SAND) land++;
    return { terrain, biome, river, elev: E, sea, temp, moist, fmax, wmax, smax, type: typeKey, water: waterFrac, land: land / N, T, B, W, H };
  }

  // landmasses (4-connected): sizes, largest first
  function landmasses(terrain) { const seen = new Uint8Array(N), sizes = [];
    for (let s = 0; s < N; s++) { if (seen[s] || terrain[s] < T.SAND) continue; let n = 0; const st = [s]; seen[s] = 1; while (st.length) { const i = st.pop(); n++; const x = i % W, y = (i / W) | 0; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !seen[j] && terrain[j] >= T.SAND) { seen[j] = 1; st.push(j); } } sizes.push(n); }
    return sizes.sort((a, b) => b - a); }

  G.WorldGen = { generate, landmasses, TYPES, BIOME_NAME, B, hash, vnoise, fbm };
})(typeof window !== 'undefined' ? window : globalThis);

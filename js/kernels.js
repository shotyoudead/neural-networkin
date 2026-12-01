// Loader for the Rust/WebAssembly kernels (rust/src/lib.rs). Optional: if WebAssembly or the module is missing,
// everything runs on the pure-JS reference code. The memory is imported and fixed-size, so views never detach.
(function (G) {
  const K = { ok: false, enabled: true };
  const PAGES = 2048;                                                                         // 128 MB virtual, committed lazily
  const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
  const attach = (inst, memory, len) => { K.mem = memory; K.x = inst.exports; K.ok = true; K.bytes = len; };
  K.ready = Promise.resolve(K);
  try {
    if (typeof WebAssembly !== 'undefined' && G.CIV_WASM_B64) {
      const b64 = G.CIV_WASM_B64, bin = isNode ? Uint8Array.from(Buffer.from(b64, 'base64')) : Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const memory = new WebAssembly.Memory({ initial: PAGES, maximum: PAGES });
      if (isNode) attach(new WebAssembly.Instance(new WebAssembly.Module(bin), { env: { memory } }), memory, bin.length);
      else K.ready = WebAssembly.instantiate(bin, { env: { memory } }).then(r => { attach(r.instance, memory, bin.length); return K; }, e => { K.error = String(e); return K; });   // browsers refuse synchronous compiles of modules over 4 KB on the main thread
    }
  } catch (e) { K.error = String(e); }
  const free = new Map(), reg = typeof FinalizationRegistry !== 'undefined' ? new FinalizationRegistry(([off, n]) => release(off, n)) : null;
  function release(off, n) { let l = free.get(n); if (!l) free.set(n, l = []); l.push(off); }
  // allocate `bytes` of wasm memory tied to `owner`'s lifetime; returns offset or 0 (caller falls back to JS arrays)
  K.alloc = function (bytes, owner) {
    if (!K.ok || !K.enabled) return 0; bytes = (bytes + 15) & ~15;
    const l = free.get(bytes); let off = l && l.length ? l.pop() : K.x.alloc(bytes); if (!off) return 0;
    new Uint8Array(K.mem.buffer, off, bytes).fill(0); if (reg && owner) reg.register(owner, [off, bytes]); return off;
  };
  K.release = release;
  // typed array in wasm memory when available, plain array otherwise; `owner` keeps it alive
  K.array = function (Type, n, owner) { const off = K.alloc(n * Type.BYTES_PER_ELEMENT, owner); return off ? new Type(K.mem.buffer, off, n) : new Type(n); };
  K.offset = a => (a.buffer === (K.mem && K.mem.buffer)) ? a.byteOffset : 0;
  G.Kernels = K;
})(typeof window !== 'undefined' ? window : globalThis);

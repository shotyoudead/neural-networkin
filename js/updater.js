// Auto-updater for the downloaded copy of the game (works in Chrome, from file:// too).
//  1. Every 30 min (and on load) it reads js/version.js from the GitHub repository (raw.githubusercontent.com, no rate limit).
//  2. A newer version shows a persistent toast: Update now / Later.
//  3. "Update now": the first time Chrome asks you to pick the game folder (File System Access API); after that the folder is remembered.
//     All repository files are downloaded from one immutable commit and written into that folder, then you can reload.
//  Browsers cannot write files silently, so without the folder permission (or in other browsers) it falls back to a ZIP download.
(function (G) {
  const REPO = 'shotyoudead/neural-networkin', FALLBACK_BRANCH = 'claude/stoic-hawking-tzi9yu', EVERY = 30 * 60 * 1000;
  const SKIP = p => /^(graphify-out|rust\/target|node_modules|\.git)(\/|$)/.test(p) || p === '.gitignore';
  const U = { repo: REPO, latest: null, busy: false, last: null, handleKey: 'dir' };
  const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; };
  const parse = txt => { const m = /CIV_VERSION\s*=\s*(\{[\s\S]*?\})\s*;?/.exec(txt); return m ? JSON.parse(m[1]) : null; };
  const J = async (url, init) => { const r = await fetch(url, init); if (!r.ok) throw new Error(url.split('?')[0] + ' → HTTP ' + r.status); return r; };
  U.local = () => (G.CIV_VERSION || {}).version || '0.0.0';

  // ---- remember the chosen folder (a FileSystemDirectoryHandle can be stored in IndexedDB)
  const idb = () => new Promise((res, rej) => { const q = indexedDB.open('civ-updater', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const kv = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  U.saveHandle = h => kv('readwrite', s => s.put(h, U.handleKey)).catch(() => {});
  U.loadHandle = () => kv('readonly', s => s.get(U.handleKey)).catch(() => null);

  // ---- check
  U.branch = async () => { try { return (await (await J(`https://api.github.com/repos/${REPO}`)).json()).default_branch || FALLBACK_BRANCH; } catch (e) { return FALLBACK_BRANCH; } };
  U.check = async function (manual) {
    try {
      const br = await U.branch(), txt = await (await J(`https://raw.githubusercontent.com/${REPO}/${br}/js/version.js?t=${Date.now()}`, { cache: 'no-store' })).text(), v = parse(txt);
      if (!v) throw new Error('remote version file not understood'); U.latest = Object.assign({ branch: br }, v); U.last = Date.now();
      const newer = cmp(v.version, U.local()) > 0; if (newer) U.announce(); else if (manual) U.say(`You have the latest version (v${U.local()}).`, 'ok');
      U.render(); return newer;
    } catch (e) { U.error = String(e.message || e); if (manual) U.say('Could not check for updates: ' + U.error, 'bad'); U.render(); return false; }
  };

  // ---- UI (toast + status line in the Tools pane)
  U.say = (text, kind) => { const box = document.getElementById('toasts'); if (!box) return; const el = document.createElement('div'); el.className = 'toast t-' + (kind || 'tech'); el.innerHTML = `<h4>Updates</h4><div class="l">${text}</div>`; box.appendChild(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 6000); };
  U.announce = () => {
    const box = document.getElementById('toasts'); if (!box || document.getElementById('updToast') || U.dismissed === U.latest.version) return;
    const el = document.createElement('div'); el.id = 'updToast'; el.className = 'toast t-era upd'; el.innerHTML = `<h4>Update available</h4><div class="l l-era">v${U.latest.version} is out (you have v${U.local()})</div><div class="l dimtxt">${U.latest.notes || ''}</div><div class="row" style="margin-top:6px"><button class="pri" data-a="go">Update now</button><button data-a="later">Later</button></div>`;
    el.onclick = e => { const a = e.target.dataset.a; if (a === 'go') U.update(); else if (a === 'later') { U.dismissed = U.latest.version; el.remove(); } }; box.appendChild(el);
  };
  U.render = () => {
    const el = document.getElementById('updStatus'); if (!el) return; const nv = U.latest && cmp(U.latest.version, U.local()) > 0;
    el.innerHTML = `Version <b>v${U.local()}</b> · ` + (nv ? `<span class="first">v${U.latest.version} available</span>` : U.latest ? 'up to date' : U.error ? `<span class="bad">check failed</span>` : 'not checked yet') + (U.last ? ` <span class="dimtxt">(checked ${new Date(U.last).toLocaleTimeString()})</span>` : '');
    const go = document.getElementById('updGo'); if (go) go.style.display = nv ? '' : 'none';
  };
  const progress = (t, kind) => { let el = document.getElementById('updToast'); if (!el) { U.announce(); el = document.getElementById('updToast'); } if (!el) { U.say(t, kind); return; } el.innerHTML = `<h4>${kind === 'bad' ? 'Update failed' : kind === 'ok' ? 'Update installed' : 'Updating…'}</h4><div class="l ${kind === 'bad' ? 'l-bad' : 'l-first'}">${t}</div>` + (kind === 'ok' ? '<div class="row" style="margin-top:6px"><button class="pri" data-a="reload">Reload now</button></div>' : kind === 'bad' ? `<div class="row" style="margin-top:6px"><button data-a="zip">Download ZIP instead</button></div>` : ''); el.onclick = e => { const a = e.target.dataset.a; if (a === 'reload') location.reload(); else if (a === 'zip') U.zip(); }; };
  U.zip = () => window.open(`https://github.com/${REPO}/archive/refs/heads/${(U.latest || {}).branch || FALLBACK_BRANCH}.zip`, '_blank');

  // ---- install: write every repository file into the chosen folder
  async function writeFile(dir, path, data) { const parts = path.split('/'); let d = dir; for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true }); const f = await d.getFileHandle(parts.at(-1), { create: true }), w = await f.createWritable(); await w.write(data); await w.close(); }
  U.folder = async function () {
    let h = await U.loadHandle();
    if (h) { try { let p = await h.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' }); if (p === 'granted') return h; } catch (e) { } }
    h = await G.showDirectoryPicker({ mode: 'readwrite', id: 'civ-game' }); try { await h.getFileHandle('index.html'); } catch (e) { throw new Error('That folder has no index.html. Pick the folder you opened the game from.'); }
    await U.saveHandle(h); return h;
  };
  U.update = async function () {
    if (U.busy || !U.latest) return; if (!G.showDirectoryPicker) { progress('This browser cannot write to your folder. Use Chrome, or download the ZIP.', 'bad'); return; }
    U.busy = true;
    try {
      const dir = await U.folder();                                                         // must run inside the click (needs a user gesture)
      progress('Finding the newest version…'); const br = U.latest.branch, commit = (await (await J(`https://api.github.com/repos/${REPO}/commits/${br}`)).json()).sha;
      const tree = (await (await J(`https://api.github.com/repos/${REPO}/git/trees/${commit}?recursive=1`)).json()).tree.filter(t => t.type === 'blob' && !SKIP(t.path) && (t.size || 0) < 5e6);
      let done = 0, next = 0; const total = tree.length, errs = [];
      const worker = async () => { while (next < total) { const t = tree[next++]; try { const r = await J(`https://raw.githubusercontent.com/${REPO}/${commit}/${t.path}`); await writeFile(dir, t.path, await r.arrayBuffer()); } catch (e) { errs.push(t.path + ': ' + e.message); } progress(`Downloading ${++done} / ${total} files…`); } };
      await Promise.all(Array.from({ length: 6 }, worker));
      if (errs.length) throw new Error(`${errs.length} file(s) failed (${errs[0]})`);
      U.installed = { version: U.latest.version, commit: commit.slice(0, 7), files: total }; progress(`Updated to v${U.latest.version} (${total} files). Reload to start the new version.`, 'ok');
    } catch (e) { progress(e && e.name === 'AbortError' ? 'Cancelled: no folder was chosen.' : String(e.message || e), 'bad'); }
    finally { U.busy = false; }
  };
  G.Updater = U;
  // start: first check shortly after load, then periodically (not when opened from a server that is not the file system: still fine)
  setTimeout(() => U.check(false), 4000); setInterval(() => U.check(false), EVERY);
})(window);

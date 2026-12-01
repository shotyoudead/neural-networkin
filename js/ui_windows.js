// Floating windows: draggable by their title bar, closable, collapsible, brought to the front on click, positions remembered.
(function (G) {
  const Win = { wins: {}, z: 30 }, root = () => document.getElementById('wins');
  const load = id => { try { return JSON.parse(localStorage.getItem('win:' + id) || 'null'); } catch (e) { return null; } };
  const save = id => { const w = Win.wins[id]; if (!w) return; const r = w.el.getBoundingClientRect(); try { localStorage.setItem('win:' + id, JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height, open: w.open, min: w.min })); } catch (e) { /* storage full or blocked */ } };
  Win.make = function (id, title, body, o = {}) {
    const saved = load(id) || {}, el = document.createElement('div'); el.className = 'win'; el.id = 'win-' + id; el.style.display = 'none';
    const x = Math.min(Math.max(0, saved.x !== undefined ? saved.x : o.x || 80), Math.max(0, innerWidth - 140)), y = Math.min(Math.max(46, saved.y !== undefined ? saved.y : o.y || 80), Math.max(46, innerHeight - 60));
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = (saved.w || o.w || 380) + 'px'; el.style.height = (saved.h || o.h || 420) + 'px';
    el.innerHTML = `<div class="wh"><span class="wt">${title}</span><span class="wbtn" data-a="min" title="collapse">–</span><span class="wbtn" data-a="close" title="close">×</span></div><div class="wb"></div>`;
    el.querySelector('.wb').appendChild(body); root().appendChild(el);
    const w = Win.wins[id] = { el, id, open: false, min: !!saved.min, title }; if (w.min) el.classList.add('min');
    const head = el.querySelector('.wh'); let drag = null;
    head.addEventListener('mousedown', e => { if (e.target.dataset.a) return; Win.front(id); const r = el.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; e.preventDefault(); });
    window.addEventListener('mousemove', e => { if (!drag) return; el.style.left = Math.min(Math.max(-el.offsetWidth + 80, e.clientX - drag.dx), innerWidth - 60) + 'px'; el.style.top = Math.min(Math.max(46, e.clientY - drag.dy), innerHeight - 30) + 'px'; });
    window.addEventListener('mouseup', () => { if (drag) { drag = null; save(id); } });
    el.addEventListener('mousedown', () => Win.front(id)); el.addEventListener('mouseup', () => save(id));
    head.addEventListener('click', e => { const a = e.target.dataset.a; if (a === 'close') Win.close(id); else if (a === 'min') { w.min = !w.min; el.classList.toggle('min', w.min); save(id); } });
    head.addEventListener('dblclick', e => { if (!e.target.dataset.a) { w.min = !w.min; el.classList.toggle('min', w.min); save(id); } });
    if (saved.open || o.open) Win.open(id); return w;
  };
  Win.front = id => { const w = Win.wins[id]; if (w) w.el.style.zIndex = ++Win.z; };
  Win.open = id => { const w = Win.wins[id]; if (!w) return; w.open = true; w.el.style.display = 'block'; Win.front(id); Win.sync(id); save(id); if (Win.onOpen) Win.onOpen(id); };
  Win.close = id => { const w = Win.wins[id]; if (!w) return; w.open = false; w.el.style.display = 'none'; Win.sync(id); save(id); };
  Win.toggle = id => { const w = Win.wins[id]; if (w) (w.open ? Win.close : Win.open)(id); };
  Win.isOpen = id => !!(Win.wins[id] && Win.wins[id].open);
  Win.sync = id => { document.querySelectorAll(`[data-win="${id}"]`).forEach(b => b.classList.toggle('on', !!(Win.wins[id] && Win.wins[id].open))); };
  G.Win = Win;
})(window);

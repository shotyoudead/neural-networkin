// One side drawer with a pane per topic (opened from the icon rail or a hotkey). Replaces the old pile of floating windows:
// only one pane is open at a time, it always scrolls, its width is resizable and remembered, and Esc closes it.
(function (G) {
  const Win = { wins: {}, cur: null }, $ = id => document.getElementById(id);
  const wkey = id => 'drawerW:' + id, getW = (id, d) => { try { return +localStorage.getItem(wkey(id)) || d; } catch (e) { return d; } };
  Win.make = function (id, title, body, o = {}) {
    const pane = document.createElement('div'); pane.className = 'pane'; pane.id = 'win-' + id; pane.style.display = 'none'; pane.appendChild(body);
    $('drawerBody').appendChild(pane); Win.wins[id] = { id, el: pane, title, open: false, w: o.w || 380 }; return Win.wins[id];
  };
  const fit = w => Math.max(300, Math.min(w, innerWidth - 70));
  Win.open = id => {
    const w = Win.wins[id]; if (!w) return; if (Win.cur && Win.cur !== id) { const c = Win.wins[Win.cur]; c.open = false; c.el.style.display = 'none'; Win.sync(Win.cur); }
    Win.cur = id; w.open = true; w.el.style.display = 'block'; $('drawerTitle').textContent = w.title; $('drawer').style.width = fit(getW(id, w.w)) + 'px'; document.body.classList.add('drawer-open'); $('drawerBody').scrollTop = 0;
    Win.sync(id); if (Win.onOpen) Win.onOpen(id);
  };
  Win.close = id => { id = id || Win.cur; const w = Win.wins[id]; if (!w) return; w.open = false; w.el.style.display = 'none'; if (Win.cur === id) { Win.cur = null; document.body.classList.remove('drawer-open'); } Win.sync(id); };
  Win.toggle = id => (Win.isOpen(id) ? Win.close : Win.open)(id);
  Win.isOpen = id => !!(Win.wins[id] && Win.wins[id].open);
  Win.sync = id => document.querySelectorAll(`#rail [data-win="${id}"]`).forEach(b => b.classList.toggle('on', Win.isOpen(id)));
  // drag the right edge to resize
  document.addEventListener('DOMContentLoaded', () => {
    const grip = $('drawerGrip'); let drag = null; if (!grip) return;
    grip.addEventListener('mousedown', e => { drag = { x: e.clientX, w: $('drawer').offsetWidth }; document.body.classList.add('resizing'); e.preventDefault(); });
    window.addEventListener('mousemove', e => { if (drag) $('drawer').style.width = fit(drag.w + e.clientX - drag.x) + 'px'; });
    window.addEventListener('mouseup', () => { if (!drag) return; drag = null; document.body.classList.remove('resizing'); if (Win.cur) try { localStorage.setItem(wkey(Win.cur), $('drawer').offsetWidth); } catch (e) { } });
    $('drawerClose').onclick = () => Win.close();
  });
  G.Win = Win;
})(window);

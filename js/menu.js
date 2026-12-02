// Main menu: Game modes, Settings, Quit — over a randomly generated world that keeps living behind it, with a tooltip card on the side.
// Also owns the saved settings and the hand-over to the game modes (Idle, Peasant, God-King).
(function (G) {
  const $ = id => document.getElementById(id), Menu = { A: null, screen: 'main', settings: null };
  const DEFAULTS = { toasts: true, daynight: true, bubbles: true, audio: false, detail: 'normal', speed: 7, anim: true, tips: true, sfx: true };
  const SPLASH = ['Rations the fair way!', 'Now with canoes!', 'Mind the sea!', 'Fields of gold!', 'Evolving minds!', 'One more year…', 'Beware the wolves!', 'Built on Rust!', 'No two worlds alike!', 'Taxes: 8%!', 'Salt your food!', 'Also try the Peasant!', 'Ships don’t sink… often!', 'Seed-powered!', 'Idle, but alive!', 'Kings come and go!'];
  const TIPS = [
    'Food spoils. Pottery, granaries, salt and refrigeration keep it fresh longer.', 'Rationing policies feed the hungry in a famine, but strict rationing makes people resent their ruler.', 'The sea cannot be walked: nations on islands need canoes and ships to expand.',
    'Storms sink ships. The compass and steam engines make voyages much safer.', 'A nation with a port and a ship will send settlers to unclaimed coasts.', 'Mines need known deposits: copper, iron, coal, salt and clay are found on the Resources layer (key 8).',
    'Smithies turn metal into tools that raise farm yields, but tools wear out.', 'Press 9 for the Food layer: red land is barren, green is lush, and farms are outlined.', 'Every ruler is a king or a president, and can be thrown out by popularity or a coup.',
    'Languages begin from nothing: each nation invents its own words through conversation.', 'Zoom in close: the terrain sharpens to 32 pixels per tile once the camera settles.', 'Large maps hold up to 12 nations, but they run slower.',
    'In Peasant mode a single life is your game: food, feelings, work and family all matter.', 'As the God-King you guard one colony; mana grows with a happy, well-fed people.', 'A shield spell protects a colony from plagues and battles for a while.',
    'Temples and taverns calm people; libraries add knowledge; ports earn coin.', 'Wars end by exhaustion, conquest or truce, and winners can face a backlash.', 'You can save a brain to the library and found a new world with it (Tools).',
  ];
  const MAPS = ['continents', 'pangaea', 'twin', 'islands', 'archipelago', 'inland', 'lakes'];

  // ---------------------------------------------------------------- settings
  Menu.load = () => { try { Menu.settings = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('civSettings') || '{}')); } catch (e) { Menu.settings = Object.assign({}, DEFAULTS); } return Menu.settings; };
  Menu.save = () => { try { localStorage.setItem('civSettings', JSON.stringify(Menu.settings)); } catch (e) { } };
  Menu.apply = () => {                                                                       // push the settings into the live controls
    const s = Menu.settings, A = Menu.A; if (!A) return;
    const set = (id, v) => { const el = $(id); if (el && el.checked !== v) { el.checked = v; el.dispatchEvent(new Event('change')); } };
    set('toastOn', s.toasts); set('nightOn', s.daynight); set('bubbles', s.bubbles); set('hearOn', s.audio); if ($('detail')) { $('detail').value = s.detail; A.UIMap.setDetail(s.detail); }
  };
  const SET_ROWS = [
    ['toasts', 'Daily news toasts', 'check'], ['daynight', 'Day and night lighting', 'check'], ['bubbles', 'Speech bubbles when zoomed in', 'check'], ['audio', 'Hear villagers speak (voice synth)', 'check'],
    ['detail', 'Map detail', 'select', [['low', 'Low (fast)'], ['normal', 'Normal'], ['high', 'High (sharper)']]], ['speed', 'Default speed in Idle mode', 'select', null], ['anim', 'Animate the menu background', 'check'], ['tips', 'Show tips on the side', 'check'],
  ];
  function renderSettings() {
    const s = Menu.settings, A = Menu.A, speeds = A.SPEEDS; const rows = SET_ROWS.map(([k, label, type, opts]) => {
      if (type === 'check') return `<label class="mrow"><span>${label}</span><button class="mtoggle ${s[k] ? 'on' : ''}" data-k="${k}">${s[k] ? 'ON' : 'OFF'}</button></label>`;
      const list = opts || speeds.map((v, i) => [i, v >= 1 ? v + ' ticks/frame' : '1 day = ' + Math.round(8 / (v * 60)) + ' s']); return `<label class="mrow"><span>${label}</span><select class="msel" data-k="${k}">${list.map(([v, t]) => `<option value="${v}" ${String(s[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    }).join('');
    $('mSettings').innerHTML = `<h2>Settings</h2>${rows}<div class="mbtns"><button class="mbtn small" data-act="resetSettings">Reset settings</button><button class="mbtn" data-act="back">Done</button></div>`;
  }

  // ---------------------------------------------------------------- screens
  Menu.show = screen => {
    Menu.screen = screen; document.querySelectorAll('#menu .mscreen').forEach(el => el.classList.toggle('on', el.dataset.s === screen)); if (screen === 'settings') renderSettings(); if (screen === 'peasant') renderPeasantSetup(); if (screen === 'god') renderGodSetup();
    $('menuSide').style.display = screen === 'main' || screen === 'modes' ? '' : 'none';
  };
  function renderPeasantSetup() {
    const eras = [['Stone Age', 0], ['Bronze Age', 450], ['Iron Age', 1200], ['Medieval', 2800]];
    $('mPeasant').innerHTML = `<h2>A Peasant’s Destiny</h2><p class="mtext">You are one person in a living world. Every day or two something happens and you decide: what to eat, whom to trust, how to earn your bread. Live your life, chase your destiny, and try not to starve.</p>
      <label class="mrow"><span>Born in the</span><select class="msel" id="pEra">${eras.map(([n, k]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      <label class="mrow"><span>Difficulty</span><select class="msel" id="pDiff"><option value="easy">Gentle (fewer disasters)</option><option value="normal" selected>Normal</option><option value="hard">Harsh (famine, plague, war)</option></select></label>
      <div class="mbtns"><button class="mbtn gold" data-act="startPeasant">Be born</button><button class="mbtn" data-act="modes">Back</button></div>`;
  }
  function renderGodSetup() {
    $('mGod').innerHTML = `<h2>The God-King</h2><p class="mtext">You are an immortal king. Choose one young colony and keep it alive: bless its fields, heal its people, shield it from plague and war, and set its laws. Your mana grows with a fed, happy people.</p>
      <label class="mrow"><span>Survive for</span><select class="msel" id="gYears"><option value="80">80 years (short)</option><option value="120" selected>120 years</option><option value="180">180 years (long)</option></select></label>
      <label class="mrow"><span>Difficulty</span><select class="msel" id="gDiff"><option value="easy">Gentle</option><option value="normal" selected>Normal</option><option value="hard">Harsh</option></select></label>
      <label class="mrow"><span>World</span><select class="msel" id="gMap">${[['', 'Random'], ...MAPS.map(m => [m, G.WorldGen ? G.WorldGen.TYPES[m].name : m])].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <div class="mbtns"><button class="mbtn gold" data-act="startGod">Choose a colony</button><button class="mbtn" data-act="modes">Back</button></div>`;
  }

  // ---------------------------------------------------------------- background world and side tooltip
  Menu.newBackground = () => {
    const A = Menu.A, seed = 1 + Math.floor(Math.random() * 99999), type = MAPS[Math.floor(Math.random() * MAPS.length)], n = 3 + Math.floor(Math.random() * 3);
    A.newWorld({ seed, mapType: type, nations: n, size: 'small', water: undefined }); const w = A.S.world; for (let i = 0; i < 120 * 6; i++) w.step();
    Menu.bg = { seed, type, t: 0, target: null, next: 0 }; A.UIMap.fit(); A.S.speedIdx = 8; Menu.nextTip(true); Menu.splash();
  };
  Menu.splash = () => { $('mSplash').textContent = SPLASH[Math.floor(Math.random() * SPLASH.length)]; };
  Menu.nextTip = first => { const el = $('menuTip'); if (!el) return; Menu.tipI = first ? Math.floor(Math.random() * TIPS.length) : ((Menu.tipI || 0) + 1) % TIPS.length; el.textContent = TIPS[Menu.tipI]; Menu.tipT = performance.now(); };
  function renderSide() {
    const A = Menu.A, w = A.S.world, bg = Menu.bg; if (!w || !bg) return; const live = w.liveNations(), era = G.Civ.ERAS[w.era].name, tn = G.WorldGen ? G.WorldGen.TYPES[bg.type].name : bg.type;
    $('menuSide').querySelector('.mseed').innerHTML = `<div class="k">THE WORLD BEHIND THIS MENU</div><div class="v">Seed #${bg.seed}</div><div class="s">${tn} · year ${Math.floor(w.year)} · ${era}</div>`;
    $('menuNations').innerHTML = live.map(n => `<div><span class="swatch" style="background:${n.color}"></span><b>${n.name}</b> <span class="dimtxt">${w.rulerLabel(n)} · ${n.pop || 0} people</span></div>`).join('') + `<div class="dimtxt" style="margin-top:4px">${w.people.length} people · ${w.buildings.filter(b => b.type).length} buildings${(w.ships || []).length ? ' · ' + w.ships.length + ' boats' : ''}</div>`;
    $('menuTipBox').style.display = Menu.settings.tips ? '' : 'none';
  }
  Menu.frame = (dt, t) => {                                                                  // called by the app each frame while the menu is open
    const A = Menu.A, w = A.S.world, M = A.UIMap, bg = Menu.bg; if (!w || !bg) return;
    if (Menu.settings.anim) { if (!bg.target || t > bg.next) { const hs = w.buildings.filter(b => b.type === 'house'), b = hs.length ? hs[Math.floor(Math.random() * hs.length)] : { x: w.W / 2, y: w.H / 2 }; bg.target = { x: b.x, y: b.y, s: 11 + Math.random() * 7 }; bg.next = t + 16000; }
      const k = 1 - Math.exp(-dt / 1000 * 0.35); M.cam.x += (bg.target.x - M.cam.x) * k; M.cam.y += (bg.target.y - M.cam.y) * k; M.cam.s += (bg.target.s - M.cam.s) * k; }
    if (!bg.side || t - bg.side > 700) { bg.side = t; renderSide(); } if (t - (Menu.tipT || 0) > 11000) Menu.nextTip();
  };

  // ---------------------------------------------------------------- enter / leave
  Menu.enter = (fresh = true) => { const A = Menu.A; document.body.classList.remove('mode-peasant', 'mode-god'); document.body.classList.add('menu-mode'); A.S.mode = 'menu'; A.S.paused = false; if (G.Peasant) G.Peasant.stop(); if (G.GodKing) G.GodKing.stop(); if (fresh || !Menu.bg) Menu.newBackground(); Menu.show('main'); };
  Menu.leave = mode => { const A = Menu.A; document.body.classList.remove('menu-mode'); A.S.mode = mode; Menu.apply(); A.S.speedIdx = Menu.settings.speed; $('speed').value = A.S.speedIdx; $('speed').dispatchEvent(new Event('input')); };
  Menu.click = e => {
    const b = e.target.closest('[data-act]'), t = e.target.closest('.mtoggle'); const A = Menu.A;
    if (t) { const k = t.dataset.k; Menu.settings[k] = !Menu.settings[k]; Menu.save(); Menu.apply(); renderSettings(); return; }
    if (!b) return; const act = b.dataset.act;
    if (act === 'modes') Menu.show('modes'); else if (act === 'settings') Menu.show('settings'); else if (act === 'back') Menu.show('main'); else if (act === 'quit') { Menu.show('quit'); try { window.close(); } catch (er) { } }
    else if (act === 'idle') { Menu.leave('idle'); A.toastText && A.toastText('Idle mode: sit back and watch. Press Esc for the menu.'); }
    else if (act === 'peasantSetup') Menu.show('peasant'); else if (act === 'godSetup') Menu.show('god');
    else if (act === 'startPeasant') { const era = +$('pEra').value, diff = $('pDiff').value; Menu.leave('peasant'); G.Peasant.start({ startK: era, difficulty: diff }); }
    else if (act === 'startGod') { const years = +$('gYears').value, diff = $('gDiff').value, map = $('gMap').value; Menu.leave('god'); G.GodKing.start({ years, difficulty: diff, mapType: map || undefined }); }
    else if (act === 'resetSettings') { Menu.settings = Object.assign({}, DEFAULTS); Menu.save(); Menu.apply(); renderSettings(); }
    else if (act === 'newSeed') Menu.newBackground(); else if (act === 'nextTip') Menu.nextTip();
  };
  Menu.init = A => {
    Menu.A = A; Menu.load();
    $('menu').addEventListener('click', Menu.click); $('menu').addEventListener('change', e => { const s = e.target.closest('.msel'); if (!s || !s.dataset.k) return; const k = s.dataset.k; Menu.settings[k] = k === 'speed' ? +s.value : s.value; Menu.save(); Menu.apply(); });
    $('mSplash').onclick = Menu.splash; Menu.apply();
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && A.S.mode !== 'menu' && !e.defaultPrevented && !$('modeDialog').classList.contains('on')) { if (A.S.mode === 'idle' && (document.body.classList.contains('drawer-open') || A.S.pin)) return; Menu.confirmExit(); } });
    $('modeDialog').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; $('modeDialog').classList.remove('on'); if (b.dataset.d === 'menu') Menu.enter(true); });
    $('menuBtn').onclick = () => Menu.confirmExit();
  };
  Menu.confirmExit = () => { $('modeDialog').innerHTML = '<div class="dlg"><h3>Return to the main menu?</h3><p>The current game will be lost.</p><div class="mbtns"><button class="mbtn gold" data-d="menu">Main menu</button><button class="mbtn" data-d="stay">Keep playing</button></div></div>'; $('modeDialog').classList.add('on'); };
  G.Menu = Menu;
})(window);

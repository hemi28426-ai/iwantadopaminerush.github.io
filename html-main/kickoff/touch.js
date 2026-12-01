'use strict';
// ================= Kickoff — on-screen touch controls =================
// Floating stick: put a thumb down anywhere on the left half, drag past the ring to sprint.
// Right thumb: buttons on an arc whose labels follow the play (attack / defend / set pieces / keeper),
// a power ring + a meter under the player while a shot is held, haptics where the phone has them.
const Touch = (() => {
  const T = { active: false, mx: 0, mz: 0, held: {}, haptics: true, sprintStick: true };
  const $ = id => document.getElementById(id);
  const vib = p => { // only after the player has touched the page (browsers block it before that)
    if (!T.haptics || !navigator.vibrate || navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(p); } catch (e) { /* not allowed here */ }
  };
  const BTN = [
    { id: 'shoot', act: ['shoot'], c: '#ff5a4f', s: 'b' },
    { id: 'pass', act: ['pass'], c: '#3ddc84', s: 'b' },
    { id: 'through', act: ['through'], c: '#4aa8ff', s: 'm' },
    { id: 'lob', act: ['lob'], c: '#ffc94a', s: 'm' },
    { id: 'finesse', act: ['finesse'], c: '#b98cff', s: 's' },
    { id: 'skill', act: ['skill', 'switch'], c: '#3fd6d0', s: 's' }, // skill with the ball, switch player without it
    { id: 'sprint', act: ['sprint'], c: '#e9eef7', s: 'm' },
  ];
  const B = {}; for (const b of BTN) B[b.id] = b;
  // what each button does right now (mirrors humanStep in sim.js); '' = nothing, the button dims
  const LBL = {
    att: { shoot: 'SHOOT', pass: 'PASS', through: 'THRU', lob: 'LOB', finesse: 'CURL', skill: 'SKILL' },
    wide: { shoot: 'SHOOT', pass: 'PASS', through: 'THRU', lob: 'CROSS', finesse: 'CURL', skill: 'SKILL' },
    loose: { shoot: 'SHOOT', pass: 'PASS', through: 'THRU', lob: 'LOB', finesse: 'CURL', skill: 'SWITCH' },
    def: { shoot: 'TACKLE', pass: 'CONTAIN', through: 'SLIDE', lob: 'PRESS', finesse: '', skill: 'SWITCH' },
    gk: { shoot: 'KICK', pass: 'THROW', through: 'THROW', lob: 'KICK', finesse: '', skill: '' },
    kickoff: { shoot: '', pass: 'PASS', through: '', lob: '', finesse: '', skill: '' },
    throw: { shoot: 'LONG', pass: 'THROW', through: 'THROW', lob: 'LONG', finesse: '', skill: '' },
    corner: { shoot: 'CROSS', pass: 'SHORT', through: 'THRU', lob: 'CROSS', finesse: '', skill: '' },
    goalkick: { shoot: 'LONG', pass: 'SHORT', through: 'THRU', lob: 'LONG', finesse: '', skill: '' },
    free: { shoot: 'SHOOT', pass: 'PASS', through: 'THRU', lob: 'LOB', finesse: 'CURL', skill: '' },
    penalty: { shoot: 'SHOOT', pass: '', through: '', lob: '', finesse: 'CURL', skill: '' },
    wait: { shoot: '', pass: '', through: '', lob: '', finesse: '', skill: '' },
    save: { shoot: '', pass: '', through: '', lob: '', finesse: '', skill: '' },
  };
  // a line over the stick when the stick does something special
  const CAP = { penalty: 'STICK ↑ ↓ AIMS · HOLD SHOOT', free: 'STICK AIMS · HOLD SHOOT OR CURL', save: 'HOLD STICK ↑ OR ↓ TO DIVE' };
  // button centres, measured from the bottom-right corner in units of the big button
  const LAND = { shoot: [0.86, 1.22], pass: [1.98, 0.68], through: [1.98, 1.76], lob: [0.82, 2.36], finesse: [1.8, 2.78], skill: [3.0, 1.56], sprint: [3.08, 0.6] };
  const PORT = { shoot: [0.78, 1.28], pass: [1.84, 0.7], through: [1.86, 1.78], lob: [0.74, 2.42], finesse: [1.7, 2.85], skill: [0.66, 3.4], sprint: [2.72, 1.5] };
  const MIN_HOLD = 70, DZ = 0.14; // a quick tap stays down long enough for a sim poll; stick dead zone (of the ring radius)
  let root, zone, base, knob, arc, meter, fill, cap, v3 = null;
  let stickId = null, cx = 0, cy = 0, homeX = 0, homeY = 0, R = 56, Rs = 73, stickSprint = false;
  let shown = null, ctx = '', lastCharge = 0, lastScore = -1, kbMode = false;
  const src = {}; // action -> who is holding it (buttons, stick, taps)
  function hold(a, who, on) { const s = src[a] || (src[a] = new Set()); if (on) s.add(who); else s.delete(who); T.held[a] = s.size > 0; }
  function pulse(a, ms) { hold(a, 'tap', true); setTimeout(() => hold(a, 'tap', false), ms || 90); }

  function css() {
    const s = document.createElement('style'); s.id = 'touchcss';
    s.textContent = `
#touch{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
body.touchui #game{touch-action:none}
#touch .kz{position:absolute;left:0;top:56px;bottom:0;width:50%;pointer-events:auto;touch-action:none}
#touch .kb{position:absolute;left:0;top:0;width:calc(var(--Rs)*2);height:calc(var(--Rs)*2);pointer-events:none;opacity:.5;transition:opacity .15s}
#touch .kb.on{opacity:1}
#touch .ks{position:absolute;inset:0;border-radius:50%;border:2px dashed rgba(255,255,255,.22);transition:border-color .1s,box-shadow .1s}
#touch .kb.spr .ks{border:3px solid #ffd54a;box-shadow:0 0 16px rgba(255,213,74,.7),inset 0 0 14px rgba(255,213,74,.35)}
#touch .kr,#touch .ka{position:absolute;left:calc(var(--Rs) - var(--R));top:calc(var(--Rs) - var(--R));width:calc(var(--R)*2);height:calc(var(--R)*2);border-radius:50%}
#touch .kr{background:radial-gradient(circle,rgba(8,14,28,.16) 0 58%,rgba(8,14,28,.45) 100%);border:2px solid rgba(255,255,255,.45);box-shadow:0 2px 12px rgba(0,0,0,.3)}
#touch .ka{background:conic-gradient(from -32deg,rgba(255,255,255,.8) 0 64deg,transparent 64deg);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 7px),#000 calc(100% - 6px));mask:radial-gradient(farthest-side,transparent calc(100% - 7px),#000 calc(100% - 6px));opacity:0}
#touch .kn{position:absolute;left:calc(var(--Rs) - var(--R)*.37);top:calc(var(--Rs) - var(--R)*.37);width:calc(var(--R)*.74);height:calc(var(--R)*.74);border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#e3e9f2 45%,#98a5b9);box-shadow:0 3px 10px rgba(0,0,0,.45)}
#touch .kt{position:absolute;display:flex;align-items:center;justify-content:center;border-radius:50%;pointer-events:auto;touch-action:none;color:#fff;font-weight:900;letter-spacing:.04em;text-shadow:0 1px 3px rgba(0,0,0,.75);background:radial-gradient(circle at 50% 28%,rgba(255,255,255,.22),rgba(12,18,32,.74) 70%);border:2.5px solid var(--c);box-shadow:0 3px 12px rgba(0,0,0,.4),inset 0 0 0 1px rgba(255,255,255,.1);transition:transform .07s,opacity .15s,background .07s}
#touch .kt.ktb{border-width:3px}
#touch .kt b{position:relative;font-weight:900;pointer-events:none;white-space:nowrap}
#touch .kt.on{transform:scale(.9);background:radial-gradient(circle,var(--c) 0,rgba(10,16,30,.45) 88%)}
#touch .kt.off{opacity:.3}
#touch .pw{position:absolute;inset:-9px;border-radius:50%;pointer-events:none;opacity:0;transition:opacity .1s;background:conic-gradient(var(--pc,#3ddc84) calc(var(--p,0)*360deg),rgba(255,255,255,.16) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 6px),#000 calc(100% - 5px));mask:radial-gradient(farthest-side,transparent calc(100% - 6px),#000 calc(100% - 5px))}
#touch .kt.chg .pw{opacity:1}
#touch .kp{position:absolute;right:12px;top:12px;width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;color:#fff;font-weight:900;font-size:14px;letter-spacing:1px;background:rgba(10,16,30,.55);border:2px solid rgba(255,255,255,.45)}
#touch .kpm{position:absolute;left:0;top:0;width:78px;height:9px;border-radius:5px;background:rgba(6,10,20,.7);box-shadow:0 0 0 1.5px rgba(255,255,255,.6),0 2px 8px rgba(0,0,0,.5);opacity:0;pointer-events:none;overflow:hidden}
#touch .kc{position:absolute;width:220px;text-align:center;pointer-events:none;color:#fff;font-weight:900;font-size:11px;letter-spacing:.06em;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.6);opacity:0;transition:opacity .2s}
#touch .kpm i{position:absolute;left:0;top:0;bottom:0;width:0;background:linear-gradient(90deg,#3ddc84,#ffc94a 62%,#ff5a4f);background-size:78px 100%}`;
    document.head.appendChild(s);
  }
  function build() {
    css();
    root = document.createElement('div'); root.id = 'touch';
    root.innerHTML = '<div class="kz"></div><div class="kb"><div class="ks"></div><div class="kr"></div><div class="ka"></div><div class="kn"></div></div>' +
      BTN.map(b => `<div class="kt kt${b.s}" data-id="${b.id}" style="--c:${b.c}"><i class="pw"></i><b></b></div>`).join('') + '<div class="kp">II</div><div class="kpm"><i></i></div><div class="kc"></div>';
    document.body.appendChild(root);
    cap = root.querySelector('.kc'); zone = root.querySelector('.kz'); base = root.querySelector('.kb'); knob = root.querySelector('.kn'); arc = root.querySelector('.ka');
    meter = root.querySelector('.kpm'); fill = meter.firstChild;
    for (const b of BTN) { b.el = root.querySelector(`[data-id="${b.id}"]`); b.lbl = b.el.querySelector('b'); wire(b); }
    zone.addEventListener('pointerdown', stickDown); zone.addEventListener('pointermove', stickMove);
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, stickUp);
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.querySelector('.kp').addEventListener('pointerdown', e => { e.preventDefault(); vib(8); if (UI.screen === 'pause') UI.resume(); else UI.pause(); });
    addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 150));
    layout(); setLabels('att');
  }
  function wire(b) {
    const el = b.el;
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); if (b.pid != null) return;
      b.pid = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      b.t0 = performance.now(); b.tok = (b.tok || 0) + 1; el.classList.add('on');
      for (const a of b.act) hold(a, b.id, true);
      if (window.Sound && Sound.init) Sound.init();
      vib(b.id === 'sprint' ? 5 : 9);
    });
    const up = e => {
      if (e.pointerId !== b.pid) return; b.pid = null; el.classList.remove('on');
      const tok = b.tok, left = MIN_HOLD - (performance.now() - b.t0), rel = () => { if (b.tok === tok && b.pid == null) for (const a of b.act) hold(a, b.id, false); };
      if (left > 0) setTimeout(rel, left); else rel();
      if ((b.id === 'shoot' || b.id === 'finesse') && lastCharge > 0.05) vib(Math.round(12 + 34 * lastCharge));
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
  }
  // ---------------- stick ----------------
  const placeBase = () => { base.style.transform = `translate(${(cx - Rs).toFixed(1)}px,${(cy - Rs).toFixed(1)}px)`; };
  function stickDown(e) {
    if (stickId !== null) return; e.preventDefault();
    stickId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    if (window.Sound && Sound.init) Sound.init();
    cx = e.clientX; cy = e.clientY; base.classList.add('on'); placeBase(); stickMove(e);
  }
  function stickMove(e) {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - cx, dy = e.clientY - cy, d = Math.hypot(dx, dy);
    const lim = R * 1.55; // the base trails a finger that runs away, so turning back is instant
    if (d > lim) { const k = (d - lim) / d; cx += dx * k; cy += dy * k; dx -= dx * k; dy -= dy * k; d = lim; placeBase(); }
    const n = d / R; let a = Math.atan2(dy, dx);
    const q = Math.round(a / (Math.PI / 2)) * (Math.PI / 2); if (Math.abs(a - q) < 0.09) a = q; // runs stay straight along the lines
    const m = n <= DZ ? 0 : Math.min(1, 0.24 + (n - DZ) / (0.88 - DZ) * 0.76);
    T.mx = m ? Math.cos(a) * m : 0; T.mz = m ? Math.sin(a) * m : 0;
    const spr = T.sprintStick && (stickSprint ? n > 1.12 : n > 1.25);
    if (spr !== stickSprint) { stickSprint = spr; base.classList.toggle('spr', spr); hold('sprint', 'stick', spr); if (spr) vib(6); }
    const kd = Math.min(d, R), ux = d ? dx / d : 0, uy = d ? dy / d : 0;
    knob.style.transform = `translate(${(ux * kd).toFixed(1)}px,${(uy * kd).toFixed(1)}px)`;
    arc.style.opacity = m ? (0.35 + 0.65 * m).toFixed(2) : '0'; arc.style.transform = `rotate(${(a * 180 / Math.PI + 90).toFixed(1)}deg)`;
  }
  function stickUp(e) {
    if (e.pointerId !== stickId) return; stickId = null; T.mx = T.mz = 0;
    if (stickSprint) { stickSprint = false; hold('sprint', 'stick', false); }
    base.classList.remove('on', 'spr'); knob.style.transform = ''; arc.style.opacity = '0'; cx = homeX; cy = homeY; placeBase();
  }
  function releaseAll() {
    if (stickId !== null) stickUp({ pointerId: stickId });
    for (const a in src) src[a].clear(); for (const a in T.held) T.held[a] = false;
    for (const b of BTN) { b.pid = null; b.tok = (b.tok || 0) + 1; if (b.el) b.el.classList.remove('on', 'chg'); }
  }
  // ---------------- layout: sizes from the screen, separate arcs for landscape and portrait ----------------
  function layout() {
    if (!root) return;
    const w = innerWidth, h = innerHeight, port = h > w, m = Math.min(w, h), P = port ? PORT : LAND;
    const big = clamp(m * 0.19, 62, 94), pad = Math.max(12, m * 0.03);
    R = port ? clamp(w * 0.14, 44, 70) : clamp(m * 0.15, 46, 74); Rs = R * 1.3;
    root.style.setProperty('--R', R.toFixed(1) + 'px'); root.style.setProperty('--Rs', Rs.toFixed(1) + 'px');
    for (const b of BTN) {
      const sz = Math.round(b.s === 'b' ? big : b.s === 'm' ? big * 0.76 : big * 0.62), [rx, by] = P[b.id];
      Object.assign(b.el.style, { width: sz + 'px', height: sz + 'px', left: Math.round(w - rx * big - sz / 2) + 'px', top: Math.round(h - by * big - sz / 2) + 'px', fontSize: Math.round(sz * (b.s === 'b' ? 0.18 : 0.2)) + 'px' });
    }
    homeX = pad + Rs; homeY = h - pad - Rs;
    if (stickId === null) { cx = homeX; cy = homeY; placeBase(); }
    Object.assign(cap.style, { left: Math.max(6, homeX - 110) + 'px', top: Math.round(homeY - Rs - 30) + 'px' });
  }
  // ---------------- per-frame: show/hide, labels, shot power, haptics ----------------
  function context(h) {
    const b = G.ball; if (!h || !b) return 'att';
    if ((G.phase === 'set' || G.phase === 'kickoff') && G.set) return G.set.team === h.idx ? (LBL[G.set.type] ? G.set.type : 'att') : G.set.type === 'penalty' ? 'save' : 'wait';
    if (b.holder) return b.holder.T === h ? 'gk' : 'def';
    if (b.owner) return b.owner.T !== h ? 'def' : typeof inFinalWide === 'function' && inFinalWide(b.owner) ? 'wide' : 'att';
    return 'loose';
  }
  function setLabels(c) {
    ctx = c; const L = LBL[c] || LBL.att;
    for (const b of BTN) { const t = b.id === 'sprint' ? 'SPRINT' : L[b.id] || ''; if (b.lbl.textContent !== t) b.lbl.textContent = t; b.el.classList.toggle('off', !t); }
    root.dataset.ctx = c; cap.textContent = CAP[c] || ''; cap.style.opacity = CAP[c] ? '1' : '0';
  }
  const powCol = c => (c < 0.6 ? '#3ddc84' : c < 0.85 ? '#ffc94a' : '#ff5a4f');
  function update() {
    if (!T.active || !root) return;
    const hud = $('hud'), menu = $('menu');
    const show = !kbMode && !!hud && hud.classList.contains('on') && !(menu && menu.classList.contains('show'));
    if (show !== shown) { shown = show; root.style.display = show ? 'block' : 'none'; if (!show) releaseAll(); }
    if (!show || typeof G === 'undefined' || !G.teams) return;
    const h = G.human >= 0 ? G.teams[G.human] : null, c = context(h);
    if (c !== ctx) { if (ctx === 'def' && (c === 'att' || c === 'wide' || c === 'gk')) vib(14); setLabels(c); } // won the ball back
    // shot power: ring around the held button + a meter under the player (the thumb hides the button)
    const p = h && h.ctrl, ch = p ? p.charge || 0 : 0;
    if (ch !== lastCharge) {
      const fin = p && p.chargeKind === 'finesse', ring = fin ? B.finesse : B.shoot, other = fin ? B.shoot : B.finesse;
      other.el.classList.remove('chg'); ring.el.classList.toggle('chg', ch > 0);
      ring.el.style.setProperty('--p', ch.toFixed(3)); ring.el.style.setProperty('--pc', powCol(ch));
      fill.style.width = (ch * 100).toFixed(1) + '%';
      if (ch >= 0.999 && lastCharge < 0.999) vib(16);
      lastCharge = ch;
    }
    if (ch > 0 && p && typeof World !== 'undefined' && World.cam && typeof THREE !== 'undefined') {
      v3 = v3 || new THREE.Vector3(); v3.set(p.x, 0, p.z).project(World.cam);
      const r = World.R && World.R.domElement ? World.R.domElement.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      const x = r.left + (v3.x + 1) / 2 * r.width, y = r.top + (1 - v3.y) / 2 * r.height;
      meter.style.transform = `translate(${(x - 39).toFixed(0)}px,${(y + 14).toFixed(0)}px)`; meter.style.opacity = '1';
    } else if (meter.style.opacity !== '0') meter.style.opacity = '0';
    if (h && h.score !== lastScore) { if (lastScore >= 0 && h.score === lastScore + 1) vib([40, 60, 90]); lastScore = h.score; }
  }
  function loop() { requestAnimationFrame(loop); try { update(); } catch (e) { /* never let the overlay break a frame */ } }
  function enable() { if (T.active) return; T.active = true; build(); document.body.classList.add('touchui'); requestAnimationFrame(loop); }
  addEventListener('touchstart', () => { kbMode = false; enable(); }, { passive: true });
  addEventListener('keydown', e => { if (T.active && e.isTrusted) kbMode = true; }); // a real keyboard takes over: hide the overlay until the next touch
  // replays and the intro: tap anywhere to skip
  addEventListener('pointerdown', () => { if (T.active && typeof G !== 'undefined' && (G.phase === 'replay' || G.phase === 'intro') && !($('menu') && $('menu').classList.contains('show'))) pulse('skip'); }, true);
  // no pinch-zoom / pull-to-refresh while the controls are up
  document.addEventListener('touchmove', e => { if (shown) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', e => { if (shown) e.preventDefault(); });
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) addEventListener('DOMContentLoaded', enable);
  // button names for hints (Input.keyName asks here first while the overlay is in use)
  const NAME = { pass: 'PASS', shoot: 'SHOOT', through: 'THRU', lob: 'LOB', finesse: 'CURL', skill: 'SKILL', switch: 'SWITCH', sprint: 'SPRINT', pause: 'II', skip: 'TAP' };
  T.label = a => (T.active && !kbMode && NAME[a]) || null;
  T.update = update; T.layout = layout; T.context = () => ctx;
  return T;
})();
window.Touch = Touch;

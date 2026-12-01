'use strict';
// ================= Kickoff — keyboard + gamepad =================
const Input = (() => {
  const down = new Set(), hit = new Set();
  const BLOCK = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'ShiftLeft', 'ShiftRight']);
  const LAYOUTS = {
    // WASD moves, right hand on J K L I O
    default: { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], sprint: ['ShiftLeft', 'ShiftRight'], pass: ['KeyJ', 'Space'], shoot: ['KeyK'], through: ['KeyL'], lob: ['KeyI'], skill: ['KeyE'], finesse: ['KeyO'], switch: ['KeyQ', 'KeyU'] },
    // classic PC football: arrows move, left hand on A S D W
    classic: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], sprint: ['ShiftLeft', 'ShiftRight', 'KeyC'], pass: ['KeyS', 'Space'], shoot: ['KeyD'], through: ['KeyW'], lob: ['KeyA'], skill: ['KeyE'], finesse: ['KeyF'], switch: ['KeyQ'] },
  };
  const COMMON = { pause: ['Escape', 'KeyP'], skip: ['Enter', 'NumpadEnter'], mute: ['KeyM'] };
  const B = { ...LAYOUTS.default, ...COMMON };
  let layout = 'default';
  function setLayout(l) { layout = LAYOUTS[l] ? l : 'default'; Object.assign(B, LAYOUTS[layout]); }
  const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  const keyName = a => (window.Touch && Touch.label && Touch.label(a)) || (B[a] || []).map(c => NAMES[c] || c.replace('Key', '')).filter(n => n !== 'Space' || a !== 'pass')[0] || '?';
  const ACTIONS = Object.keys(B);
  const S = { mx: 0, mz: 0, mag: 0, held: {}, pressed: {}, released: {}, pad: false, lastInput: 0 };
  let prev = {}, listeners = [];
  addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (BLOCK.has(e.code)) e.preventDefault();
    if (!e.repeat) hit.add(e.code);
    down.add(e.code);
    for (const f of listeners) f(e);
  });
  addEventListener('keyup', e => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  const has = a => B[a].some(c => down.has(c) || hit.has(c));
  function poll(now) {
    const held = {};
    for (const a of ACTIONS) held[a] = has(a);
    let mx = (held.right ? 1 : 0) - (held.left ? 1 : 0), mz = (held.down ? 1 : 0) - (held.up ? 1 : 0);
    S.pad = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      if (Math.hypot(ax, ay) > 0.22) { mx = ax; mz = ay; S.pad = true; }
      if (b(14)) mx = -1; if (b(15)) mx = 1; if (b(12)) mz = -1; if (b(13)) mz = 1;
      held.pass = held.pass || b(0); held.shoot = held.shoot || b(1); held.lob = held.lob || b(2); held.through = held.through || b(3);
      held.switch = held.switch || b(4); held.sprint = held.sprint || b(7); held.skill = held.skill || b(5) || b(11); held.finesse = held.finesse || b(6); held.pause = held.pause || b(9);
      break;
    }
    // on-screen touch controls
    const T = window.Touch;
    if (T && T.active) {
      if (Math.hypot(T.mx, T.mz) > 0.18) { mx = T.mx; mz = T.mz; }
      for (const a in T.held) if (T.held[a]) held[a] = true;
    }
    const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }
    // edges stay set until a sim step consumes them (frames can run without a sim step)
    for (const a of ACTIONS) { S.pressed[a] = S.pressed[a] || (held[a] && !prev[a]); S.released[a] = S.released[a] || (!held[a] && !!prev[a]); }
    if (m > 0.1 || ACTIONS.some(a => S.pressed[a])) S.lastInput = now || 0;
    S.mx = mx; S.mz = mz; S.mag = Math.min(1, m); S.held = held; prev = held; hit.clear();
    return S;
  }
  function consume() { for (const a of ACTIONS) { S.pressed[a] = false; S.released[a] = false; } }
  return { S, poll, consume, B, setLayout, keyName, get layout() { return layout; }, onKey: f => listeners.push(f), isDown: c => down.has(c) };
})();

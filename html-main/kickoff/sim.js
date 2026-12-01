'use strict';
// ================= Kickoff — match simulation: physics, control, rules =================
const DT = 1 / 60, BR = 0.11, GRAV = 9.81, AIR = 0.0085, ROLL_C = 0.22, ROLL_F = 0.45, CURVE = 0.016;
// AI level: react = reaction delay (s), err = kick/decision error, think = time between decisions (s), tackle/gk = skill,
// speed = pace (kept close: harder levels win on brains, not by out-running you), iq = set-piece / penalty smarts (0..1)
const DIFF = [
  { name: 'Amateur', react: 0.55, err: 2.3, think: 0.55, tackle: 0.5, gk: 0.62, speed: 0.93, iq: 0.15 },
  { name: 'Pro', react: 0.3, err: 1.1, think: 0.33, tackle: 0.9, gk: 0.88, speed: 0.98, iq: 0.5 },
  { name: 'World Class', react: 0.19, err: 0.74, think: 0.21, tackle: 1.18, gk: 0.98, speed: 1.0, iq: 0.75 },
  { name: 'Legendary', react: 0.11, err: 0.48, think: 0.13, tackle: 1.42, gk: 1.06, speed: 1.02, iq: 0.95 },
];
const say = (k, d, p) => { if (window.Comm) Comm.say(k, d, p); };
const G = {
  phase: 'boot', demo: true, t: 0, tick: 0, clock: 0, half: 1, halfLen: 180, diff: 1, human: -1, mode: 11, P: MODES[11],
  teams: [], players: [], ball: null, set: null, pending: null, deadT: 0, stats: null, goals: [], kickFirst: 0, path: [], pathTick: -1, ending: false,
};

// ---------------- ball physics ----------------
function ballIntegrate(b, dt) {
  const sp = Math.hypot(b.vx, b.vy, b.vz), ground = b.y <= BR + 0.003 && Math.abs(b.vy) < 0.3, ts = b.ts || 0;
  let ax = -AIR * sp * b.vx, ay = -AIR * sp * b.vy - GRAV, az = -AIR * sp * b.vz;
  // in flight: sidespin curls it, topspin (ts > 0) makes it dip, backspin (ts < 0) makes it hang
  if (!ground) { ax += CURVE * b.wy * b.vz; az -= CURVE * b.wy * b.vx; if (ts) ay -= CURVE * ts * Math.hypot(b.vx, b.vz); }
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  if (ground) {
    b.vy = 0; const h = Math.hypot(b.vx, b.vz), m = G.roll || 1; // weather: wet pitch skids (m<1), snow drags (m>1)
    if (h > 0) { const nh = Math.max(0, h - (ROLL_C * h + ROLL_F) * m * dt); b.vx *= nh / h; b.vz *= nh / h; }
  }
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  let bounced = false;
  if (b.y < BR) {
    b.y = BR;
    if (b.vy < -0.8) { // grass bounce: lively when it drops softly, deader when it slams down; a low skidding drive keeps
      // its pace, a steep drop loses more, topspin kicks it on and backspin checks it (wet: skids, snow: dead)
      const vin = -b.vy, m = G.roll || 1, e = clamp(0.7 - vin * 0.011, 0.5, 0.68) * (m > 1 ? 0.75 : m < 1 ? 0.92 : 1);
      const h = Math.hypot(b.vx, b.vz), k = clamp(1 - 0.22 * vin / Math.max(h, 2) * (m < 1 ? 0.7 : 1) + ts * 0.004, 0.5, 0.97);
      b.vy = vin * e; b.vx *= k; b.vz *= k; b.wy *= 0.5; b.ts = ts * 0.4; bounced = true;
    } else b.vy = 0;
  }
  b.wy *= Math.exp(-(ground ? 3 : 0.3) * dt);
  if (ts) b.ts *= Math.exp(-(ground ? 4 : 0.25) * dt);
  return bounced;
}
// distance to stop when rolling from speed v (table, 0.1 m/s steps)
const ROLLT = (() => {
  const n = 451, at = new Float32Array(n); let v = 45, s = 0; const h = 1 / 480;
  while (v > 0.0005) {
    const a = AIR * v * v + ROLL_C * v + ROLL_F, v2 = Math.max(0, v - a * h), s2 = s + (v + v2) / 2 * h;
    for (let i = Math.min(n - 1, Math.floor(v * 10)); i > Math.floor(v2 * 10) && i >= 0; i--) at[i] = s + (s2 - s) * ((v - i / 10) / ((v - v2) || 1));
    v = v2; s = s2;
  }
  at[0] = s; const D = new Float32Array(n); for (let i = 0; i < n; i++) D[i] = s - at[i]; return D;
})();
function rollD(v) { const f = clamp(v * 10, 0, 450), i = Math.floor(f), j = Math.min(450, i + 1); return lerp(ROLLT[i], ROLLT[j], f - i); }
function passSpeed(d, va) { const need = d + rollD(va); let lo = va, hi = 45; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (rollD(m) < need) lo = m; else hi = m; } return hi; }
const arriveV = d => clamp(6 + d * 0.1, 6, 11); // crisp passes: still moving well when they arrive
function rollTime(v0, va) { let t = 0, v = v0; while (v > va && t < 6) { v -= (AIR * v * v + ROLL_C * v + ROLL_F) / 60; t += 1 / 60; } return t; }
// lofted ball: launch speed for a fixed angle that lands d metres away
const LOFT = { lob: [0.58, -4], cross: [0.46, -1.5], long: [0.64, -3], throwlong: [0.68, 0] }; // launch angle (driven lob ~33 deg, whipped cross ~26 deg), backspin (hangs, then checks)
function solveLob(d, ang, ts = 0) {
  let lo = 2, hi = 40, T = 1;
  for (let k = 0; k < 18; k++) {
    const v = (lo + hi) / 2, s = { x: 0, y: BR, z: 0, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, vz: 0, wy: 0, ts }; let t = 0;
    while (t < 5) { const bo = ballIntegrate(s, 1 / 60); t += 1 / 60; if (bo || s.vy <= 0 && s.y <= BR + 0.01) break; } // first landing
    if (s.x < d) lo = v; else hi = v; T = t;
  }
  const v = (lo + hi) / 2; return { vh: Math.cos(ang) * v, vy: Math.sin(ang) * v, t: T };
}
// where does a kicked ball cross the plane x = gx?
function crossPlane(x, y, z, vx, vy, vz, wy, gx, ts = 0) {
  const s = { x, y, z, vx, vy, vz, wy, ts }, side = sgn(gx - x);
  for (let t = 0; t < 4; t += 1 / 60) { ballIntegrate(s, 1 / 60); if ((s.x - gx) * side >= 0) return { y: s.y, z: s.z, t }; if (Math.abs(s.vx) < 0.3) break; }
  return null;
}
// predicted path of the free ball for the next 2.5 s (AI uses it to intercept)
const PATH = Array.from({ length: 80 }, () => ({ t: 0, x: 0, y: 0, z: 0 }));
function predict() {
  if (G.pathTick === G.tick) return G.path;
  G.pathTick = G.tick; const b = G.ball; let n = 0;
  if (b.owner || b.holder || G.phase !== 'play') { const q = PATH[0]; q.t = 0; q.x = b.x; q.y = b.y; q.z = b.z; G.path = PATH.slice(0, 1); return G.path; }
  const s = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, wy: b.wy, ts: b.ts || 0 };
  for (let i = 0; i <= 150 && n < PATH.length; i++) {
    if (i % 2 === 0) { const q = PATH[n++]; q.t = i / 60; q.x = s.x; q.y = s.y; q.z = s.z; }
    ballIntegrate(s, 1 / 60);
    if (s.y <= BR + 0.001 && Math.hypot(s.vx, s.vz) < 0.05) { const q = PATH[n++]; q.t = (i + 1) / 60; q.x = s.x; q.y = s.y; q.z = s.z; break; }
  }
  G.path = PATH.slice(0, n); return G.path;
}
function intercept(p, speed, react = 0.12, maxH = 2.35) {
  const path = predict();
  for (const q of path) {
    if (q.y > maxH) continue;
    const d = Math.max(0, Math.hypot(q.x - p.x, q.z - p.z) - 0.45);
    if (react + d / speed <= q.t) return { t: q.t, x: q.x, z: q.z, y: q.y };
  }
  const q = path[path.length - 1], d = Math.hypot(q.x - p.x, q.z - p.z);
  return { t: Math.max(q.t, react + d / speed), x: q.x, z: q.z, y: q.y };
}

// ---------------- players ----------------
function topSpeed(p, kind) {
  const pace = 0.86 + p.at.pace / 100 * 0.2, stam = 0.8 + 0.2 * p.stamina;
  let v = kind === 'sprint' ? 8.5 * stam : kind === 'run' ? 7.0 : kind === 'jog' ? 4.6 : 2.2;
  v *= pace * p.T.d.speed; if (G.ball.owner === p) v *= 0.92; if (p.isGK) v *= 0.93;
  return v;
}
function makePlayer(T, i, slot, info, num) {
  const isGK = slot[2] === 'GK', kit = isGK ? (T.kit.gk || [T.def.gk[0], T.def.gk[1], T.def.gk[0]]) : T.kit, light = lum(kit[0]) > 0.62;
  const trim = colDist(kit[1], kit[0]) > 60 ? kit[1] : light ? 0x1a1a1a : 0xffffff;
  const rig = Rig.build({ shirt: kit[0], shorts: kit[1], socks: kit[2], trim, skin: info.skin, hair: info.hair, hairStyle: info.hairStyle, num, gk: isGK, glove: 0xf4f4f4, numCol: light ? 0x111111 : 0xffffff, numOut: light ? 0xffffff : 0x000000 });
  World.match.add(rig.root);
  return {
    id: G.players.length, T, team: T.idx, slot: i, fx: slot[0], fz: slot[1], role: slot[2], isGK, num, name: info.name, at: info.attrs,
    x: 0, z: 0, vx: 0, vz: 0, face: 0, px: 0, pz: 0, pface: 0, want: { x: 0, z: 0, s: 0 }, wantFace: null, sprint: false, frozen: false,
    stamina: 1, busy: 0, cd: 0, state: 'ok', st: 0, stDur: 0, charge: 0, q: null, touchPh: 0, human: false,
    ps: { g: 0, a: 0, sh: 0, on: 0, pa: 0, pk: 0, tk: 0, sv: 0 },
    anim: { kind: 'move', t: 0, ph: Math.random() * TAU, spd: 0, side: 1 },
    ai: { mode: 'shape', tx: 0, tz: 0, think: Math.random() * 0.3, dir: 0, mark: null, spot: null, spotT: 0, wait: 0 },
    rig, dive: null,
  };
}
function place(p, x, z, face) { if (p.off) return; p.x = p.px = x; p.z = p.pz = z; p.vx = p.vz = 0; if (face != null) p.face = p.pface = face; p.state = 'ok'; p.busy = 0; setAnim(p, 'move'); }
function setAnim(p, kind, o) { const a = p.anim; a.kind = kind; a.t = 0; a.dur = 0; a.pow = null; a.loft = 0; a.high = 0; a.jump = 0; a.style = 0; a.hold = false; if (o) Object.assign(a, o); }
function makeTeam(idx, id, kit, dir, human) {
  const def = TEAMS[id], lu = lineup(id, G.mode), form = FORMATIONS[lu.form];
  const T = { idx, id, def, kit, dir, human, score: 0, players: [], ctrl: null, d: (human || G.demo) ? DIFF[1] : DIFF[G.diff], form, phase: 'defend', chaser: null, presser: null, cover: null, thinkT: 0, switchT: 0, callPress: 0 };
  form.forEach((s, i) => { const p = makePlayer(T, i, s, lu.players[i], lu.nums[i]); T.players.push(p); G.players.push(p); });
  T.gkP = T.players[0]; return T;
}
const newStats = () => ({ shots: 0, onT: 0, passes: 0, passOk: 0, tackles: 0, fouls: 0, corners: 0, poss: 0, saves: 0 });
function newMatch(o) {
  G.mode = o.mode; G.P = MODES[o.mode]; G.halfLen = o.halfLen; G.diff = o.diff; G.demo = !!o.demo; G.human = o.human; G.cup = null;
  G.home = o.home; G.away = o.away;
  const kits = chooseKits(o.home, o.away, o.kit);
  World.build(G.P, kits, !!o.night);
  G.weather = o.weather || 'clear'; G.roll = { clear: 1, rain: 0.78, snow: 1.3 }[G.weather] || 1;
  World.setWeather(G.weather);
  G.players = [];
  G.teams = [makeTeam(0, o.home, kits[0], 1, o.human === 0), makeTeam(1, o.away, kits[1], -1, o.human === 1)];
  G.teams.forEach(T => { T.tactic = T.human && o.tactic != null ? o.tactic : T.def.tactic != null ? T.def.tactic : 1; });
  G.ballMesh = Rig.ballMesh(); World.match.add(G.ballMesh);
  if (G.weather === 'snow') G.ballMesh.material.color.set(0xff8a2a); // hi-vis ball in the snow
  G.ballBlob = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
  G.ballBlob.rotation.x = -Math.PI / 2; G.ballBlob.visible = !!World.low; World.match.add(G.ballBlob);
  G.ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, wy: 0, px: 0, py: BR, pz: 0, owner: null, holder: null, last: null, kicker: null, kickT: -9, pass: null, shot: null, q: new THREE.Quaternion(), inNet: 0 };
  G.stats = [newStats(), newStats()]; G.goals = []; G.half = 1; G.clock = 0; G.t = 0; G.tick = 0; G.ending = false; G.events = []; G.extra = null; G.stoppages = 0; G.so = null; G.training = null; G.lastMinSaid = false; G.recorded = false;
  G.kickFirst = Math.random() < 0.5 ? 0 : 1;
  setupKickoff(G.kickFirst);
  if (window.Replay) Replay.reset();
  if (!G.demo) { G.phase = 'intro'; G.introT = 0; if (window.UI) UI.intro(true); }
}
const humanTeam = () => (G.human >= 0 ? G.teams[G.human] : null);
const own = p => G.ball.owner === p;
function pressure(p) { let m = 99; for (const q of G.players) if (q.team !== p.team && q.state === 'ok') m = Math.min(m, Math.hypot(q.x - p.x, q.z - p.z)); return clamp((3.2 - m) / 3.2, 0, 1); }
function nearestOpp(p) { let m = 99, o = null; for (const q of G.players) if (q.team !== p.team) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < m) { m = d; o = q; } } return [o, m]; }
function inOwnBox(p, x = G.ball.x, z = G.ball.z) { const P = G.P, gx = -p.T.dir * P.L / 2; return Math.abs(x - gx) <= P.PAd + 0.2 && Math.abs(z) <= P.PAw / 2 + 0.2 && (x - gx) * p.T.dir >= -1; }

// ---------------- kicking ----------------
function launch(p, vx, vy, vz, wy, kind, o = {}) {
  const b = G.ball, wasSet = G.phase === 'set', set = G.set;
  b.owner = null; b.holder = null; b.vx = vx; b.vy = vy; b.vz = vz; b.wy = wy || 0; b.ts = o.ts || 0;
  if (b.y < BR) b.y = BR;
  b.last = p; b.kicker = p; b.kickT = G.t; b.pass = null; b.shot = null; b.inNet = 0;
  p.cd = 0.28; p.charge = 0; p.q = null;
  const pw = Math.hypot(vx, vy, vz);
  if (kind === 'throw') setAnim(p, 'throw', { dur: 0.45 });
  else if (kind === 'gkthrow') setAnim(p, 'gkthrow');
  else if (kind === 'header') setAnim(p, 'header', { dur: 0.5, jump: clamp(b.y - 1.6, 0, 0.6) });
  else { setAnim(p, kind === 'shot' ? 'kick' : 'pass', { dur: kind === 'shot' ? 0.36 : 0.3, pow: clamp(pw / 30, 0.2, 1), loft: vy > 4 ? 1 : 0, spd: Math.hypot(p.vx, p.vz) }); p.busy = Math.max(p.busy, 0.12); }
  const S = G.stats[p.team];
  if (kind === 'shot' || kind === 'header' && o.shot) {
    S.shots++; const gx = p.T.dir * G.P.L / 2, c = crossPlane(b.x, b.y, b.z, vx, vy, vz, wy, gx, b.ts);
    const on = !!(c && Math.abs(c.z) < G.P.GW / 2 + 0.05 && c.y < G.P.GH + 0.05); if (on) { S.onT++; p.ps.on++; } p.ps.sh++;
    b.shot = { from: p, t: G.t, on, pen: !!(wasSet && set && set.type === 'penalty'), kind, dist: Math.hypot(gx - b.x, b.z) };
  } else if (kind !== 'clear') { if (o.receiver) { S.passes++; p.ps.pa++; } b.pass = { from: p, to: o.receiver || null, kind, t: G.t, tx: o.tx, tz: o.tz }; }
  Sound.kick(clamp(pw / 30, 0.1, 1), kind);
  if (wasSet || G.phase === 'kickoff') {
    G.phase = 'play'; G.set = null; for (const q of G.players) q.frozen = false;
    if (G.so) { G.so.kickT = G.t; const dk = G.teams[1 - p.team].gkP; G.so.dk = dk; for (const q of G.players) if (q !== dk) q.frozen = true; } // no rebounds in a shootout
    if (set && set.wall) for (const q of set.wall) setAnim(q, 'header', { dur: 0.55, jump: 0.38 }); // the wall jumps
  }
  // a defender standing right in the path can get a block in (never a clean steal)
  else if (kind !== 'throw' && kind !== 'gkthrow' && vy < 4) {
    const hv = Math.hypot(vx, vz) || 1, ux = vx / hv, uz = vz / hv;
    for (const o of G.players) {
      if (o.team === p.team || o.state !== 'ok') continue;
      const rx = o.x - b.x, rz = o.z - b.z, along = rx * ux + rz * uz, side = Math.abs(rx * uz - rz * ux);
      if (along > 0.1 && along < 1.7 && side < 0.55 && Math.random() < 0.38 * (o.at.def / 80) * (1 - side / 0.55)) {
        b.vx = -ux * hv * 0.25 + rand(-2, 2); b.vz = -uz * hv * 0.25 + rand(-2, 2); b.vy = rand(0.5, 2.5); b.last = o; b.pass = null; b.shot = null; o.cd = 0.2;
        Sound.kick(0.35); break;
      }
    }
  }
}
function kickToPoint(p, tx, tz, kind, o = {}) {
  const P = G.P, b = G.ball;
  tx = clamp(tx, -P.L / 2 + 0.5, P.L / 2 - 0.5); tz = clamp(tz, -P.W / 2 + 0.8, P.W / 2 - 0.8);
  const d = Math.hypot(tx - b.x, tz - b.z), skill = p.at.pass / 100;
  let err = (1.08 - skill) * 0.085 + pressure(p) * 0.035 + (p.sprint ? 0.015 : 0);
  err *= p.T.human ? 0.65 : p.T.d.err;
  const ang = Math.atan2(tz - b.z, tx - b.x) + gauss() * err;
  if (kind === 'lob' || kind === 'cross' || kind === 'long' || kind === 'throwlong') {
    const [la, ts] = LOFT[kind], s = solveLob(d, la, ts), e = 1 + gauss() * err * 0.5;
    // crosses are whipped: a little curl (in- or out-swinging), the rest float on backspin
    const wy = kind === 'cross' ? sgn(rand(-1, 1)) * rand(2.5, 4.5) : 0;
    launch(p, Math.cos(ang) * s.vh * e, s.vy * e, Math.sin(ang) * s.vh * e, wy, kind === 'throwlong' ? 'throw' : kind, { ...o, tx, tz, ts });
  } else {
    // through balls are driven into space (~14 m/s off the boot, like the human one), not rolled
    const va = kind === 'through' ? clamp(6 + d * 0.12, 7, 11) : kind === 'throw' ? 3 : arriveV(d);
    let v = clamp(Math.max(passSpeed(d, va), kind === 'through' ? 13.5 : 0), 4, 31) * (1 + gauss() * err * 0.35);
    const lift = kind === 'throw' ? 3.2 : 0;
    launch(p, Math.cos(ang) * v, lift, Math.sin(ang) * v, 0, kind, { ...o, tx, tz });
  }
}
function leadPoint(p, q, kind) {
  const P = G.P, b = G.ball;
  if (kind === 'through') {
    const rs = Math.hypot(q.vx, q.vz), dir = q.T.dir; let ux = dir, uz = 0;
    if (rs > 2.5) { ux = q.vx / rs; uz = q.vz / rs; if (ux * dir < 0.35) { ux = dir * 0.85; uz = clamp(uz, -0.5, 0.5); } }
    const n = Math.hypot(ux, uz), lead = clamp(5 + rs * 0.9, 5, 13);
    return { x: q.x + ux / n * lead, z: q.z + uz / n * lead };
  }
  let tx = q.x, tz = q.z;
  for (let k = 0; k < 2; k++) {
    const d = Math.hypot(tx - b.x, tz - b.z);
    const lf = LOFT[kind] || LOFT.long, ft = kind === 'ground' ? rollTime(passSpeed(d, arriveV(d)), arriveV(d)) : solveLob(d, lf[0], lf[1]).t;
    tx = q.x + q.vx * ft * 0.75; tz = q.z + q.vz * ft * 0.75;
  }
  return { x: tx, z: tz };
}
function laneRisk(p, tx, tz, speed = 16) {
  let risk = 0; const b = G.ball, ang = Math.atan2(tz - b.z, tx - b.x);
  for (const o of G.players) {
    if (o.team === p.team) continue;
    const od = Math.hypot(o.x - b.x, o.z - b.z);
    if (od < 2.2) { const a = Math.abs(angDiff(ang, Math.atan2(o.z - b.z, o.x - b.x))); if (a < 0.7) risk = Math.max(risk, 0.55 * (1 - a / 0.7)); continue; }
    const [d, t] = segDist(o.x, o.z, b.x, b.z, tx, tz); if (t <= 0.02) continue;
    const ballT = t * Math.hypot(tx - b.x, tz - b.z) / speed, oppT = 0.25 + Math.max(0, d - 0.6) / 7;
    if (oppT < ballT) risk = Math.max(risk, clamp((ballT - oppT) * 2 + 0.3, 0, 1));
  }
  return risk;
}
function pickReceiver(p, ang, kind) {
  let best = null, bs = -1e9;
  for (const q of p.T.players) {
    if (q === p || q.state !== 'ok') continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < 3) continue;
    const a = Math.abs(angDiff(ang, Math.atan2(dz, dx))); if (a > 1.15) continue;
    let s = -a * 3 - d * 0.018 - (kind === 'ground' ? laneRisk(p, q.x, q.z) : 0) * 1.1 - (q.isGK ? 1.2 : 0);
    if (kind === 'through') s += (q.x - p.x) * p.T.dir * 0.03;
    if (s > bs) { bs = s; best = q; }
  }
  return best;
}
function doPass(p, ang, kind) {
  const q = pickReceiver(p, ang, kind === 'lob' && inFinalWide(p) ? 'cross' : kind);
  if (!q) { const d = kind === 'lob' ? 25 : kind === 'through' ? 18 : 12; kickToPoint(p, p.x + Math.cos(ang) * d, p.z + Math.sin(ang) * d, kind === 'lob' ? 'lob' : 'ground'); return null; }
  const k = kind === 'lob' && inFinalWide(p) ? 'cross' : kind, t = leadPoint(p, q, k);
  kickToPoint(p, t.x, t.z, k, { receiver: q });
  return q;
}
function inFinalWide(p) { const P = G.P; return (p.x * p.T.dir) > P.L / 2 - P.PAd - 8 && Math.abs(p.z) > P.PAw / 2 - 4; }
// shot: power 0..1, aim -1..1 across the goal (null = auto far post)
function shoot(p, power, aim, o = {}) {
  const P = G.P, b = G.ball, gx = p.T.dir * P.L / 2;
  let tz = aim == null ? -sgn(b.z || rand(-1, 1)) * P.GW * 0.3 : clamp(aim, -1, 1) * P.GW * 0.42;
  if (aim == null && Math.abs(b.z) < 3) tz = sgn(rand(-1, 1)) * P.GW * 0.3;
  // shape: a soft shot is placed low, a hard one is driven with topspin so it rises and dips under the bar
  let ty = clamp(0.25 + power * power * 1.5, 0.2, 2.15);
  if (o.header) ty = rand(0.3, 1.2);
  const skill = p.at.shot / 100, dist = Math.hypot(gx - b.x, tz - b.z);
  if (o.finesse) { tz = clamp(tz * 1.12, -P.GW / 2 + 0.3, P.GW / 2 - 0.3); ty = clamp(ty, 0.45, 1.8); }
  // placement costs accuracy: power, pressure, distance and first-time strikes all spray it
  let err = (1.15 - skill) * (0.03 + power * power * 0.075) + pressure(p) * 0.045 + dist / 800 + (o.first ? 0.025 : 0);
  err *= (p.T.human ? 0.85 : p.T.d.err) * (o.finesse ? 0.75 : 1);
  const speed = o.header ? 10 + power * 7 : o.finesse ? clamp(12 + power * 11 + skill * 2.5, 11, 25) : clamp(13 + power * 15 + skill * 3.5, 11, 31.5);
  // finesse: curl it in from outside the post
  let wy = 0;
  if (o.finesse) wy = sgn(tz || 1) * sgn(gx - b.x) * (7 + power * 5); // aimed outside the post, bends back in
  const ts = o.header ? 0 : o.finesse ? 2 : 1 + power * 4;
  // solve direction + elevation so the ball reaches (gx, ty, tz)
  let ang = Math.atan2(tz - b.z, gx - b.x), el = Math.atan2(ty - b.y + 0.5 * GRAV * (dist / speed) ** 2, dist);
  for (let k = 0; k < 5; k++) {
    const c = crossPlane(b.x, b.y, b.z, Math.cos(ang) * Math.cos(el) * speed, Math.sin(el) * speed, Math.sin(ang) * Math.cos(el) * speed, wy, gx, ts);
    if (!c) { el += 0.05; continue; }
    el += (ty - c.y) / Math.max(4, dist) * 0.9; ang -= Math.atan2(c.z - tz, Math.max(4, dist)) * Math.sign(gx - b.x) * 0.9;
  }
  ang += gauss() * err; el += gauss() * err * 0.7 + (power > 0.9 ? (power - 0.9) * 0.6 : 0);
  const vh = Math.cos(el) * speed;
  launch(p, Math.cos(ang) * vh, Math.sin(el) * speed, Math.sin(ang) * vh, wy, o.header ? 'header' : 'shot', { shot: true, ts });
}
// ---------------- skill moves ----------------
function doSkill(p, inAng) {
  const b = G.ball; if ((p.skillCd || 0) > 0 || !own(p) || p.state !== 'ok') return;
  p.skillCd = 0.8;
  const rel = inAng == null ? 0 : angDiff(p.face, inAng), ctrl = p.at.ctrl / 100, ok = Math.random() < 0.5 + ctrl * 0.45;
  if (Math.abs(rel) < 0.6) { // knock it past and race onto it
    const a = p.face, sp = Math.hypot(p.vx, p.vz), hu = p.human && p.T.human, v = hu ? Math.max(6.5, sp + 2.6) : 9.5; // yours: pushed a few metres past him, back on your toe in about a second
    b.owner = null; b.vx = Math.cos(a) * v + (hu ? 0 : p.vx * 0.25); b.vz = Math.sin(a) * v + (hu ? 0 : p.vz * 0.25); b.vy = 0.3; b.kicker = p; b.kickT = G.t; b.last = p; b.pass = null; p.cd = 0.08;
    p.burst = 0.9; p.stamina = Math.max(0, p.stamina - 0.04); setAnim(p, 'pass', { dur: 0.22, pow: 0.25, spd: Math.hypot(p.vx, p.vz) }); Sound.kick(0.2);
  } else if (Math.abs(rel) < 2.3) { // sharp cut
    const a = p.face + clamp(rel, -1.4, 1.4);
    p.face = a; p.vx = Math.cos(a) * 6.4; p.vz = Math.sin(a) * 6.4; b.x = p.x + Math.cos(a) * 0.65; b.z = p.z + Math.sin(a) * 0.65;
    setAnim(p, 'skill', { side: sgn(rel), dur: 0.36 });
  } else { // drag-back
    p.face = inAng; p.vx *= -0.2; p.vz *= -0.2; b.x = p.x + Math.cos(inAng) * 0.45; b.z = p.z + Math.sin(inAng) * 0.45;
    setAnim(p, 'skill', { side: 2, dur: 0.42 });
  }
  let beat = 0;
  for (const o of G.players) {
    if (o.team === p.team || o.state !== 'ok' || Math.hypot(o.x - p.x, o.z - p.z) > 3.2) continue;
    if (ok) { o.stagger = 0.5; o.busy = Math.max(o.busy, 0.35); beat++; }
  }
  if (beat) say('skill', { name: p.name }, 0.8);
  if (!ok && Math.random() < 0.4 && own(p)) { b.owner = null; const a = p.face + rand(-1.2, 1.2); b.vx = Math.cos(a) * 4; b.vz = Math.sin(a) * 4; b.last = p; b.kicker = p; b.kickT = G.t; p.cd = 0.25; }
}
function clearBall(p) { // hoof it away from danger
  const dir = p.T.dir, ang = Math.atan2(rand(-0.5, 0.5), dir), d = rand(30, 45);
  kickToPoint(p, G.ball.x + Math.cos(ang) * d, G.ball.z + Math.sin(ang) * d * 0.6 + sgn(G.ball.z || 1) * 8, 'long');
}

// ---------------- tackles + fouls ----------------
function tackle(p) {
  if (p.busy > 0 || p.state !== 'ok') return;
  const b = G.ball, c = b.owner; p.busy = 0.5; setAnim(p, 'tackle', { side: 1 });
  const bd = Math.hypot(b.x - p.x, b.z - p.z), hu = p.human && p.T.human;
  // the player you control steps in and the tackle goes to the ball (it used to whiff at anything past ~1 m)
  if (hu && bd < 2.4 && b.y < 0.6) { const a = Math.atan2(b.z - p.z, b.x - p.x), v = Math.max(Math.hypot(p.vx, p.vz), 6); p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.face = a; p.busy = 0.42; }
  if (!c) { if (bd < (hu ? 1.8 : 1.3) && b.y < 0.6) take(p); return; }
  if (c.team === p.team || bd > (hu ? 2.0 : 1.45)) return;
  const front = Math.cos(angDiff(p.face, Math.atan2(b.z - p.z, b.x - p.x)));
  let ch = 0.42 + (p.at.def - c.at.ctrl) / 100 * 0.9 + front * 0.12 - (bd - 0.8) * 0.25, behind = false;
  if (hu) { // timing + position instead of a coin flip: win it when the ball is off his feet; from behind risks a foul
    const exposed = clamp((Math.hypot(b.x - c.x, b.z - c.z) - 0.4) / 0.5, 0, 1);
    behind = Math.cos(angDiff(c.face, Math.atan2(p.z - c.z, p.x - c.x))) < -0.2;
    ch = 0.62 + exposed * 0.3 + (p.at.def - c.at.ctrl) / 100 * 0.5 - Math.max(0, bd - 1.3) * 0.5 - (behind ? 0.3 : 0);
  } else ch *= p.T.human ? 1.15 : p.T.d.tackle * 0.85 + 0.15;
  G.stats[p.team].tackles++;
  if (Math.random() < ch) {
    p.ps.tk++; if (Math.random() < 0.4) say('tackle', { name: p.name }, 0.5);
    if (Math.random() < 0.6) { p.busy = 0; take(p); } else { b.owner = null; const a = p.face + rand(-0.6, 0.6); b.vx = Math.cos(a) * 5; b.vz = Math.sin(a) * 5; b.vy = 0.5; b.last = p; b.kicker = p; b.kickT = G.t; p.busy = 0.15; }
    c.busy = 0.45; c.cd = 0.4; c.stagger = 0.4; setAnim(c, 'move');
  } else if (Math.random() < (behind ? 0.35 : 0.05)) foul(p, c);
}
function slide(p) {
  if (p.busy > 0 || p.state !== 'ok') return;
  p.state = 'slide'; p.st = 0; p.busy = 1.25; p.slideV = Math.max(7.5, Math.hypot(p.vx, p.vz) + 2); p.slideHit = false;
  setAnim(p, 'slide', { side: 1 });
}
function slideContact(p) {
  if (p.st > 0.75 || p.slideDone) return;
  const b = G.ball, fx = p.x + Math.cos(p.face) * 0.85, fz = p.z + Math.sin(p.face) * 0.85;
  if (!p.slideHit && b.y < 0.6 && Math.hypot(b.x - fx, b.z - fz) < 0.7 && !(b.holder)) {
    p.slideHit = true; const c = b.owner;
    if (c && c.team !== p.team) { c.busy = 0.5; c.cd = 0.5; }
    b.owner = null; const a = p.face + rand(-0.5, 0.5), v = rand(5, 9); b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; b.vy = rand(0, 1.5); b.last = p; b.kickT = G.t; b.kicker = p;
    G.stats[p.team].tackles++; p.ps.tk++; Sound.kick(0.4);
  }
  for (const o of G.players) {
    if (o.team === p.team || o.state !== 'ok') continue;
    if (Math.hypot(o.x - fx, o.z - fz) < 0.6) {
      p.slideDone = true;
      fall(o, 1.1);
      if (!p.slideHit) foul(p, o, true);
      return;
    }
  }
}
function fall(p, dur) { p.state = 'fall'; p.st = 0; p.stDur = dur; p.busy = dur; setAnim(p, 'fall', { dur, side: sgn(rand(-1, 1)) }); if (G.ball.owner === p) { G.ball.owner = null; } }
function foul(f, v, hard) {
  if (G.phase !== 'play') return;
  G.stats[f.team].fouls++;
  if (v.state === 'ok') fall(v, 1.1);
  const P = G.P, fx = v.x, fz = v.z, gx = -f.T.dir * P.L / 2; // fouling team's own goal
  const inBox = Math.abs(fx - gx) <= P.PAd && Math.abs(fz) <= P.PAw / 2, b = G.ball;
  // cards: reckless slides (from behind) get booked; hauling down the last man through on goal is a red
  let card = null;
  if (hard) { const behind = Math.cos(angDiff(f.face, v.face)) > 0.5; if (Math.random() < (behind ? 0.7 : 0.25)) card = 'yellow'; }
  const through = Math.hypot(fx - gx, fz) < 30 && Math.hypot(b.x - v.x, b.z - v.z) < 3 && Math.cos(angDiff(v.face, Math.atan2(-fz, gx - fx))) > 0.3
    && !f.T.players.some(q => q !== f && !q.isGK && !q.off && q.state === 'ok' && (q.x - fx) * f.T.dir < -0.5 && Math.abs(q.z - fz) < 16);
  if (through) card = inBox ? card || 'yellow' : 'red';
  if (card === 'yellow' && f.yellow) card = 'red';
  // advantage: the fouled side keeps a promising attack going if a team-mate is first to the ball
  let adv = false;
  if (!inBox && card !== 'red' && !G.so && !G.training && fx * v.T.dir > -P.L * 0.12) {
    let mate = 99, opp = 99;
    for (const q of G.players) { if (q === v || q.off || q.state !== 'ok') continue; const d = Math.hypot(q.x - b.x, q.z - b.z); if (q.team === v.team) mate = Math.min(mate, d); else opp = Math.min(opp, d); }
    adv = mate < 6 && mate + 1.5 < opp;
  }
  if (adv) { G.adv = { team: v.team, x: fx, z: fz, t: G.t, by: f }; if (window.UI) UI.flash('ADVANTAGE', v.T); }
  else { deadBall(inBox ? 'penalty' : 'free', v.team, fx, fz, inBox ? 'PENALTY!' : 'FOUL', { by: f, hard }); say(inBox ? 'pen' : 'foul', {}, inBox ? 2 : 1); }
  if (card) {
    f.yellow = (f.yellow || 0) + 1; G.stats[f.team].cards = (G.stats[f.team].cards || 0) + 1;
    if (card === 'red') sendOff(f);
    if (window.Comm) Comm.later(1.2, card, { name: f.name, team: f.T.def.name, n: f.T.players.filter(q => !q.off).length }, 2);
    if (window.UI) setTimeout(() => UI.card(card, f), 700);
  }
}
function sendOff(p) {
  p.off = true; p.state = 'off'; p.x = p.px = -G.P.L / 2 + 6 + p.slot; p.z = p.pz = G.P.W / 2 + 6; p.rig.root.visible = false;
  if (G.ball.owner === p) G.ball.owner = null;
  const T = p.T; if (T.ctrl === p) setCtrl(T, T.players.find(q => !q.off && !q.isGK));
}
function take(p) {
  const b = G.ball;
  if (b.pass && b.pass.to && b.pass.from.team === p.team && b.pass.from !== p) { G.stats[p.team].passOk++; b.pass.from.ps.pk++; p.lastPassFrom = b.pass.from; p.lastPassT = G.t; }
  b.pass = null; b.shot = null;
  // sprinting onto it with the stick held: first touch pushes it a couple of metres ahead into space, where the stick points
  // (never back the way he came: running to meet a pass with sprint held used to knock it back at the passer)
  const sp = Math.hypot(p.vx, p.vz), I = Input.S, sa = Math.atan2(I.mz, I.mx);
  if (p.human && I.held.sprint && I.mag > 0.15 && !p.T.lock && sp > 5.5 && G.phase === 'play' && b.kicker !== p && Math.cos(angDiff(sa, Math.atan2(p.vz, p.vx))) > 0.5) {
    b.owner = null; b.vx = Math.cos(sa) * (sp + 2); b.vz = Math.sin(sa) * (sp + 2); b.vy = 0.2; b.last = p; b.kicker = p; b.kickT = G.t; p.cd = 0.1; p.burst = 0.6; Sound.kick(0.15); return;
  }
  b.owner = p; b.holder = null; b.last = p; b.vy = 0; b.y = BR; p.touchPh = 0;
}

// ---------------- loose ball + keeper hands ----------------
function looseBall(dt) {
  const b = G.ball; if (b.owner || b.holder || G.phase === 'goal' || G.phase === 'dead') return;
  let best = null, bd = 9, bestHands = false;
  const fresh = b.kicker && G.t - b.kickT < 0.16; // reaction time: a just-kicked ball can't be trapped by the other team
  for (const p of G.players) {
    if (p.state !== 'ok' || p.cd > 0 || p.busy > 0.2) continue;
    if (fresh && p.team !== b.kicker.team) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    const hands = p.isGK && G.phase === 'play' && inOwnBox(p) && inOwnBox(p, p.x, p.z);
    const reach = hands ? 1.0 : b.y < 0.95 ? 0.62 : 0.5, top = hands ? 2.55 : 2.5;
    if (d < reach && b.y < top && d < bd) { best = p; bd = d; bestHands = hands; }
  }
  if (!best) return;
  const p = best, v = Math.hypot(b.vx - p.vx, b.vz - p.vz, b.vy);
  if (p.q) { doQueued(p); return; }
  if (bestHands) { keeperGather(p, v); return; }
  if (b.y >= 1.6) { aerial(p); return; }
  if (b.y >= 0.95) { cushion(p, v); return; }
  const ctrl = p.at.ctrl / 100;
  const ok = v < 11 + ctrl * 7 || Math.random() < clamp((28 - v) / 14, 0, 1) * (0.5 + ctrl * 0.5);
  if (ok) take(p);
  else deflect(p, bd);
}
function deflect(p, bd) {
  const b = G.ball, nx = (b.x - p.x) / (bd || 1), nz = (b.z - p.z) / (bd || 1), vn = b.vx * nx + b.vz * nz;
  if (b.shot && b.shot.from.team !== p.team || b.pass && b.pass.kind === 'cross' && b.pass.from.team !== p.team) { // blocked shot/cross: keeps pace, spins off at an angle (often out for a corner)
    const sp = Math.hypot(b.vx, b.vz) * rand(0.35, 0.6), a = Math.atan2(b.vz, b.vx) + sgn(rand(-1, 1)) * rand(0.6, 1.4);
    b.vx = Math.cos(a) * sp; b.vz = Math.sin(a) * sp; b.vy = rand(0.5, 3.5); b.last = p; p.cd = 0.3; b.shot = null; b.wy = 0; b.ts = 0; Sound.kick(0.4); return;
  }
  b.wy *= 0.3; b.ts = 0; // a deflection kills most of the spin
  if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * nz; }
  b.vx *= 0.45; b.vz *= 0.45; b.vy = Math.abs(b.vy) * 0.3 + rand(0, 1.2); b.last = p; p.cd = 0.25; Sound.kick(0.25);
}
function cushion(p, v) { // chest / thigh: kill the ball at your feet
  const b = G.ball;
  if (v > 22 && Math.random() < 0.5) { deflect(p, Math.hypot(b.x - p.x, b.z - p.z)); return; }
  b.vx = p.vx * 0.85 + Math.cos(p.face) * 0.8; b.vz = p.vz * 0.85 + Math.sin(p.face) * 0.8; b.vy = 0.4; b.last = p; p.cd = 0.1;
  setAnim(p, 'header', { dur: 0.35, jump: 0 }); Sound.kick(0.12, 'chest');
}
function keeperGather(p, v) {
  const b = G.ball, gk = p.at.gk / 100 * p.T.d.gk, off = Math.hypot(b.x - p.x, b.z - p.z);
  // a rocket at the body can (rarely) squirm through him
  if (b.shot && v > 22 && Math.random() < clamp((v - 22) * 0.012 + off * 0.05, 0, 0.16) * (1.3 - gk)) { b.vx *= 0.8; b.vz *= 0.8; b.vy = Math.abs(b.vy) * 0.3; p.cd = 0.3; return; }
  // catch it if it's at a comfortable height and not too hot; otherwise beat it away
  const catchP = clamp(1.4 - v / 27 - Math.abs(b.y - 1.1) * 0.3 - off * 0.25, 0.12, 0.98) * (0.75 + gk * 0.3);
  if (b.shot && b.shot.from.team !== p.team) { G.stats[p.team].saves++; p.ps.sv++; say('save', { name: p.name }); }
  if (b.y > 1.7) setAnim(p, 'header', { dur: 0.5, jump: clamp(b.y - 1.8, 0.1, 0.6) }); // up to claim / punch it at its highest
  if (Math.random() < catchP) { hold(p); }
  else parry(p, Math.random() < 0.5 ? 0 : sgn(b.z - p.z || rand(-1, 1)));
}
function hold(p) { const b = G.ball; b.owner = null; b.holder = p; b.vx = b.vy = b.vz = 0; b.last = p; b.pass = null; b.shot = null; p.ai.hold = 0; p.state = p.state === 'dive' ? 'dive' : 'ok'; Sound.kick(0.15, 'catch'); }
// lat: +-1 = pushed away to that side (diving save), 0 = beaten away in front of him (standing save)
function parry(p, lat = 0) {
  const b = G.ball, P = G.P, dir = p.T.dir, gx = -dir * P.L / 2, nearLine = Math.abs(b.x - gx) < 6, v = Math.hypot(b.vx, b.vy, b.vz);
  const high = b.y > P.GH - 0.6, wide = Math.abs(b.z) > P.GW / 2 - 1.4;
  if (nearLine && b.shot && b.shot.on && (high || wide) && Math.random() < (high && wide ? 0.85 : 0.65)) {
    // tipped round the post / over the bar: fast enough sideways/upwards to clear the frame before the line
    const vx = rand(1.5, 3), tl = Math.max(0.05, (Math.abs(gx - b.x) + 0.3) / vx);
    b.vx = -dir * vx;
    if (high && (!wide || Math.random() < 0.5)) { b.vy = Math.max(rand(3, 5), (P.GH + 0.45 - b.y + 0.5 * GRAV * tl * tl) / tl); b.vz *= 0.4; }
    else { b.vz = sgn(b.z) * Math.max(rand(3.5, 6), (P.GW / 2 + 0.45 - Math.abs(b.z)) / tl + 0.5); b.vy = rand(1, 2.5); }
  } else if (lat) { // strong wrists: pushed wide, away from goal
    const s = Math.max(4, v * rand(0.22, 0.4)), a = rand(0.25, 0.9);
    b.vx = dir * Math.sin(a) * s; b.vz = lat * Math.cos(a) * s; b.vy = rand(0.8, 3);
  } else { // beaten away in front: the dangerous rebound
    const s = Math.max(3, v * rand(0.18, 0.32));
    b.vx = dir * s; b.vz = b.vz * 0.25 + rand(-4, 4); b.vy = rand(1, 3.5);
  }
  b.last = p; b.kickT = G.t; b.kicker = p; p.cd = 0.4; b.shot = null; b.wy = 0; b.ts = 0; Sound.kick(0.5); Sound.ooh();
}
function aerial(p) { // header or chest
  const b = G.ball, P = G.P;
  const gx = p.T.dir * P.L / 2, dg = Math.hypot(gx - b.x, b.z), mine = b.pass && b.pass.to === p && b.pass.from.team === p.team;
  if ((p.T.human && p.human) || (mine && dg > 18)) { // head it down to your own feet
    b.vx = p.vx * 0.6 + Math.cos(p.face) * 0.6; b.vz = p.vz * 0.6 + Math.sin(p.face) * 0.6; b.vy = 0.6; b.last = p; p.cd = 0.14; setAnim(p, 'header', { dur: 0.45, jump: clamp(b.y - 1.75, 0, 0.6) }); Sound.kick(0.15, 'chest'); return;
  }
  if (dg < 16 && Math.abs(b.z) < P.PAw / 2) shoot(p, rand(0.5, 0.9), rand(-1, 1), { header: true });
  else if ((b.x * p.T.dir) < -P.L / 6) { const a = Math.atan2(rand(-0.6, 0.6), p.T.dir); launch(p, Math.cos(a) * 14, 6, Math.sin(a) * 14, 0, 'header'); }
  else { const q = pickReceiver(p, p.face, 'ground'); if (q) { const d = Math.hypot(q.x - b.x, q.z - b.z), a = Math.atan2(q.z - b.z, q.x - b.x), v = clamp(d * 0.9, 5, 14); launch(p, Math.cos(a) * v, 2.5, Math.sin(a) * v, 0, 'header', { receiver: q }); } else { launch(p, Math.cos(p.face) * 9, 3, Math.sin(p.face) * 9, 0, 'header'); } }
}
function doQueued(p) {
  const q = p.q, b = G.ball; p.q = null;
  const ang = q.ang;
  if (q.kind === 'shoot') {
    const pw = Math.max(0.45, p.charge || q.power || 0.7);
    if (b.y > 1.1) shoot(p, pw * 0.8, q.aim, { header: true, first: true }); else shoot(p, pw, q.aim, { first: true });
  } else if (q.kind === 'pass' || q.kind === 'through' || q.kind === 'lob') {
    if (b.y > 1.2) { const r = pickReceiver(p, ang, 'ground'); if (r) { const d = Math.hypot(r.x - b.x, r.z - b.z), a = Math.atan2(r.z - b.z, r.x - b.x), v = clamp(d, 6, 15); launch(p, Math.cos(a) * v, 2.5, Math.sin(a) * v, 0, 'header', { receiver: r }); } else launch(p, Math.cos(ang) * 10, 3, Math.sin(ang) * 10, 0, 'header'); }
    else doPass(p, ang, q.kind === 'pass' ? 'ground' : q.kind);
  }
}

// ---------------- dribbling ----------------
function dribble(p, dt) {
  const b = G.ball, sp = Math.hypot(p.vx, p.vz);
  p.touchPh += dt * (3 + sp * 0.5);
  const touch = Math.pow(Math.max(0, Math.sin(p.touchPh)), 3);
  const ahead = 0.4 + sp * 0.055 + touch * (0.1 + sp * 0.045) + (p.sprint && sp > 7 ? 0.35 : 0);
  const fx = Math.cos(p.face), fz = Math.sin(p.face);
  const tx = p.x + fx * ahead + p.vx * dt, tz = p.z + fz * ahead + p.vz * dt;
  const k = Math.min(1, dt * 16);
  const nx = b.x + (tx - b.x) * k, nz = b.z + (tz - b.z) * k;
  b.vx = (nx - b.x) / dt; b.vz = (nz - b.z) / dt; b.vy = 0; b.x = nx; b.z = nz; b.y = BR; b.wy = 0;
  // defenders standing on the ball can steal it
  for (const o of G.players) {
    if (o.team === p.team || o.state !== 'ok' || o.busy > 0) continue;
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (d < 0.55) {
      const ch = dt * 2.2 * (o.at.def / Math.max(40, p.at.ctrl)) * (o.T.human ? 1.2 : o.T.d.tackle) * (1 + (0.55 - d) * 2);
      if (Math.random() < ch) { if (Math.random() < 0.5) take(o); else { b.owner = null; const a = Math.atan2(b.z - o.z, b.x - o.x) + rand(-1, 1); b.vx = Math.cos(a) * 4; b.vz = Math.sin(a) * 4; b.last = o; } p.cd = 0.35; return; }
    }
  }
}

// ---------------- goal frame + nets ----------------
function goalFrame(b) {
  const P = G.P, pr = P.n === 11 ? 0.06 : 0.05;
  for (const s of [-1, 1]) {
    const gx = s * P.L / 2; if (Math.abs(b.x - gx) > 3.2) continue;
    // posts
    for (const zs of [-1, 1]) {
      const pz = zs * (P.GW / 2 + pr), dx = b.x - gx, dz = b.z - pz, d = Math.hypot(dx, dz);
      if (b.y < P.GH + pr && d < BR + pr && d > 0) { const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz; b.x = gx + nx * (BR + pr); b.z = pz + nz * (BR + pr); if (vn < 0) { b.vx -= 1.65 * vn * nx; b.vz -= 1.65 * vn * nz; if (-vn > 4) { Sound.post(clamp(-vn / 25, 0.2, 1)); if (b.shot) say('post', {}, 1.5); } } }
    }
    // crossbar
    if (Math.abs(b.z) < P.GW / 2 + pr) {
      const dx = b.x - gx, dy = b.y - (P.GH + pr), d = Math.hypot(dx, dy);
      if (d < BR + pr && d > 0) { const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny; b.x = gx + nx * (BR + pr); b.y = P.GH + pr + ny * (BR + pr); if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; if (-vn > 4) { Sound.post(clamp(-vn / 25, 0.2, 1)); if (b.shot) say('post', {}, 1.5); } } }
    }
    // net box behind the line
    const ins = (b.x - gx) * s;
    if (ins > BR * 0.5 && ins < P.net + 0.3 && Math.abs(b.z) < P.GW / 2 + 0.3 && b.y < P.GH + 0.3) {
      if (b.inNet === s || (Math.abs(b.z) < P.GW / 2 && b.y < P.GH)) {
        b.inNet = s;
        const back = gx + s * (P.net - BR);
        if ((b.x - back) * s > 0) { const hit = Math.abs(b.vx); b.x = back; b.vx = -b.vx * 0.12; b.vz *= 0.4; b.vy *= 0.4; World.netHit(s, b.z, b.y, hit); Sound.net(clamp(hit / 25, 0.1, 1)); }
        if (Math.abs(b.z) > P.GW / 2 - BR) { b.z = sgn(b.z) * (P.GW / 2 - BR); b.vz = -b.vz * 0.15; b.vx *= 0.6; }
        const top = lerp(P.GH, P.GH * 0.72, clamp(ins / P.net, 0, 1)) - BR;
        if (b.y > top) { b.y = top; b.vy = -Math.abs(b.vy) * 0.1; b.vx *= 0.6; }
      } else if (b.inNet !== s) { // side/top netting from outside: stop it dead
        b.vx *= -0.1; b.vz *= -0.1; b.vy = Math.min(b.vy, 0);
        if (Math.abs(b.z) >= P.GW / 2) b.z = sgn(b.z) * (P.GW / 2 + 0.3 + BR);
      }
    }
  }
}

// ---------------- rules ----------------
function checkRules() {
  const b = G.ball, P = G.P;
  if (G.phase !== 'play') return;
  const L2 = P.L / 2, W2 = P.W / 2;
  // advantage: called back if the fouled side loses it straight away, otherwise play on
  if (G.adv) { const a = G.adv; if (G.t - a.t > 3) G.adv = null; else if ((b.owner && b.owner.team !== a.team) || (b.holder && b.holder.team !== a.team)) { G.adv = null; deadBall('free', a.team, a.x, a.z, 'FREE KICK', { by: a.by }); return; } }
  if (Math.abs(b.x) > L2 + BR) {
    const s = sgn(b.x);
    if (Math.abs(b.z) < P.GW / 2 && b.y < P.GH && !b.holder) { goal(s > 0 ? G.teams.find(t => t.dir > 0).idx : G.teams.find(t => t.dir < 0).idx); return; }
    if (b.holder) return;
    if (b.shot && Math.abs(b.z) < P.GW / 2 + 3.5 && b.y < P.GH + 2) Sound.ooh(); // so close!
    if (b.shot) say(b.y > P.GH ? 'over' : 'wide');
    const defT = G.teams.find(t => t.dir === -s); // team defending that end
    const lastDef = b.last && b.last.team === defT.idx;
    if (lastDef) deadBall('corner', 1 - defT.idx, s * L2, sgn(b.z) * W2, 'CORNER');
    else deadBall('goalkick', defT.idx, s * (L2 - P.GAd), sgn(b.z) * P.GAw / 4, 'GOAL KICK');
    return;
  }
  if (Math.abs(b.z) > W2 + BR) {
    const t = b.last ? 1 - b.last.team : 0;
    deadBall('throw', t, clamp(b.x, -L2 + 1, L2 - 1), sgn(b.z) * W2, 'THROW-IN');
  }
}
function deadBall(type, team, x, z, label, extra) {
  if (G.phase !== 'play') return;
  if (G.so) { soRecord(0); return; }
  if (G.training) { G.phase = 'tReset'; G.training.wait = 1.0; if (window.UI) UI.flash(G.ball.shot ? 'MISSED' : 'OUT'); return; }
  // an advantage that came to nothing: back for the original free kick
  if (G.adv) { const a = G.adv; G.adv = null; if (G.t - a.t < 3 && team !== a.team && type !== 'penalty') { type = 'free'; team = a.team; x = a.x; z = a.z; label = 'FREE KICK'; extra = { by: a.by }; } }
  G.phase = 'dead'; G.deadT = 0; G.pending = { type, team, x, z, ...extra }; G.stoppages = (G.stoppages || 0) + (type === 'throw' ? 0.4 : type === 'penalty' ? 2 : 1);
  G.deadWait = { throw: 0.8, goalkick: 1.0, corner: 1.4, free: 1.3, penalty: 1.6 }[type] || 1.1; // how long the ref takes to sort it out
  if (G.ball.owner) { const o = G.ball.owner; G.ball.owner = null; G.ball.vx = o.vx; G.ball.vz = o.vz; }
  for (const p of G.players) { p.q = null; p.charge = 0; }
  const k = G.pending, KT = G.teams[team];
  k.taker = chooseTaker(KT, k);
  k.plan = type === 'corner' || type === 'free' && wideFree(KT, x, z) ? planSetPlay(KT, type, x, z, k.taker) : type === 'throw' || type === 'goalkick' ? planShort(KT, type, x, z, k.taker) : null;
  Sound.whistle(type === 'penalty' || type === 'free' ? 1 : 0);
  if (window.UI) UI.flash(label, G.teams[team]);
  if (type === 'corner') { G.stats[team].corners++; say('corner'); }
}
function goal(teamIdx) {
  if (G.so) { Sound.goal(teamIdx === G.human || G.human < 0); soRecord(1); return; }
  if (G.training) { G.training.goals++; G.phase = 'tReset'; G.training.wait = 1.6; Sound.goal(true); if (window.UI) UI.flash('GOAL!'); return; }
  const T = G.teams[teamIdx], b = G.ball, sc = b.last && b.last.team === teamIdx ? b.last : null;
  T.score++; G.phase = 'goal'; G.deadT = 0; G.adv = null; G.stoppages = (G.stoppages || 0) + 2;
  const minute = Math.min(45, Math.floor(G.clock / G.halfLen * 45) + 1) + (G.half - 1) * 45;
  const og = !sc; const scorer = sc || b.last;
  let assist = null;
  if (sc) { sc.ps.g++; if (sc.lastPassFrom && sc.lastPassFrom.team === sc.team && G.t - sc.lastPassT < 10) { assist = sc.lastPassFrom; assist.ps.a++; } }
  G.goals.push({ team: teamIdx, name: scorer ? scorer.name : '?', min: minute, og, assist: assist && assist.name });
  { const sh = b.shot, nm = scorer ? scorer.name : '', key = og ? 'og' : sh && sh.pen ? 'goalPen' : sh && sh.kind === 'header' ? 'goalHead' : sh && sh.dist > 22 ? 'goalLong' : 'goal';
    say(key, { name: nm, team: T.def.name }, 2);
    const O = G.teams[1 - teamIdx]; if (window.Comm) Comm.later(2.9, T.score === O.score ? 'equal' : T.score === O.score + 1 ? 'lead' : null, { team: T.def.name }); }
  G.scorer = sc || T.players.filter(p => !p.isGK).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0];
  G.concede = 1 - teamIdx; G.celebStyle = Math.floor(Math.random() * 3);
  for (const p of G.players) { p.q = null; p.charge = 0; }
  Sound.goal(teamIdx === G.human || G.human < 0);
  if (window.UI) UI.goal(T, scorer, minute, og);
  if (!G.demo) World.fireworks(teamIdx === G.human ? 8 : 4);
}
function setupKickoff(team) {
  const P = G.P;
  G.phase = 'kickoff'; G.adv = null; G.set = { type: 'kickoff', team, t: 0 };
  const b = G.ball; Object.assign(b, { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, wy: 0, owner: null, holder: null, pass: null, shot: null, inNet: 0, last: null });
  b.px = 0; b.py = BR; b.pz = 0;
  for (const T of G.teams) for (const p of T.players) {
    const nx = p.isGK ? 0.015 : p.fx * 0.6;
    let x = T.dir * (nx * P.L - P.L / 2), z = p.fz * T.dir * (P.W / 2) * 0.7;
    if (T.idx !== team) { const d = Math.hypot(x, z); if (d < P.circle + 1) { const f = (P.circle + 1) / (d || 1); x *= f; z *= f; } }
    x = T.dir > 0 ? Math.min(x, -0.6) : Math.max(x, 0.6);
    place(p, x, z, T.dir > 0 ? 0 : Math.PI); p.frozen = true; p.stamina = Math.min(1, p.stamina + 0.3);
  }
  const K = G.teams[team], fw = K.players.filter(p => !p.isGK).sort((a, c) => c.fx - a.fx || Math.abs(a.fz) - Math.abs(c.fz));
  const taker = fw[0], mate = fw[1];
  place(taker, -K.dir * 0.3, 0.25, K.dir > 0 ? 0 : Math.PI);
  place(mate, -K.dir * 2.6, -2.2, Math.atan2(2.2, K.dir * 2.3));
  G.set.taker = taker; G.set.mate = mate; G.set.wait = rand(0.9, 1.4);
  if (G.clock < 0.5 && !G.so) say(G.half === 2 ? 'kickoff2' : 'kickoff', { team: K.def.name }, 2);
  taker.face = Math.atan2(mate.z - taker.z, mate.x - taker.x);
  for (const T of G.teams) T.ctrl = T.human ? taker.T === T ? taker : T.players.filter(p => !p.isGK).sort((a, c) => Math.hypot(a.x, a.z) - Math.hypot(c.x, c.z))[0] : null;
  G.teams.forEach(T => T.players.forEach(p => p.human = T.ctrl === p));
}
function setupSet() {
  const k = G.pending, P = G.P, T = G.teams[k.team], b = G.ball;
  G.phase = 'set'; G.set = { type: k.type, team: k.team, x: k.x, z: k.z, t: 0, wait: rand(1.0, 1.5), plan: k.plan || null };
  b.owner = null; b.holder = null; b.vx = b.vy = b.vz = 0; b.wy = 0; b.pass = null; b.shot = null; b.inNet = 0;
  const taker = k.taker && !k.taker.off ? k.taker : chooseTaker(T, k), sp = restartSpot(k), x = sp.x, z = sp.z;
  if (k.type === 'corner') G.set.wait = rand(1.3, 1.8);
  if (k.type === 'penalty') G.set.wait = rand(1.5, 2.0);
  b.x = b.px = x; b.z = b.pz = z; b.y = b.py = BR;
  // aim at the attacking goal / into the pitch
  const tgx = T.dir * P.L / 2, face = k.type === 'throw' ? Math.atan2(-sgn(z), T.dir * 0.6) : k.type === 'corner' ? Math.atan2(-z, -x * 0.3) : Math.atan2(-z * 0.5, tgx - x);
  const off = k.type === 'throw' ? 0 : 0.45;
  G.set.face = face;
  place(taker, x - Math.cos(face) * off, z - Math.sin(face) * off, face);
  if (k.type === 'throw') { place(taker, x, sgn(z) * (P.W / 2 - 0.12), face); b.holder = taker; setAnim(taker, 'throw', { hold: true }); }
  taker.frozen = true; G.set.taker = taker;
  // corner / wide free kick routine: stragglers (off camera, still far away) catch up to near their starting spots
  if (k.plan && k.plan.target) for (const id in k.plan.runs) {
    const r = k.plan.runs[id], q = G.players[id], d = Math.hypot(q.x - r.sx, q.z - r.sz);
    if (!q.off && q !== taker && d > 10) { const f = 4 / d; place(q, r.sx + (q.x - r.sx) * f, r.sz + (q.z - r.sz) * f, Math.atan2(r.sz - q.z, r.sx - q.x)); }
  }
  // AI takers step back for a short, angled run-up and strike it on the move
  if (!T.human && k.type !== 'throw') {
    const back = k.type === 'penalty' ? 2.8 : k.type === 'goalkick' ? 2.6 : 2.2, a = face + (k.type === 'penalty' ? 0.45 : 0.6) * (taker.slot % 3 ? 1 : -1);
    place(taker, x - Math.cos(a) * back, z - Math.sin(a) * back, a); taker.frozen = false; G.set.runup = true;
  }
  // direct free kick in range: the defending side lines up a wall that guards the near post
  if (k.type === 'free') {
    const D = G.teams[1 - k.team], gx = T.dir * P.L / 2, dg = Math.hypot(gx - x, z);
    if (dg < P.L * 0.33 && Math.abs(z) < P.PAw / 2 + 10 && dg > P.circle + 2) {
      const pool = D.players.filter(q => !q.isGK && !q.off);
      let n = (dg < P.L * 0.24 ? 5 : dg < P.L * 0.29 ? 4 : 3) - (Math.abs(z) > P.PAw / 2 ? 2 : 0);
      n = G.training ? pool.length : clamp(n, 2, P.n === 11 ? 5 : P.n === 7 ? 3 : 2);
      // the end man stands on the line to the near post, the rest stack inwards; the keeper takes the far side
      const side = Math.abs(z) > 1.5 ? sgn(z) : (Math.random() < 0.5 ? -1 : 1), ap = side * (P.GW / 2 + 0.2);
      const dd = Math.hypot(gx - x, ap - z), ux = (gx - x) / dd, uz = (ap - z) / dd, R = P.circle, cx = x + ux * R, cz = z + uz * R, inw = -side * sgn(ux);
      const wall = pool.sort((a, c) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(c.x - cx, c.z - cz)).slice(0, n);
      wall.forEach((q, i) => { const o = i * 0.62 * inw; place(q, cx - uz * o, cz + ux * o, Math.atan2(z - cz, x - cx)); q.frozen = true; });
      G.set.wall = wall; G.set.wallSide = side; G.set.wait = rand(1.7, 2.3);
    }
  }
  if (k.type === 'penalty') {
    const D = G.teams[1 - k.team], gx = T.dir * P.L / 2;
    place(D.gkP, gx - T.dir * 0.1, 0, T.dir > 0 ? Math.PI : 0); D.gkP.frozen = true;
    let i = 0;
    for (const p of G.players) {
      if (p === taker || p === D.gkP) continue;
      if (G.so) { place(p, -1 - (p.team ? 1.4 : 0), (i++ - 10) * 1.1, 0); p.frozen = true; continue; } // shootout: the rest wait on the halfway line
      const row = gx - T.dir * (P.PAd + 1.5 + (i % 2) * 1.5), zz = ((i >> 1) - 4.5) * 2.4; i++;
      place(p, row, clamp(zz, -P.W / 2 + 2, P.W / 2 - 2), T.dir > 0 ? 0 : Math.PI);
    }
  }
  for (const H of G.teams) if (H.human) {
    if (H.idx === k.team) H.ctrl = taker;
    else H.ctrl = k.type === 'penalty' ? H.gkP : H.players.filter(p => !p.isGK).sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z))[0];
    H.players.forEach(p => p.human = H.ctrl === p);
  }
}
function restartSpot(k) { // where the ball is placed for a restart
  const P = G.P, T = G.teams[k.team];
  if (k.type === 'corner') return { x: sgn(k.x) * (P.L / 2 - 0.4), z: sgn(k.z) * (P.W / 2 - 0.4) };
  if (k.type === 'penalty') return { x: T.dir * (P.L / 2 - P.spot), z: 0 };
  if (k.type === 'free') return { x: clamp(k.x, -P.L / 2 + 1, P.L / 2 - 1), z: clamp(k.z, -P.W / 2 + 1, P.W / 2 - 1) };
  return { x: k.x, z: k.z };
}
function chooseTaker(T, k) { // the right man for the job, not just whoever is nearest
  const P = G.P, s = restartSpot(k), ok = T.players.filter(p => !p.isGK && !p.off), d = p => Math.hypot(p.x - s.x, p.z - s.z);
  const best = f => ok.slice().sort((a, c) => f(c) - f(a))[0] || T.players[1];
  if (k.type === 'goalkick') return T.gkP;
  if (k.type === 'penalty') return best(p => p.at.shot);
  if (k.type === 'corner') return best(p => p.at.pass - d(p) * 0.7 - (p.role === 'DEF' && Math.abs(p.fz) < 0.5 ? 40 : 0));
  if (k.type === 'free' && Math.hypot(T.dir * P.L / 2 - s.x, s.z) < P.L * 0.33) return best(p => (p.at.shot + p.at.pass) / 2 - d(p) * 0.6 - (p.role === 'DEF' ? 8 : 0));
  return best(p => -d(p) - (p.state === 'ok' ? 0 : 20));
}
function wideFree(T, x, z) { // a free kick to whip into the box rather than shoot
  const P = G.P, gx = T.dir * P.L / 2, dg = Math.hypot(gx - x, z);
  return (gx - x) * T.dir > 0 && dg > P.L * 0.16 && dg < P.L * 0.42 && (Math.abs(z) > P.PAw / 2 - 2 || dg > P.L * 0.28);
}
function planSetPlay(T, type, x, z, taker) { // corner / wide free kick: pick a routine, starting spots and timed runs
  const P = G.P, gx = T.dir * P.L / 2, zs = sgn(z) || 1, sc = clamp(P.PAw / 40.3, 0.55, 1), fk = type === 'free';
  const at = (d, lz) => ({ x: gx - T.dir * d * sc, z: lz * sc });
  const r = Math.random(), routine = !fk ? (r < 0.36 ? 'near' : r < 0.7 ? 'far' : r < 0.86 ? 'spot' : 'short') : (r < 0.5 ? 'far' : r < 0.8 ? 'spot' : 'near');
  const pool = T.players.filter(q => q !== taker && !q.isGK && !q.off);
  const back = pool.filter(q => q.role === 'DEF').sort((a, c) => Math.abs(c.fz) - Math.abs(a.fz)).slice(0, P.n === 11 ? 2 : 1); // full-backs stay home
  const air = q => q.at.def * 0.5 + q.at.shot * 0.5 + (q.role === 'DEF' ? 5 : q.role === 'FWD' ? 3 : 0);
  const up = pool.filter(q => !back.includes(q)).sort((a, c) => air(c) - air(a)), runs = {};
  const zone = { near: at(4.6, zs * 2.2), far: at(6, -zs * 3.4), spot: at(10.5, -zs * 0.6) }, main = zone[routine === 'short' ? 'far' : routine];
  const add = (q, s, t, lead) => { if (q) runs[q.id] = { sx: s.x, sz: s.z, tx: t.x, tz: t.z, lead }; };
  let short = null;
  if (routine === 'short') { short = up.pop(); add(short, { x: gx - T.dir * 15 * sc, z: zs * (P.W / 2 - 11 * sc) }, { x: gx - T.dir * 5 * sc, z: zs * (P.W / 2 - 6 * sc) }, 1.4); }
  // the best headers attack the main zone and the posts, one blocks the keeper, two wait on the edge for knock-downs
  const tg = [main, routine === 'near' ? zone.far : zone.near, routine === 'spot' ? zone.far : zone.spot, at(1.6, zs * 0.9), at(17, -zs * 2), at(19, zs * 6), at(12, -zs * 9)];
  const st0 = fk ? [at(15, -zs * 1), at(15.5, zs * 2.5), at(16, -zs * 4), at(14.5, zs * 5), at(19, 0), at(21, zs * 6), at(16, -zs * 8)]
    : [at(12.5, -zs * 1.2), at(11, zs * 3), at(13.5, zs * 0.4), at(8, zs * 1.5), at(16.5, -zs * 1), at(20, zs * 4.5), at(14, -zs * 6)];
  up.forEach((q, i) => { if (i < tg.length) add(q, st0[i], tg[i], (i < 3 ? 0.85 : 0.45) + (fk ? 0.35 : 0)); });
  return { runs, routine, target: up[0] || null, aim: main, short };
}
function planShort(T, type, x, z, taker) { // throw-ins and goal kicks: team-mates come short to offer an option
  const P = G.P, runs = {}, pool = T.players.filter(q => q !== taker && !q.isGK && !q.off);
  const add = (q, t) => { if (q) runs[q.id] = { sx: t.x, sz: t.z, tx: t.x, tz: t.z, lead: 99 }; };
  if (type === 'throw') {
    const zs = sgn(z), near = pool.sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z)), cx = v => clamp(v, -P.L / 2 + 3, P.L / 2 - 3);
    add(near[0], { x: cx(x - T.dir * rand(1, 4)), z: zs * (P.W / 2 - rand(5, 8)) });  // short, inside
    add(near[1], { x: cx(x + T.dir * rand(9, 14)), z: zs * (P.W / 2 - rand(2, 4)) }); // down the line
  } else {
    const og = -T.dir * P.L / 2, dfs = pool.filter(q => q.role === 'DEF').sort((a, c) => Math.abs(a.fz) - Math.abs(c.fz));
    // centre-backs split to the corners of the box, full-backs push on
    dfs.slice(0, 2).sort((a, c) => a.z - c.z).forEach((q, i) => add(q, { x: og + T.dir * (P.PAd - 1), z: (i ? 1 : -1) * (P.PAw / 2 + 1.5) }));
    dfs.slice(2, 4).sort((a, c) => a.z - c.z).forEach((q, i) => add(q, { x: og + T.dir * (P.PAd + 14), z: (i ? 1 : -1) * (P.W / 2 - 3) }));
  }
  return { runs, routine: 'short' };
}

// ---------------- human control ----------------
function setCtrl(T, p) { if (!p || T.ctrl === p) return; if (T.ctrl) { T.ctrl.human = false; T.ctrl.charge = 0; } T.ctrl = p; p.human = true; T.switchT = G.t; }
function switchBest(T, exclude) {
  let best = null, bt = 1e9;
  for (const p of T.players) {
    if (p === exclude || p.off || p.isGK && !inOwnBox(p)) continue;
    const it = intercept(p, topSpeed(p, 'sprint'), 0.1).t + (p.isGK ? 1.5 : 0);
    if (it < bt) { bt = it; best = p; }
  }
  return best;
}
function humanStep(T, dt) {
  const I = Input.S, b = G.ball;
  // whoever has the ball on our team is ours
  if (b.owner && b.owner.T === T) setCtrl(T, b.owner);
  else if (b.holder && b.holder.T === T) setCtrl(T, b.holder);
  else if ((G.phase === 'set' || G.phase === 'kickoff') && G.set.team === T.idx && G.set.taker) setCtrl(T, G.set.taker);
  else if (G.phase === 'play') {
    if (I.pressed.switch) setCtrl(T, switchBest(T, T.ctrl));
    else if (G.t - T.switchT > 0.6) { // auto-switch when someone else is clearly better placed
      const c = T.ctrl, steering = I.mag > 0.2;
      const best = switchBest(T, null);
      if (best && best !== c && !(b.pass && b.pass.to && b.pass.to.T === T && b.pass.to === c)) {
        const tc = intercept(c, topSpeed(c, 'sprint'), 0.1).t, tb = intercept(best, topSpeed(best, 'sprint'), 0.1).t;
        const loose = !b.owner && !b.holder, cd = Math.hypot(c.x - b.x, c.z - b.z);
        const close = cd < 4 && b.y < 1.5 && Math.hypot(b.vx - c.vx, b.vz - c.vz) < 7; // he's about to get there: never steal it
        if (!close && tc - tb > (steering ? 1.3 : 0.6) && (loose || cd > 9)) setCtrl(T, best);
      }
    }
  }
  const p = T.ctrl; if (!p) return;
  for (const q of T.players) q.human = q === p;
  const aimA = I.mag > 0.15 ? Math.atan2(I.mz, I.mx) : p.face;
  // after any pass we take over the player it's going to. The direction held while passing was meant for the
  // passer, so it is locked out on the receiver until the stick is released or turned (otherwise he ran away from the ball)
  const lockStick = () => { T.lock = I.mag > 0.15 ? { a: Math.atan2(I.mz, I.mx), t: G.t } : null; };
  const doPass = (pp, a, k) => {
    const r = (k === 'through' && G.phase === 'play' && humanThrough(T, pp, a)) || window.doPass(pp, a, k);
    if (r && r.T === T) { setCtrl(T, r); lockStick(); }
    else if (!r && !b.owner && G.phase === 'play') { // played into space: hand control to whoever will get there first
      G.pathTick = -1; const n = switchBest(T, pp);
      if (n && intercept(n, topSpeed(n, 'sprint'), 0.1).t + 0.3 < intercept(pp, topSpeed(pp, 'sprint'), 0.3).t) { setCtrl(T, n); lockStick(); }
    }
    return r;
  };
  const kickToPoint = (pp, x, z, k, o) => { window.kickToPoint(pp, x, z, k, o); if (o && o.receiver && o.receiver.T === T) { setCtrl(T, o.receiver); lockStick(); } };
  p.sprint = !!I.held.sprint;
  const setTaker = (G.phase === 'set' || G.phase === 'kickoff') && G.set && G.set.taker === p;
  // ----- set pieces -----
  if (setTaker) {
    p.want.s = 0; if (I.mag > 0.15 && G.set.type !== 'penalty') p.wantFace = aimA; else p.wantFace = null;
    G.set.human = true;
    if (G.set.type === 'penalty' || G.set.type === 'free') {
      if (I.held.shoot || I.held.finesse) { p.charge = Math.min(1, p.charge + dt * 1.1); p.chargeKind = I.held.finesse ? 'finesse' : 'shoot'; }
      if ((I.released.shoot || I.released.finesse) && p.charge > 0) { shoot(p, shotPow(p.charge, 0.3), aimFromInput(T, I), { finesse: p.chargeKind === 'finesse' }); return; }
      if (G.set.type === 'penalty') return;
    }
    if (G.set.type === 'kickoff') { if (I.pressed.pass || I.pressed.lob || I.pressed.through) { doPass(p, I.mag > 0.15 ? aimA : p.face, 'ground'); } return; }
    if (G.set.type === 'throw') {
      if (I.pressed.pass || I.pressed.through) { const q = pickReceiver(p, aimA, 'ground'); if (q) kickToPoint(p, q.x, q.z, 'throw', { receiver: q }); else kickToPoint(p, p.x + Math.cos(aimA) * 10, p.z + Math.sin(aimA) * 10, 'throw'); b.holder = null; }
      else if (I.pressed.lob || I.pressed.shoot) { const q = pickReceiver(p, aimA, 'lob'); const t = q ? { x: q.x, z: q.z } : { x: p.x + Math.cos(aimA) * 20, z: p.z + Math.sin(aimA) * 20 }; b.holder = null; kickToPoint(p, t.x, t.z, 'throwlong', { receiver: q }); }
      return;
    }
    if (I.pressed.pass) doPass(p, aimA, 'ground');
    else if (I.pressed.through) doPass(p, aimA, 'through');
    else if (I.pressed.lob || (I.pressed.shoot && G.set.type === 'corner') || (I.pressed.shoot && G.set.type === 'goalkick')) { if (G.set.type === 'corner') { const q = pickReceiver(p, aimA, 'cross') || boxTarget(T); const t = q.T ? leadPoint(p, q, 'cross') : q; kickToPoint(p, t.x, t.z, 'cross', { receiver: q.T ? q : null }); } else doPass(p, aimA, 'lob'); }
    return;
  }
  // our keeper facing a penalty: hold W/S to pick a side, dive as it's struck
  if (p.isGK && b.shot && b.shot.pen && !b.shot.guessed && b.shot.from.team !== T.idx) { b.shot.guessed = true; if (Math.abs(I.mz) > 0.3) { startDive(p, sgn(I.mz) * G.P.GW * 0.33, 0.8, 0.42); return; } }
  if (p.frozen) { p.want.s = 0; return; }
  // ----- keeper holding the ball -----
  if (b.holder === p) {
    p.want.s = 0; if (I.mag > 0.15) p.wantFace = aimA;
    if (I.pressed.pass || I.pressed.through) { const q = pickReceiver(p, aimA, 'ground'); b.holder = null; if (q) kickToPoint(p, q.x, q.z, 'ground', { receiver: q }); else kickToPoint(p, p.x + Math.cos(aimA) * 15, p.z + Math.sin(aimA) * 15, 'ground'); setAnim(p, 'gkthrow'); }
    else if (I.pressed.lob || I.pressed.shoot) { const q = pickReceiver(p, aimA, 'lob'); b.holder = null; const t = q ? leadPoint(p, q, 'lob') : { x: p.x + Math.cos(aimA) * 40, z: p.z + Math.sin(aimA) * 40 }; kickToPoint(p, t.x, t.z, 'long', { receiver: q }); }
    return;
  }
  // ----- movement -----
  let mx = I.mx, mz = I.mz, mag = I.mag;
  const oppBall = b.owner && b.owner.team !== p.team;
  if (oppBall && I.held.pass && p.state === 'ok') { // contain: close down, stay goal-side
    const c = b.owner, gx = -T.dir * G.P.L / 2, dx = gx - c.x, dz = -c.z, dl = Math.hypot(dx, dz) || 1;
    const tx = c.x + dx / dl * 1.5, tz = c.z + dz / dl * 1.5, ex = tx - p.x, ez = tz - p.z, el = Math.hypot(ex, ez);
    if (el > 0.2) { mx = ex / el; mz = ez / el; mag = clamp(el / 1.5, 0.3, 1); } else mag = 0;
    p.wantFace = Math.atan2(c.z - p.z, c.x - p.x); p.anim.jockey = el < 3;
    p.jockCap = Math.max(topSpeed(p, 'jog'), Math.min(topSpeed(p, 'run'), Math.hypot(c.vx, c.vz) + 0.5)); // shadow his pace: a jog-speed cap let every dribbler walk past
  } else { p.wantFace = null; p.anim.jockey = false; }
  // auto-move to receive a pass when not steering
  const incoming = b.pass && !b.owner && !b.holder && G.t - b.pass.t < 4 && (b.pass.to === p || !b.pass.to && b.pass.from.T === T && b.pass.from !== p);
  if (T.lock) { if (!incoming || I.mag < 0.15 || Math.abs(angDiff(T.lock.a, Math.atan2(I.mz, I.mx))) > 0.6) T.lock = null; else mag = 0; }
  if (incoming && mag < 0.15) {
    let tx, tz, need = 0;
    const m = b.pass.meet || (b.pass.kind === 'through' && b.pass.tx != null ? { x: b.pass.tx, z: b.pass.tz } : null);
    if (m) { // run ONTO a through ball: meet it near the spot it was played to, in stride
      const path = predict(), vs = topSpeed(p, 'sprint'); let best = null, bd = 1e9;
      for (const q of path) { if (q.y > 1.8) continue; const d = Math.hypot(q.x - p.x, q.z - p.z), off = Math.hypot(q.x - m.x, q.z - m.z); if (0.1 + d / vs <= q.t + 0.04 && off < bd) { bd = off; best = q; } }
      if (best) { tx = best.x; tz = best.z; need = Math.hypot(tx - p.x, tz - p.z) / Math.max(0.15, best.t - 0.05); }
    }
    if (tx == null) { const it = intercept(p, topSpeed(p, 'run'), 0.05); tx = it.x; tz = it.z; }
    const ex = tx - p.x, ez = tz - p.z, el = Math.hypot(ex, ez);
    if (need) { p.sprint = need > topSpeed(p, 'run') * 0.97; if (el > 0.15) { mx = ex / el; mz = ez / el; mag = clamp(need / topSpeed(p, p.sprint ? 'sprint' : 'run'), 0.35, 1); } }
    else if (el > 0.3) { mx = ex / el; mz = ez / el; mag = clamp(el / 2, 0.3, 1); }
  }
  p.want.x = mag > 0.05 ? mx / (Math.hypot(mx, mz) || 1) : 0; p.want.z = mag > 0.05 ? mz / (Math.hypot(mx, mz) || 1) : 0;
  p.want.s = mag * topSpeed(p, p.sprint ? 'sprint' : 'run');
  if (p.anim.jockey) p.want.s = Math.min(p.want.s, p.jockCap || topSpeed(p, 'jog'));
  // ----- actions -----
  if (own(p)) {
    if (I.held.shoot || I.held.finesse) { p.charge = Math.min(1, p.charge + dt * 1.15); p.chargeKind = I.held.finesse ? 'finesse' : 'shoot'; }
    if ((I.released.shoot || I.released.finesse) && p.charge > 0) { shoot(p, shotPow(p.charge, 0.2), aimFromInput(T, I), { finesse: p.chargeKind === 'finesse' }); return; }
    if (I.pressed.skill) { doSkill(p, I.mag > 0.15 ? aimA : null); return; }
    if (I.pressed.pass) doPass(p, aimA, 'ground');
    else if (I.pressed.through) doPass(p, aimA, 'through');
    else if (I.pressed.lob) doPass(p, aimA, 'lob');
    return;
  }
  if (oppBall) {
    if (I.pressed.shoot) tackle(p);
    else if (I.pressed.through) slide(p);
    else if (I.pressed.lob) T.callPress = 2.5;
    return;
  }
  // ball loose / in flight / team-mate has it: queue a first-time action
  if (!b.owner && !b.holder) {
    if (I.held.shoot) p.charge = Math.min(1, p.charge + dt * 1.15);
    const k = I.pressed.shoot ? 'shoot' : I.pressed.pass ? 'pass' : I.pressed.through ? 'through' : I.pressed.lob ? 'lob' : null;
    if (k) {
      const it = intercept(p, topSpeed(p, 'sprint'), 0.05);
      if (it.t < 1.6 || Math.hypot(b.x - p.x, b.z - p.z) < 4) p.q = { kind: k, ang: aimA, aim: aimFromInput(T, I), t: G.t };
      else if (k === 'through') slide(p);
    }
    if (p.q && (G.t - p.q.t > 2.2)) p.q = null;
    if (I.released.shoot && !p.q) p.charge = 0;
  }
}
function aimFromInput(T, I) { // up/down on screen picks the side of the goal; a diagonal aims at the same corner as straight up/down
  const m = Math.abs(I.mz);
  if (m >= 0.3) return sgn(I.mz) * lerp(0.5, 0.95, clamp((m - 0.3) / 0.4, 0, 1));
  // no aim: the bigger gap beside the keeper (far post when he is square) — never a coin flip
  const b = G.ball, gx = T.dir * G.P.L / 2, k = G.teams[1 - T.idx] && G.teams[1 - T.idx].gkP, p = T.ctrl;
  let kz = 0; if (k && !k.off && (k.x - b.x) * T.dir > 0.5) kz = b.z + (k.z - b.z) * (gx - b.x) / (k.x - b.x);
  const side = Math.abs(kz) > 0.3 ? -sgn(kz) : Math.abs(b.z) > 1 ? -sgn(b.z) : (sgn(p ? Math.sin(p.face) : 0) || 1);
  return side * 0.8;
}
// shot power from the bar: the top end is a risky rocket (often over from range), not a guaranteed miss
function shotPow(c, min) { return c <= 0.8 ? Math.max(min, c) : 0.8 + (c - 0.8) * 0.65; }
// human through ball: pick the runner, then play it firmly into the space ahead of him so he meets it in full stride
function humanThrough(T, p, ang) {
  const q = pickReceiver(p, ang, 'through'); if (!q) return null;
  const b = G.ball, P = G.P, I = Input.S, dir = T.dir;
  let ux = dir, uz = 0; // his run: towards goal, bent by the stick (never backwards)
  if (I.mag > 0.15) { const sx = I.mx / I.mag, sz = I.mz / I.mag; if (sx * dir > -0.2) { ux = dir * Math.max(0.5, sx * dir); uz = clamp(sz, -0.8, 0.8); } }
  const rs = Math.hypot(q.vx, q.vz); if (rs > 3 && q.vx * dir > 0) { ux = ux * 0.6 + q.vx / rs * 0.4; uz = uz * 0.6 + q.vz / rs * 0.4; }
  const n = Math.hypot(ux, uz); ux /= n; uz /= n;
  const roll = (v, d) => { let s = 0, t = 0; while (s < d) { v -= (AIR * v * v + ROLL_C * v + ROLL_F) / 60; if (v <= 0.2 || t > 4) return { t: 99, v: 0 }; s += v / 60; t += 1 / 60; } return { t, v }; };
  const vs = topSpeed(q, 'sprint'); let best = null;
  for (let L = 4; L <= 14; L += 0.5) { // lead: the spot where the ball, struck firmly, gets there exactly when he does
    const mx = clamp(q.x + ux * L, -P.L / 2 + 1.5, P.L / 2 - 1.5), mz = clamp(q.z + uz * L, -P.W / 2 + 1.5, P.W / 2 - 1.5);
    const d = Math.hypot(mx - b.x, mz - b.z); if (d < 5) continue;
    const tr = 0.45 + Math.hypot(mx - q.x, mz - q.z) / vs;
    let lo = 4, hi = 31; for (let k = 0; k < 14; k++) { const v = (lo + hi) / 2; if (roll(v, d).t > tr) lo = v; else hi = v; }
    const va = roll(hi, d).v, s = Math.abs(va - 7) + Math.abs(L - (8 + rs * 0.4)) * 0.3 + (hi > 30.5 ? 9 : 0) + laneRisk(p, mx, mz, d / tr) * 3; // into the space a defender can't reach
    if (!best || s < best.s) best = { s, x: mx, z: mz, d, v0: hi };
  }
  if (!best) return null;
  const e = Math.max(0, rollD(best.v0) - rollD(3) - best.d), ex = (best.x - b.x) / best.d, ez = (best.z - b.z) / best.d; // aimed past the spot so it leaves the boot at v0
  kickToPoint(p, best.x + ex * e, best.z + ez * e, 'through', { receiver: q });
  if (b.pass) b.pass.meet = { x: best.x, z: best.z };
  return q;
}
function boxTarget(T) { const P = G.P; return { x: T.dir * (P.L / 2 - rand(6, 11)), z: rand(-4, 4) }; }

// ---------------- player movement ----------------
function movePlayer(p, dt) {
  const P = G.P; if (p.off) return;
  p.anim.t += dt; p.st += dt; if (p.busy > 0) p.busy -= dt; if (p.cd > 0) p.cd -= dt;
  if (p.anim.kind !== 'move' && p.anim.kind !== 'celebrate' && p.anim.kind !== 'sad' && p.state === 'ok' && p.anim.t > (p.anim.dur || 0.45) && !(p.anim.kind === 'throw' && p.anim.hold)) setAnim(p, 'move');
  if (p.state === 'fall') { p.vx *= Math.exp(-5 * dt); p.vz *= Math.exp(-5 * dt); p.x += p.vx * dt; p.z += p.vz * dt; if (p.st > p.stDur) { p.state = 'ok'; setAnim(p, 'move'); } return; }
  if (p.state === 'slide') {
    const sp = Math.max(0, p.slideV - 8 * p.st); p.vx = Math.cos(p.face) * sp; p.vz = Math.sin(p.face) * sp; p.x += p.vx * dt; p.z += p.vz * dt;
    slideContact(p);
    if (p.st > 1.15) { p.state = 'ok'; p.slideDone = false; setAnim(p, 'move'); }
    return;
  }
  if (p.state === 'dive') { const d = p.dive; p.x += d.vx * dt; p.z += d.vz * dt; d.vx *= Math.exp(-2.5 * dt); d.vz *= Math.exp(-2.5 * dt); p.vx = d.vx; p.vz = d.vz; keeperDiveContact(p); if (p.st > d.dur) { p.state = 'ok'; setAnim(p, 'move'); } return; }
  if (p.skillCd > 0) p.skillCd -= dt; if (p.burst > 0) p.burst -= dt;
  const w = p.want, stag = p.stagger > 0 ? (p.stagger -= dt, 0.3) : 1, boost = p.burst > 0 ? 1.08 : 1;
  const tvx = w.x * w.s * stag * boost, tvz = w.z * w.s * stag * boost;
  const acc = (p.human ? 34 : 22) * (own(p) ? 0.82 : 1);
  let dvx = tvx - p.vx, dvz = tvz - p.vz; const dm = Math.hypot(dvx, dvz), mx = acc * dt;
  if (dm > mx) { dvx *= mx / dm; dvz *= mx / dm; }
  p.vx += dvx; p.vz += dvz;
  if (p.frozen || G.ball.holder === p && p.isGK) { p.vx *= 0.8; p.vz *= 0.8; if (p.frozen) p.vx = p.vz = 0; }
  p.x += p.vx * dt; p.z += p.vz * dt;
  const sp = Math.hypot(p.vx, p.vz);
  let tf = p.wantFace != null ? p.wantFace : sp > 0.8 ? Math.atan2(p.vz, p.vx) : p.face;
  if (p.human && own(p) && Input.S.mag > 0.15 && p.wantFace == null) tf = Math.atan2(Input.S.mz, Input.S.mx);
  const rate = (own(p) ? (p.sprint ? 7 : 10) : 12) * dt;
  p.face += clamp(angDiff(p.face, tf), -rate, rate);
  if (p.sprint && sp > 6.8) p.stamina = Math.max(0, p.stamina - dt * 0.045); else p.stamina = Math.min(1, p.stamina + dt * (sp < 3 ? 0.04 : 0.015));
  p.x = clamp(p.x, -P.L / 2 - 4, P.L / 2 + 4); p.z = clamp(p.z, -P.W / 2 - 4, P.W / 2 + 4);
  const stepLen = 0.62 + sp * 0.11; p.anim.ph += Math.PI * sp / stepLen * dt; p.anim.spd = sp; p.anim.sprint = p.sprint && sp > 6.5;
}
function separate() {
  const ps = G.players, n = ps.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = ps[i], c = ps[j]; if (a.state === 'slide' || c.state === 'slide' || a.state === 'dive' || c.state === 'dive') continue;
    const dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.72 && d > 0.0001) { const push = (0.72 - d) / 2, nx = dx / d, nz = dz / d; const wa = a.frozen ? 0 : c.frozen ? 2 : 1, wc = c.frozen ? 0 : a.frozen ? 2 : 1; a.x -= nx * push * wa; a.z -= nz * push * wa; c.x += nx * push * wc; c.z += nz * push * wc; }
  }
}

// ---------------- keeper dives ----------------
// A dive = push-off slide of the body (up to ~1 m) + the body rolling sideways (hands out over ~0.22 s, as the rig
// draws it). Its shape follows the ball: low dives skim the grass, high ones fly at the top corner with less reach.
const DIVE_ARM = 2.04; // feet -> fingertips
function diveShape(l, ty) { // l = lateral distance from the feet to the ball
  const yh = clamp(ty, 0.25, 2.55), tilt = lerp(1.62, 0.95, clamp((yh - 0.5) / 1.8, 0, 1)), a = tilt - 0.18;
  const full = { tilt, lift: clamp(yh - DIVE_ARM * Math.cos(a), 0.12, 1.1), arm: DIVE_ARM * Math.sin(a) };
  if (yh < 0.7 || l >= full.arm * 0.8) return full;
  // close to him at body height: a sideways lean / short spring with the gloves up at the ball, not a full-length dive
  const a2 = Math.asin(clamp((l + 0.25) / DIVE_ARM, 0.2, 0.98));
  return { tilt: a2 + 0.18, lift: clamp(yh - DIVE_ARM * Math.cos(a2) + 0.15, 0.05, 1.1), arm: DIVE_ARM * Math.sin(a2) };
}
function startDive(p, tz, ty, tArrive) {
  const dz = tz - p.z, side = sgn(dz) || 1, along = { x: -Math.sin(p.face), z: Math.cos(p.face) }; // keeper's right
  const gk = p.at.gk / 100 * p.T.d.gk, adz = Math.abs(dz), slideMax = 0.3 + gk * 0.6;
  const S = clamp(adz - diveShape(9, ty).arm * 0.8, 0, slideMax), sh = diveShape(adz - S, ty), tA = clamp(tArrive, 0.16, 0.9); // ball in the palms
  const sp = S > 0 ? Math.min(S * 2.5 / (1 - Math.exp(-2.5 * tA)), 4.5 + gk * 2.5) : 0.6;
  p.state = 'dive'; p.st = 0; p.busy = 1.3;
  p.dive = { vx: 0, vz: side * sp, dur: 1.25, side, oz: p.z, S: Math.max(S, 0.1), sh, y: ty, saved: false };
  const localSide = sgn(along.z * side) || side; // +1 = keeper's right
  setAnim(p, 'dive', { side: localSide, dur: 1.25, high: sh.lift, jump: sh.tilt }); // jump carries the roll angle
}
function keeperDiveContact(p) {
  const b = G.ball, d = p.dive;
  if ((p.z - d.oz) * d.side >= d.S) { d.vz = 0; p.z = d.oz + d.side * d.S; } // the push-off only carries so far
  // sweep: did the ball pass the keeper's plane since the last frame (a shot moves ~0.5 m per frame)? This runs before
  // the ball is integrated, so b.px == b.x here: keep our own copy of where it was
  const lx = d.lx == null ? b.x : d.lx, ly = d.lx == null ? b.y : d.ly, lz = d.lx == null ? b.z : d.lz; d.lx = b.x; d.ly = b.y; d.lz = b.z;
  if (b.owner || b.holder || d.saved || p.st > 0.95) return;
  if (b.kicker === p && G.t - b.kickT < 0.4) return;
  const x0 = lx - p.x, x1 = b.x - p.x; let f;
  if (Math.abs(x1) < 0.25) f = 1; else if (x0 * x1 < 0) f = x0 / (x0 - x1); else return;
  const bz = lerp(lz, b.z, f), by = lerp(ly, b.y, f), l = (bz - p.z) * d.side;
  // silhouette in the keeper's lateral/vertical plane: feet -> fingertips, rolling out as the rig does
  const e = clamp(p.st / 0.22, 0, 1), u = e * e * (3 - 2 * e), a = (d.sh.tilt - 0.18) * u;
  const lift = d.sh.lift * Math.sin(Math.PI * clamp(p.st / 0.6, 0, 1)), fy = lift + 0.15;
  const hx = DIVE_ARM * Math.sin(a), hy = lift + DIVE_ARM * Math.cos(a);
  const sx = hx, sy = hy - fy, t = clamp(((l) * sx + (by - fy) * sy) / (sx * sx + sy * sy), 0, 1);
  const dist = Math.hypot(l - sx * t, by - fy - sy * t), r = 0.3 + 0.1 * t;
  if (dist > r) return;
  d.saved = true; const v = Math.hypot(b.vx, b.vy, b.vz), gk = p.at.gk / 100 * p.T.d.gk;
  // fingertips / the edge of the glove: pace and placement can still beat a keeper who gets there
  const tip = clamp((t - 0.86) / 0.14, 0, 1), edge = dist / r;
  const pSave = clamp(0.985 - tip * (0.35 + Math.max(0, v - 18) * 0.02) - edge * edge * 0.12, 0.25, 0.99) * (0.88 + gk * 0.14);
  if (Math.random() > pSave) { b.vx *= 0.9; b.vz *= 0.9; b.vy *= 0.8; return; } // brushes the glove, still goes on
  if (b.shot && b.shot.from.team !== p.team) { G.stats[p.team].saves++; p.ps.sv++; say(v > 18 || t > 0.6 ? 'bigSave' : 'save', { name: p.name }, 1.5); }
  b.x = p.x + (b.x - p.x) * 0.2; b.z = bz; b.y = Math.max(BR, by); // meet it at the hands
  if (t < 0.86 && edge < 0.7 && Math.random() < clamp(1.35 - v / 20, 0, 0.9) * (0.6 + gk * 0.45)) hold(p); else parry(p, d.side);
}

// ---------------- main step ----------------
function simStep() {
  const dt = DT; G.t += dt; G.tick++;
  const b = G.ball;
  b.px = b.x; b.py = b.y; b.pz = b.z;
  for (const p of G.players) { p.px = p.x; p.pz = p.z; p.pface = p.face; }
  // phase timers
  if (G.phase === 'play') { G.clock += dt; if (b.owner) G.stats[b.owner.team].poss += dt; else if (b.last) G.stats[b.last.team].poss += dt * 0.5; }
  if (G.phase === 'dead') { G.deadT += dt; if (G.deadT > (G.deadWait || 1.1)) setupSet(); }
  if (G.phase === 'set' || G.phase === 'kickoff') {
    const s = G.set; s.t += dt;
    // the referee's whistle: kick-offs, penalties and free kicks with a wall go on his signal
    if (!s.whistled && (s.type === 'kickoff' ? s.t > 0.5 : (s.type === 'penalty' || s.wall) && s.t > (s.human ? 0.7 : s.wait - 0.2))) { s.whistled = true; Sound.whistle(0); }
  }
  if (G.phase === 'goal') { G.deadT += dt; if (G.deadT > 3.4) { if (window.Replay && !G.demo && Replay.start()) G.phase = 'replay'; else setupKickoff(G.concede); } }
  if (G.phase === 'whistle') { G.deadT += dt; if (G.deadT > 2.2) endHalf(); }
  if (G.so) soStep(dt);
  if (G.training) trainStep(dt);
  // stoppage time, then half / full time
  if (G.extra == null && G.clock >= G.halfLen) { G.extra = clamp(Math.round((G.half === 2 ? 1.6 : 0.4) + (G.stoppages || 0) / 4.5), 1, G.half === 2 ? 7 : 4); if (window.UI && !G.demo) UI.flash('+' + G.extra + ' MIN'); }
  const endAt = G.halfLen * (1 + (G.extra || 0) / 45);
  if (!G.ending && G.clock >= endAt && (G.phase === 'play' || G.phase === 'dead' || G.phase === 'set')) {
    // let an attack, corner or free kick near the box play out (briefly); a penalty is always taken, a shot in flight finishes
    const k = G.phase === 'set' ? G.set : G.phase === 'dead' ? G.pending : null, pen = k && k.type === 'penalty', live = b.shot && G.t - b.kickT < 2.5;
    const danger = Math.abs(b.x) > G.P.L / 2 - G.P.PAd - 6 && (!k || k.type !== 'goalkick' && k.type !== 'throw');
    if (!pen && !live && (!danger || G.clock > endAt + 8)) { G.ending = true; G.phase = 'whistle'; G.deadT = 0; Sound.whistle(G.half === 2 ? 3 : 2); if (b.owner) b.owner = null; if (window.UI) UI.flash(G.half === 1 ? 'HALF TIME' : 'FULL TIME'); say(G.half === 1 ? 'half' : 'full', { score: window.Comm ? Comm.score() : '' }, 2); }
  }
  if (G.half === 2 && !G.lastMinSaid && G.phase === 'play' && G.clock > G.halfLen * 44 / 45) { G.lastMinSaid = true; say('lastMin', {}, 1.5); }
  // brains
  for (const T of G.teams) { aiTeam(T, dt); if (T.human) humanStep(T, dt); if (T.callPress > 0) T.callPress -= dt; }
  for (const p of G.players) if (!p.human) aiPlayer(p, dt);
  for (const p of G.players) movePlayer(p, dt);
  separate();
  // set-piece spacing: opponents keep their distance
  if ((G.phase === 'set' || G.phase === 'kickoff') && G.set) {
    const R = G.set.type === 'throw' ? 2.5 : G.P.circle;
    for (const p of G.players) {
      if (p.team === G.set.team || p.frozen) continue;
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
      if (d < R) { const f = R / (d || 1); p.x = b.x + dx * f; p.z = b.z + dz * f; }
      if (G.set.type === 'kickoff') p.x = p.T.dir > 0 ? Math.min(p.x, -0.6) : Math.max(p.x, 0.6);
    }
  }
  // ball
  if (b.holder) {
    const h = b.holder, a = h.anim;
    h.ai.hold = (h.ai.hold || 0) + dt;
    if (G.phase === 'play') G.stats[h.team].poss += dt;
    if (h.isGK && h.human && h.ai.hold > 4) aiDistribute(h);
    if (a.kind === 'throw') { b.x = h.x + Math.cos(h.face) * 0.05; b.z = h.z + Math.sin(h.face) * 0.05; b.y = 2.15; }
    else { b.x = h.x + Math.cos(h.face) * 0.32; b.z = h.z + Math.sin(h.face) * 0.32; b.y = h.state === 'dive' ? 0.5 : 1.12; h.anim.hold = true; }
    b.vx = b.vy = b.vz = 0;
  } else if (b.owner) { if (b.owner.state !== 'ok' || b.owner.busy > 0.3) { const o = b.owner; b.owner = null; b.vx = o.vx; b.vz = o.vz; } else dribble(b.owner, dt); }
  else if (G.phase !== 'set' && G.phase !== 'kickoff') {
    if (ballIntegrate(b, dt) && Math.hypot(b.vx, b.vz) > 3) Sound.kick(0.06, 'bounce');
    goalFrame(b);
  }
  if (G.phase === 'play') looseBall(dt);
  for (const p of G.players) if (b.holder !== p) p.anim.hold = false;
  checkRules();
  if (window.Replay) Replay.record();
}
// ---------------- training ground ----------------
function startTraining(kind) {
  const H = G.teams[0], O = G.teams[1];
  G.training = { kind, shots: 0, goals: 0, wait: 0, counted: false };
  G.ending = true; G.clock = 0;
  for (const p of G.players) { if (p === O.gkP) continue; p.off = true; p.state = 'off'; p.rig.root.visible = false; p.x = p.px = -G.P.L / 2 + 4; p.z = p.pz = G.P.W / 2 + 8; }
  const s = H.players.filter(p => !p.isGK).sort((a, c) => c.at.shot - a.at.shot)[0];
  s.off = false; s.state = 'ok'; s.rig.root.visible = true; H.ctrl = null; setCtrl(H, s);
  trainReset();
}
function trainReset() {
  const T = G.training, H = G.teams[0], O = G.teams[1], P = G.P, s = H.ctrl, b = G.ball;
  H.dir = 1; O.dir = -1; T.counted = false; T.wait = 0;
  for (const q of O.players) if (!q.isGK && !q.off && T.wall && T.wall.includes(q)) { q.off = true; q.state = 'off'; q.rig.root.visible = false; q.x = q.px = -P.L / 2 + 4; }
  T.wall = null; G.set = null; b.owner = b.holder = null; b.vx = b.vy = b.vz = 0; b.shot = b.pass = null; b.inNet = 0;
  for (const p of G.players) p.frozen = false;
  place(O.gkP, P.L / 2 - 1, 0, Math.PI); O.gkP.state = 'ok';
  if (T.kind === 'pens') { G.pending = { type: 'penalty', team: 0, x: 0, z: 0, taker: s }; G.phase = 'dead'; setupSet(); return; }
  if (T.kind === 'free') {
    T.wall = O.players.filter(q => !q.isGK).slice(0, 4);
    for (const q of T.wall) { q.off = false; q.state = 'ok'; q.rig.root.visible = true; }
    const z = rand(-14, 14), x = P.L / 2 - rand(19, 29);
    G.pending = { type: 'free', team: 0, x, z }; G.phase = 'dead'; setupSet(); return;
  }
  const x = P.L / 2 - rand(15, 28), z = rand(-14, 14);
  place(s, x, z, Math.atan2(-z, P.L / 2 - x)); G.phase = 'play'; b.x = b.px = x + 0.5; b.z = b.pz = z; b.y = BR; take(s);
}
function trainStep(dt) {
  const T = G.training, b = G.ball, gk = G.teams[1].gkP;
  if (G.phase === 'tReset') { if ((T.wait -= dt) <= 0) trainReset(); return; }
  if (G.phase !== 'play') return;
  if (b.shot && !T.counted) { T.counted = true; T.shots++; }
  const over = (msg, wait) => { G.phase = 'tReset'; T.wait = wait; if (window.UI) UI.flash(msg); };
  if (T.counted && (b.holder === gk || b.last === gk && G.t - b.kickT > 0.25)) over('SAVED', 1.2);
  else if (T.counted && !b.owner && Math.hypot(b.vx, b.vz) < 0.5 && G.t - b.kickT > 1.5) over('MISSED', 0.8);
  else if (b.owner && b.owner.team === 1) over('LOST IT', 0.8);
}
// ---------------- penalty shootout ----------------
function startShootout() {
  G.so = { k: [[], []], turn: G.kickFirst, kickT: null, winner: -1 };
  G.ending = true; G.set = null; G.ball.owner = G.ball.holder = null;
  if (window.UI) UI.flash('PENALTIES');
  soNext();
}
function soNext() {
  const S = G.so, t = S.turn, T = G.teams[t], D = G.teams[1 - t];
  T.dir = 1; D.dir = -1; // everyone shoots at the right-hand goal
  const order = T.players.filter(p => !p.isGK && !p.off).sort((a, c) => c.at.shot - a.at.shot);
  G.pending = { type: 'penalty', team: t, x: 0, z: 0, taker: order[S.k[t].length % order.length] };
  S.kickT = null; S.touch = null; G.phase = 'dead';
  for (const p of G.players) { p.state = p.off ? 'off' : 'ok'; p.q = null; p.charge = 0; }
  setupSet(); G.set.wait = rand(1.3, 1.9);
}
function soRecord(scored) {
  const S = G.so; if (!S || G.phase === 'soResult' || G.phase === 'soEnd') return;
  S.k[S.turn].push(scored ? 1 : 0); G.phase = 'soResult'; G.deadT = 0;
  for (const p of G.players) p.frozen = true;
  if (!scored) Sound.ooh();
  if (window.UI) UI.flash(scored ? 'SCORED!' : 'MISSED!', G.teams[S.turn]);
  say(scored ? 'soScore' : 'soMiss', {}, 2);
}
function soWinner() {
  const S = G.so, a = S.k[0].reduce((x, y) => x + y, 0), b = S.k[1].reduce((x, y) => x + y, 0), na = S.k[0].length, nb = S.k[1].length;
  if (na <= 5 && nb <= 5) {
    if (a + (5 - na) < b) return 1; if (b + (5 - nb) < a) return 0;
    if (na === 5 && nb === 5 && a !== b) return a > b ? 0 : 1;
    return -1;
  }
  return na === nb && a !== b ? (a > b ? 0 : 1) : -1;
}
function soStep(dt) {
  const S = G.so, b = G.ball; if (!S) return;
  // the kick is over once the keeper touches it, it comes back out, or it stops
  if (G.phase === 'play' && S.kickT != null) {
    if (b.last === S.dk && S.touch == null) S.touch = G.t; // a keeper's touch is only a save if the ball stays out
    const kept = b.holder || S.touch != null && (b.vx < 0.8 || G.t - S.touch > 1);
    if (G.t - S.kickT > 3.5 || kept || b.vx < -0.5 || Math.hypot(b.vx, b.vz) < 0.4 && G.t - S.kickT > 1) soRecord(0);
  }
  if (G.phase === 'soResult') {
    G.deadT += dt;
    if (G.deadT > 1.7) { const w = soWinner(); if (w >= 0) { S.winner = w; G.phase = 'soEnd'; Sound.whistle(3); if (window.UI) UI.shootoutEnd(w); } else { S.turn = 1 - S.turn; soNext(); } }
  }
}
function endHalf() {
  if (G.half === 1) { G.phase = 'half'; if (window.UI) UI.halftime(); }
  else { G.phase = 'full'; if (window.UI) UI.fulltime(); }
}
function startSecondHalf() {
  G.half = 2; G.clock = 0; G.ending = false; G.extra = null; G.stoppages = 0;
  for (const T of G.teams) T.dir *= -1;
  for (const p of G.players) p.stamina = 1;
  setupKickoff(1 - G.kickFirst);
}

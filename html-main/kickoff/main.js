'use strict';
// ================= Kickoff — loop, camera, replays, rendering =================
// TV camera work. The main "broadcast" rig sits on the +z touchline side: it follows a smoothed focus point
// (ball + lookahead in the direction of play), dollies with the ball's depth (and zooms the lens to keep
// players a readable size), pans toward the goals near the ends, eases in near the box and frames every
// set piece. Penalties, goal celebrations, replays, the intro and half time each get their own shots.
const Cam = { style: 1, init: false, fx: 0, fz: 0, zoom: 1, ah: 0, mode: '', t: 0, penHold: 0, wiped: false, cel: null };
// h: height, d: distance back from the focus, fov: vertical lens (deg), ahead: lookahead (m), yaw: pan toward the goals (rad)
const CAMSET = [
  { h: 11.5, d: 25, fov: 34, ahead: 5, yaw: 0.2 },   // Close
  { h: 15, d: 34, fov: 31, ahead: 6.5, yaw: 0.2 },   // Broadcast
  { h: 24, d: 47, fov: 30, ahead: 8, yaw: 0.16 },    // Wide
];
const KINDS = ['move', 'kick', 'pass', 'volley', 'tackle', 'slide', 'fall', 'dive', 'header', 'throw', 'gkthrow', 'celebrate', 'sad'];
const D2R = Math.PI / 180, ease = u => u * u * (3 - 2 * u);

// critically damped follow (SmoothDamp): smooth starts and stops, never overshoots
function damp(o, k, target, T, dt) {
  const w = 2 / Math.max(1e-3, T), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), vk = '_v' + k, v = o[vk] || 0;
  const ch = o[k] - target, tmp = (v + w * ch) * dt;
  o[vk] = (v - w * tmp) * e; o[k] = target + (ch + tmp) * e;
  return o[k];
}
function setFov(cam, f) { if (Math.abs(cam.fov - f) > 1e-3) { cam.fov = f; cam.updateProjectionMatrix(); } }
// never less than ~46 deg across, so 4:3 and portrait screens still see the play
function lensFov(v) { const a = World.cam.aspect || 1.7, need = 2 * Math.atan(Math.tan(23 * D2R) / a) / D2R; return Math.min(72, Math.max(v, need)); }
function camSet() { return CAMSET[Cam.style] || CAMSET[1]; }
// zoom factor that shows `half` metres either side of the focus
function fitZoom(half) { const c = camSet(), a = Math.max(1, World.cam.aspect || 1.7); return half / (Math.hypot(c.h, c.d) * G.P.cam * Math.tan(c.fov * D2R / 2) * a); }

const _pose = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 30 };
function mainPose(fx, fz, zoom, out) {
  const P = G.P, c = camSet(), s = P.cam * zoom, far = clamp(-fz / (P.W / 2), 0, 1);
  const h = c.h * s * (1 + 0.3 * far);                                // far-side play: crane up to look down into it
  const camZ = fz * 0.5 + c.d * s;                                    // the rig dollies with the depth of play
  const yaw = clamp(fx / (P.L / 2), -1, 1) * c.yaw;                   // pan toward the goal near each end
  let hd = camZ - fz * 0.92;
  // TV zoom: a longer lens when the action is far away, wider when it is close
  const slant = Math.hypot(h, hd), ref = Math.hypot(c.h, c.d) * s;
  out.fov = lensFov(2 * Math.atan(Math.tan(c.fov * D2R / 2) * Math.pow(ref / slant, 0.45)) / D2R);
  // don't spend the top of the screen on the far stand: tilt down until it shows the boards and a band of crowd
  const tilt = Math.max(Math.atan2(h, hd), Math.atan2(h, camZ + P.W / 2 + 28 * P.cam) + out.fov * D2R / 2);
  hd = h / Math.tan(tilt);
  out.px = fx - Math.sin(yaw) * hd; out.py = h; out.pz = camZ; out.lx = fx; out.ly = 0; out.lz = camZ - hd;
  return out;
}
function applyPose(o) { const cam = World.cam; cam.position.set(o.px, o.py, o.pz); setFov(cam, o.fov); cam.lookAt(o.lx, o.ly, o.lz); }

// framing for each set piece: [focus x, focus z, zoom]
function setFocus(bx, bz) {
  const P = G.P, S = G.set, dir = S && G.teams[S.team] ? G.teams[S.team].dir : 1, sc = P.cam;
  switch (S && S.type) {
    case 'kickoff': return [dir * 2 * sc, 0, 1.06];
    // corner: the taker and the whole box (near-side corners need a wider, deeper frame)
    case 'corner': return bz > 0 ? [sgn(bx) * (P.L / 2 - 6 * sc), P.W * 0.3, 1.3] : [sgn(bx) * (P.L / 2 - 8 * sc), -P.W * 0.1, 1.15];
    case 'goalkick': return [bx + dir * 15 * sc, bz * 0.4, 1.1];
    case 'throw': return [bx + dir * 4 * sc, bz * 0.75, 1];
    case 'free': {
      const gx = dir * P.L / 2, dg = Math.hypot(gx - bx, bz);
      if (dg < P.L * 0.36) return [lerp(bx, gx, 0.4), bz * 0.55, clamp(fitZoom(Math.abs(gx - bx) * 0.66 + 4 * sc), 0.92, 1.4)];
      return [bx + dir * 9 * sc, bz * 0.7, 1.04];
    }
  }
  return [bx, bz * 0.85, 1];
}

function camBroadcast(dt, bx, bz) {
  const P = G.P, ph = G.phase, b = G.ball;
  if (ph === 'paused') return;                      // hold the shot while paused
  if (ph === 'intro') return introCam();
  if (ph === 'half' || ph === 'full') return standCam(dt);
  if (ph !== 'goal') Cam.wiped = false;
  // penalties (and shoot-outs): behind the taker, held through the kick and the save
  const penNow = (G.set && G.set.type === 'penalty' && ph === 'set') || (G.so && ph !== 'soEnd');
  if (penNow) Cam.penHold = 2.2; else Cam.penHold -= dt;
  if (ph === 'goal' && G.scorer) {
    if (G.deadT > 3.12 && !Cam.wiped) { Cam.wiped = true; Wipe.go(); }   // stinger hides the cut to the replay
    if (G.deadT > (Cam.mode === 'pen' ? 1.2 : 0.95) || Cam.mode === 'cel') { Cam.mode = 'cel'; celebCam(dt); return; }
  }
  if (penNow || (Cam.mode === 'pen' && Cam.penHold > 0 && ph !== 'dead' && ph !== 'set' && ph !== 'kickoff')) { Cam.mode = 'pen'; penCam(dt); return; }
  if (Cam.mode !== 'main') { Cam.mode = 'main'; Cam.init = false; Cam.cel = null; }
  // ---- main broadcast camera ----
  const c = camSet(), o = b.owner || b.holder;
  let fx, fz, zoom, Tx = 0.32, Tz = 0.6, ah = 0;
  if ((ph === 'set' || ph === 'kickoff') && G.set) { [fx, fz, zoom] = setFocus(bx, bz); Tx = Tz = 0.75; }
  else if (ph === 'goal') { fx = bx; fz = bz * 0.8; zoom = 0.86; Tx = 0.45; }
  else {
    // lookahead: room in front of the attack, more for keepers' long balls, led by fast loose balls
    if (o) ah = o.T.dir * c.ahead * P.cam * (o.isGK ? 1.5 : 1) + clamp(o.vx, -8, 8) * 0.4;
    else if (ph === 'play') { const sp = Math.hypot(b.vx, b.vz); ah = sp > 6 ? clamp(b.vx * 0.42, -13, 13) : b.last && b.last.T ? b.last.T.dir * c.ahead * 0.5 * P.cam : 0; }
    fx = bx + Cam.ah; fz = bz * 0.85; zoom = 1;
    if (ph === 'play') {
      if (Math.abs(bx) > P.L / 2 - P.PAd - 4 * P.cam && Math.abs(bz) < P.PAw / 2 + 5 * P.cam) zoom = 0.9;   // ease in around the box
      const sp = Math.hypot(b.vx, b.vz); if (!o && sp > 15) zoom = Math.max(zoom, 1 + Math.min(0.1, (sp - 15) * 0.012)); // long balls: give room
    }
    if (ph === 'dead') Tx = 0.5;
  }
  const lim = P.L / 2 - (ph === 'goal' ? 6 : 10) * P.cam;   // after a goal, swing in on the net
  fx = clamp(fx, -lim, lim); fz = clamp(fz, -(P.W / 2 - 4 * P.cam), P.W / 2 - 4 * P.cam);
  if (!Cam.init) { Cam.fx = fx; Cam.fz = fz; Cam.zoom = zoom; Cam.ah = ah; Cam._vfx = Cam._vfz = Cam._vzoom = Cam._vah = 0; Cam.init = true; }
  damp(Cam, 'ah', ah, 0.85, dt);
  damp(Cam, 'fx', fx, Tx, dt); damp(Cam, 'fz', fz, Tz, dt); damp(Cam, 'zoom', zoom, 1.0, dt);
  applyPose(mainPose(Cam.fx, Cam.fz, Cam.zoom, _pose));
  World.shadowFocus(Cam.fx, Cam.fz * 0.8);
}

// pre-match: sweep round the stadium and land exactly on the kick-off framing
function introCam() {
  const P = G.P, cam = World.cam, e = ease(clamp(G.introT / 4.2, 0, 1));
  const S = G.set && G.set.type === 'kickoff' ? setFocus(0, 0) : [0, 0, 1.06];
  mainPose(S[0], S[1], S[2], _pose);
  const a1 = Math.atan2(_pose.pz, _pose.px), r1 = Math.hypot(_pose.px, _pose.pz), a = lerp(a1 - 2.25, a1, e), r = lerp(P.L * 0.74, r1, e);
  cam.position.set(Math.cos(a) * r, lerp(P.L * 0.34, _pose.py, e), Math.sin(a) * r);
  setFov(cam, lerp(44, _pose.fov, e)); cam.lookAt(_pose.lx * e, 0, _pose.lz * e);
  World.shadowFocus(0, 0); Cam.init = false; Cam.mode = 'intro';
}
// half / full time: a slow drifting wide shot behind the menus
function standCam(dt) {
  const P = G.P, cam = World.cam; Cam.t += dt;
  const a = Math.PI / 2 + Math.sin(Cam.t * 0.06) * 0.55, r = P.L * 0.6;
  cam.position.set(Math.cos(a) * r, P.L * 0.2, Math.sin(a) * r); setFov(cam, lensFov(38)); cam.lookAt(0, 0, 0);
  World.shadowFocus(0, 0); Cam.init = false; Cam.mode = 'stand';
}
// penalty: low behind the taker, slow push-in during the run-up, then pans after the ball
function penCam(dt) {
  const P = G.P, cam = World.cam, b = G.ball, s = Cam.mode === 'pen' && Cam.penS ? Cam.penS : sgn(b.x || 1);
  if (Cam.mode !== 'pen' || !Cam.pen) { Cam.penS = s; Cam.pen = { lx: s * P.L / 2, ly: 1, lz: 0 }; }
  const sx = s * (P.L / 2 - P.spot), k = 0.55 + 0.45 * P.cam, setT = G.set && G.set.type === 'penalty' ? G.set.t : 9, e = ease(clamp(setT / 2.4, 0, 1));
  const back = lerp(9.5, 7, e) * k;
  cam.position.set(sx - s * back, lerp(3.1, 2.6, e) * k, 1.1 * k);
  setFov(cam, lensFov(lerp(38, 33, e)));
  const L = Cam.pen, live = !(G.set && G.set.type === 'penalty') && (b.shot || Math.abs(b.vx) + Math.abs(b.vz) > 1);
  damp(L, 'lx', live ? b.x : s * P.L / 2, 0.22, dt); damp(L, 'ly', live ? Math.max(0.8, b.y) : 1, 0.22, dt); damp(L, 'lz', live ? b.z * 0.8 : 0, 0.22, dt);
  cam.lookAt(L.lx, L.ly, L.lz);
  World.shadowFocus(s * (P.L / 2 - 6), 0); Cam.init = false;
}
// goal celebration: cut to a handheld touchline camera in front of the scorer
function celebCam(dt) {
  const sc = G.scorer, cam = World.cam, P = G.P, r = sc.rig.root.position;
  const sp = Math.hypot(sc.vx || 0, sc.vz || 0), ux = sp > 1.5 ? sc.vx / sp : Math.cos(sc.face), uz = sp > 1.5 ? sc.vz / sp : Math.sin(sc.face);
  let C = Cam.cel;
  if (!C) C = Cam.cel = { ux, uz, px: 0, pz: 0, lx: r.x, lz: r.z, off: 0, chk: 0, fresh: true };
  else { const k = 1 - Math.exp(-2 * dt); C.ux += (ux - C.ux) * k; C.uz += (uz - C.uz) * k; }
  const base = Math.atan2(C.uz, C.ux), D = 8.5, X = P.L / 2 + 3, Z = P.W / 2 + 2.3;
  // the director's pick: the bearing in front of him with the clearest line (team-mates pile in around him)
  if ((C.chk -= dt) <= 0) {
    C.chk = 0.3; let best = C.off, bs = 1e9;
    for (const off of [0, -0.55, 0.55, -1.05, 1.05]) {
      const a = base + off, x = r.x + Math.cos(a) * D, z = r.z + Math.sin(a) * D;
      let v = Math.abs(off) * 0.7 + (Math.abs(x) > X || Math.abs(z) > Z ? 1.5 : 0) - (off === C.off ? 0.6 : 0);
      for (const q of G.players) if (q !== sc && Math.hypot(q.x - r.x, q.z - r.z) > 0.45 && segDist(q.x, q.z, x, z, r.x, r.z) < 0.6) v += 1;
      if (v < bs) { bs = v; best = off; }
    }
    C.off = best;
  }
  // the operator keeps his distance (moves with the scorer) and only swings round smoothly
  if (C.fresh) { C.a = base + C.off; C.fresh = false; } else C.a += angDiff(C.a, base + C.off) * (1 - Math.exp(-2.4 * dt));
  const px = clamp(r.x + Math.cos(C.a) * D, -X, X), pz = clamp(r.z + Math.sin(C.a) * D, -Z, Z);
  damp(C, 'lx', r.x, 0.12, dt); damp(C, 'lz', r.z, 0.12, dt);
  const t = G.t;
  cam.position.set(px + Math.sin(t * 1.7) * 0.05, 2.1 + Math.sin(t * 2.3) * 0.035, pz + Math.cos(t * 1.3) * 0.05);
  setFov(cam, lensFov(26)); cam.lookAt(C.lx, 1.15 + sc.rig.body.position.y * 0.4, C.lz);
  World.shadowFocus(r.x, r.z); Cam.init = false;
}

// TV stinger: a skewed panel sweeps across; cuts happen while it covers the screen
const Wipe = {
  el: null, t: 9, dur: 0.5,
  go(t0 = 0) {
    if (!this.el) {
      const e = this.el = document.createElement('div');
      e.style.cssText = 'position:fixed;top:-12%;height:124%;left:0;width:220vw;pointer-events:none;z-index:40;display:none;will-change:transform;' +
        'background:linear-gradient(90deg,#ffe14d 0 1.2%,#0b1f4a 1.2% 47%,#c62828 47% 53%,#0b1f4a 53% 98.8%,#ffe14d 98.8%)';
      document.body.appendChild(e);
    }
    this.t = t0; this.el.style.display = 'block'; this.update(0);
  },
  update(dt) {
    if (!this.el || this.t > this.dur) return;
    this.t += dt; const u = clamp(this.t / this.dur, 0, 1);
    this.el.style.transform = `translateX(${(-240 + 350 * u).toFixed(1)}vw) skewX(-18deg)`;
    if (u >= 1) { this.el.style.display = 'none'; this.t = this.dur + 1; }
  },
  get covering() { return this.t >= 0.19 && this.t <= 0.33; },
};

// ---------------- replays ----------------
// 30 Hz ring buffer. A goal replay is cut like TV: the build-up from a tight high camera, then the finish
// twice from low angles (behind the goal / pitch-side tracking / the shooter's eye) in eased slow motion.
const Replay = {
  buf: [], cap: 360, playing: false, mark: -1,
  reset() { this.buf.length = 0; this.playing = false; this.mark = -1; },
  record() {
    if (G.tick % 2 || this.playing) return;
    if (G.phase === 'goal' && this.mark < 0) this.mark = this.buf.length;
    const b = G.ball, ps = G.players, n = ps.length, need = 8 + n * 16;
    let a = null;
    if (this.buf.length >= this.cap) { a = this.buf.shift(); if (this.mark > 0) this.mark--; }
    if (!a || a.length !== need) a = new Float32Array(need);
    a[0] = b.x; a[1] = b.y; a[2] = b.z; a[3] = b.shot ? 1 : 0; a[4] = b.shot && b.shot.from ? ps.indexOf(b.shot.from) : -1;
    for (let i = 0; i < n; i++) {
      const p = ps[i], o = 8 + i * 16, an = p.anim;
      let ki = KINDS.indexOf(an.kind); if (ki < 0 && an.kind) { KINDS.push(an.kind); ki = KINDS.length - 1; }
      a[o] = p.x; a[o + 1] = p.z; a[o + 2] = p.face; a[o + 3] = ki; a[o + 4] = an.t; a[o + 5] = an.ph; a[o + 6] = an.spd; a[o + 7] = an.side || 1;
      a[o + 8] = (an.jockey ? 1 : 0) | (an.hold ? 2 : 0) | (an.gkReady ? 4 : 0) | (an.sprint ? 8 : 0);
      a[o + 9] = an.dur || 0; a[o + 10] = an.pow == null ? -1 : an.pow; a[o + 11] = an.loft || 0; a[o + 12] = an.high || 0; a[o + 13] = an.jump || 0; a[o + 14] = an.style || 0;
    }
    this.buf.push(a);
  },
  start() {
    const B = this.buf, m = this.mark, last = B.length - 2;
    if (m < 30 || m > last) { this.mark = -1; return false; }
    // key moment = when the shot was struck (fallback: just before the ball crossed the line)
    let k = m; while (k > 1 && B[k - 1][3] > 0 && m - k < 75) k--;
    if (!(B[m][3] > 0) || m - k < 3) k = Math.max(1, m - 14);
    const sh = B[m][3] > 0 ? B[m][4] : -1, low = Math.random() < 0.5 ? 'goal' : 'side';
    this.key = k; this.side = sgn(B[m][0]); this.shooter = sh;
    this.shots = [
      { a: Math.max(0, k - 30 * 3.2), b: k - 3, view: 'tele', slow: false },
      { a: Math.max(0, k - 14), b: Math.min(last, m + 26), view: low, slow: true },
      { a: Math.max(0, k - 8), b: Math.min(last, m + 16), view: sh >= 0 ? 'eye' : (low === 'goal' ? 'side' : 'high'), slow: true },
    ].filter(s => s.b > s.a + 6);
    if (!this.shots.length) { this.mark = -1; return false; }
    this.si = 0; this.f = this.shots[0].a; this.hold = 0; this.cx = null; this.playing = true;
    if (window.UI) UI.replayTag(true); return true;
  },
  stop() {
    if (!Wipe.covering) Wipe.go(0.24);
    this.playing = false; this.mark = -1; this.buf.length = 0; if (window.UI) UI.replayTag(false); setupKickoff(G.concede);
  },
  next() { if (++this.si >= this.shots.length) { this.stop(); return; } this.f = this.shots[this.si].a; this.cx = null; },
  update(dt) {
    if (!this.playing) return;
    if (this.hold > 0) { this.hold -= dt; if (this.hold <= 0) this.next(); return; }   // frozen under the stinger
    const S = this.shots[this.si];
    let sp = 0.85;
    if (S.slow) sp = lerp(0.22, S.view === 'eye' ? 0.5 : 0.65, ease(clamp(Math.abs(this.f - this.key) / 16, 0, 1)));
    this.f += dt * 30 * sp;
    if (this.f >= S.b) { this.f = S.b; this.hold = 0.24; Wipe.go(); }
  },
  render(dt) {
    const B = this.buf, i = Math.max(0, Math.min(Math.floor(this.f), B.length - 2)), k = this.f - i, A = B[i], N = B[i + 1] || A;
    const an = {};
    G.players.forEach((p, j) => {
      const o = 8 + j * 16, f = A[o + 8];
      Object.assign(an, { kind: KINDS[A[o + 3]] || 'move', t: lerp(A[o + 4], N[o + 4], k), ph: A[o + 5] + angDiff(A[o + 5] % TAU, N[o + 5] % TAU) * k, spd: lerp(A[o + 6], N[o + 6], k), side: A[o + 7], jockey: !!(f & 1), hold: !!(f & 2), gkReady: !!(f & 4), sprint: !!(f & 8), dur: A[o + 9], pow: A[o + 10] < 0 ? null : A[o + 10], loft: A[o + 11], high: A[o + 12], jump: A[o + 13], style: A[o + 14], lookBall: 0 });
      if (A[o + 3] !== N[o + 3]) an.t = A[o + 4];
      drawPlayer(p, lerp(A[o], N[o], k), lerp(A[o + 1], N[o + 1], k), A[o + 2] + angDiff(A[o + 2], N[o + 2]) * k, an);
    });
    const bx = lerp(A[0], N[0], k), by = lerp(A[1], N[1], k), bz = lerp(A[2], N[2], k);
    drawBall(bx, by, bz);
    const P = G.P, s = this.side, cam = World.cam, S = this.shots[this.si], v = S.view, sc = P.cam;
    if (this.cx == null) { this.cx = bx; this.cy = by; this.cz = bz; this._vcx = this._vcy = this._vcz = 0; }
    const T = v === 'tele' ? 0.3 : 0.14, lead = v === 'tele' ? 0.3 * 30 : 0;   // the high follow leads the ball a little
    damp(this, 'cx', bx + (N[0] - A[0]) * lead, T, dt); damp(this, 'cy', by, T, dt); damp(this, 'cz', bz + (N[2] - A[2]) * lead, T, dt);
    const cx = this.cx, cz = this.cz, ly = clamp(this.cy * 0.7 + 0.45, 0.5, 3);
    if (v === 'tele') { cam.position.set(cx - s * 6 * sc, 10 * sc, cz + 19 * sc); setFov(cam, lensFov(32)); cam.lookAt(cx, 0.6, cz); }
    else if (v === 'goal') { cam.position.set(s * (P.L / 2 + 6.5 * sc), 3.2 * sc, clamp(cz * 0.35, -5, 5) + 1.5); setFov(cam, lensFov(34)); cam.lookAt(cx, ly, cz); }
    else if (v === 'side') { cam.position.set(cx - s * 2.5, 1.35, Math.min(cz + 14 * sc, P.W / 2 + 1.5)); setFov(cam, lensFov(25)); cam.lookAt(cx, ly, cz); }
    else if (v === 'high') { cam.position.set(s * (P.L / 2 - 13 * sc), 21 * sc, cz + 9 * sc); setFov(cam, lensFov(34)); cam.lookAt(cx, 0, cz); }
    else { // 'eye': planted behind the shooter where he struck it, then pans with the ball
      const K = B[this.key], o = 8 + this.shooter * 16, x0 = K[o], z0 = K[o + 1], gx = s * P.L / 2 - x0, gz = -z0, gd = Math.hypot(gx, gz) || 1;
      cam.position.set(x0 - gx / gd * 6.5 - gz / gd * 1.4, 2.9, z0 - gz / gd * 6.5 + gx / gd * 1.4); setFov(cam, lensFov(30));
      cam.lookAt(lerp(s * P.L / 2, cx, 0.65), lerp(1, ly, 0.65), lerp(0, cz, 0.65));
    }
    World.shadowFocus(cx, cz);
  },
};
window.Replay = Replay;

// ---------------- drawing ----------------
let marker = null, lastBall = { x: 0, z: 0 };
function drawPlayer(p, x, z, f, a) { const r = p.rig; r.root.position.set(x, 0, z); r.root.rotation.y = -f; Rig.pose(r, a, G.t); }
const _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _v = new THREE.Vector3();
function drawBall(x, y, z) {
  const m = G.ballMesh; m.position.set(x, y, z);
  if (G.ballBlob && G.ballBlob.visible) { G.ballBlob.position.set(x, 0.016, z); const s = clamp(1 - (y - BR) / 6, 0.4, 1); G.ballBlob.scale.set(s, s, s); }
  const dx = x - lastBall.x, dz = z - lastBall.z, d = Math.hypot(dx, dz);
  if (d > 1e-4 && d < 3) { _ax.set(dz / d, 0, -dx / d); _q.setFromAxisAngle(_ax, d / BR); m.quaternion.premultiply(_q); }
  lastBall.x = x; lastBall.z = z;
}
// controlled-player marker: an open ring at his feet with a pointer for his facing, and an outlined arrow overhead
function makeMarker() {
  const g = new THREE.Group(), gold = 0xffd21f;
  const flat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.9, depthWrite: false });
  const feet = new THREE.Group(); g.add(feet);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40, 1, 0.45, TAU - 0.9), flat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.035; feet.add(ring);
  const sh = new THREE.Shape(); sh.moveTo(0.58, 0.22); sh.lineTo(1.02, 0); sh.lineTo(0.58, -0.22); sh.lineTo(0.68, 0); sh.closePath();
  const ptr = new THREE.Mesh(new THREE.ShapeGeometry(sh), flat); ptr.rotation.x = -Math.PI / 2; ptr.position.y = 0.036; feet.add(ptr);
  const head = new THREE.Group(); g.add(head);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 20), new THREE.MeshBasicMaterial({ color: gold }));
  cone.rotation.x = Math.PI; head.add(cone);
  const edge = new THREE.Mesh(cone.geometry, new THREE.MeshBasicMaterial({ color: 0x0b1424, side: THREE.BackSide }));
  edge.rotation.x = Math.PI; edge.scale.setScalar(1.28); head.add(edge);
  World.scene.add(g); g.userData = { feet, head, ring, flat };
  // small white arrow over the player Q would switch to
  const n = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  n.rotation.x = Math.PI; World.scene.add(n); g.userData.next = n; n.visible = false;
  return g;
}
let nextSwT = 0;
function render(dt, alpha) {
  if (!G.ball) return;
  if (G.phase === 'replay' && Replay.playing) { Replay.render(dt); marker.visible = false; marker.userData.next.visible = false; }
  else {
    for (const p of G.players) {
      const x = lerp(p.px, p.x, alpha), z = lerp(p.pz, p.z, alpha), f = p.pface + angDiff(p.pface, p.face) * alpha;
      p.anim.lookBall = own(p) ? 0 : -angDiff(f, Math.atan2(G.ball.z - z, G.ball.x - x));
      drawPlayer(p, x, z, f, p.anim);
    }
    const b = G.ball, bx = lerp(b.px, b.x, alpha), bz = lerp(b.pz, b.z, alpha);
    drawBall(bx, lerp(b.py, b.y, alpha), bz);
    camBroadcast(dt, bx, bz);
    const H = humanTeam(), c = H && H.ctrl, M = marker.userData, show = !!c && G.phase !== 'goal' && G.phase !== 'intro';
    marker.visible = show;
    let lift = 0, near = false;
    if (show) {
      // keep the marker readable when the camera is far away; right behind him (penalty cam) the ring is enough
      const rp = c.rig.root.position, cd = World.cam.position.distanceTo(rp), ks = clamp(cd / 38, 0.85, 1.45);
      near = cd < 14; M.head.visible = !near;
      marker.position.set(rp.x, 0, rp.z);
      M.feet.rotation.y = c.rig.root.rotation.y; M.feet.scale.setScalar(ks);
      M.flat.opacity = 0.78 + Math.sin(G.t * 5) * 0.12;
      M.head.scale.setScalar(ks); lift = (ks - 1) * 0.3;
      M.head.position.y = 2.3 + lift + Math.sin(G.t * 6) * 0.06 + c.rig.body.position.y;
    }
    // name tag over the player you control
    const lab = document.getElementById('plabel');
    if (show && !near) {
      _v.set(c.rig.root.position.x, 2.75 + lift * 2, c.rig.root.position.z).project(World.cam);
      // keep the tag on screen (pinned to the edge when he is just out of shot)
      if (_v.z < 1) { const lx = clamp((_v.x + 1) / 2 * innerWidth, 46, innerWidth - 46), ly = clamp((1 - _v.y) / 2 * innerHeight, 30, innerHeight - 8); lab.style.display = 'block'; lab.style.transform = `translate(${lx.toFixed(0)}px,${ly.toFixed(0)}px) translate(-50%,-100%)`; if (lab._n !== c) { lab._n = c; lab.textContent = c.num + ' ' + c.name; } }
      else lab.style.display = 'none';
    } else lab.style.display = 'none';
    const nx = M.next, showNext = c && G.phase === 'play' && !(G.ball.owner && G.ball.owner.T === H);
    if (showNext && (nextSwT -= dt) <= 0) { nextSwT = 0.25; G.nextSw = switchBest(H, c); }
    nx.visible = !!(showNext && G.nextSw && G.nextSw !== c);
    if (nx.visible) { const rp = G.nextSw.rig.root.position; nx.position.set(rp.x, 2.2, rp.z); }
  }
  Wipe.update(dt);
  const hype = G.phase === 'goal' ? 1 : G.phase === 'play' ? clamp((Math.abs(G.ball.x) - (G.P.L / 2 - G.P.PAd - 8)) / 14, 0, 0.45) : 0;
  World.update(dt, hype);
  World.render();
}

// ---------------- loop ----------------
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const I = Input.poll(now);
  if (I.pressed.pause && !UI.screen && !G.demo && ['play', 'set', 'kickoff', 'dead', 'goal', 'whistle'].includes(G.phase)) UI.pause();
  if (I.pressed.mute) { Sound.muted = !Sound.muted; UI.opts.sound = !Sound.muted; }
  if (G.phase === 'replay') { if (I.pressed.skip || I.pressed.pass || I.pressed.shoot) Replay.stop(); else Replay.update(dt); }
  if (G.phase === 'intro') { G.introT += dt; if (G.introT > 4.6 || I.pressed.skip || I.pressed.pass || I.pressed.shoot) { G.phase = 'kickoff'; if (window.UI) UI.intro(false); } }
  const running = !['paused', 'half', 'full', 'replay', 'intro'].includes(G.phase);
  if (running) {
    acc += dt; let n = 0;
    while (acc >= DT && n < 6) { simStep(); acc -= DT; n++; Input.consume(); }
    if (n >= 6) acc = 0;
  } else Input.consume();
  render(dt, running ? acc / DT : 1);
  UI.update(dt);
  Sound.update(dt);
  if (window.Comm) Comm.update(dt);
  autoQuality(dt);
}
// Auto graphics: if a match can't hold ~42 fps for a few seconds, drop to Low (lower resolution, blob shadows)
let fpsEma = 1 / 60, slowFor = 0;
function autoQuality(dt) {
  if (UI.opts.gfx !== 'auto' && UI.opts.gfx != null) return;
  if (World.low || G.demo || G.phase !== 'play' || document.hidden) { slowFor = 0; return; }
  fpsEma += (dt - fpsEma) * 0.05;
  slowFor = fpsEma > 1 / 42 ? slowFor + dt : 0;
  if (slowFor > 3) { World.setQuality(true); UI.flash('GRAPHICS: LOW (AUTO)'); slowFor = 0; }
}
function boot() {
  World.init(); marker = makeMarker();
  UI.init();
  requestAnimationFrame(frame);
}
// headless fast-forward for testing: KO.run(seconds)
window.KO = { run(sec) { for (let i = 0; i < sec * 60; i++) { simStep(); if (G.phase === 'replay') Replay.stop(); if (G.phase === 'half') startSecondHalf(); } } };
boot();

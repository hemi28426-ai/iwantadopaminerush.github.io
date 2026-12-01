'use strict';
// ================= Kickoff — team + player AI =================
function possTeam() {
  const b = G.ball;
  if (b.owner) return b.owner.team; if (b.holder) return b.holder.team;
  if (b.pass && b.pass.to && G.t - b.pass.t < 3) return b.pass.from.team;
  return -1;
}
function goTo(p, x, z, kind = 'run', arrive = 0.6) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < arrive) { p.want.s = 0; return d; }
  p.want.x = dx / d; p.want.z = dz / d; p.sprint = kind === 'sprint';
  p.want.s = Math.min(topSpeed(p, kind), d * 2.4 + 0.5); return d;
}
const faceBall = p => { p.wantFace = Math.atan2(G.ball.z - p.z, G.ball.x - p.x); };

// ---------------- team brain ----------------
function aiTeam(T, dt) {
  T.thinkT -= dt; if (T.thinkT > 0) return; T.thinkT = 0.1;
  const pt = possTeam();
  T.phase = pt === T.idx ? 'attack' : pt === -1 ? 'loose' : 'defend';
  if (T.phase === 'defend' && T.prevPh === 'attack') T.lostT = G.t; // just lost it: counter-press window
  if (T.phase !== 'loose') T.prevPh = T.phase;
  T.chaser = T.second = null;
  // mentality: chase the game when behind late on, sit deeper when ahead
  const O = G.teams[1 - T.idx], lead = T.score - O.score, late = G.half === 2 ? clamp(G.clock / G.halfLen, 0, 1) : 0;
  T.ment = clamp(-lead * (0.02 + 0.05 * late), -0.07, 0.07);
  if (G.phase !== 'play') return;
  if (T.phase !== 'attack') {
    const r = T.players.filter(p => !p.isGK && p.state === 'ok').map(p => [p, intercept(p, topSpeed(p, 'sprint'), T.d.react * 0.5).t + (p.human ? -0.15 : 0)]).sort((a, c) => a[1] - c[1]);
    if (r[0]) T.chaser = r[0][0]; if (r[1]) T.second = r[1][0];
  }
  if (T.phase === 'defend' || T.phase === 'loose') assignMarks(T);
  else for (const p of T.players) p.ai.mark = null;
  // attacking runs
  if (T.phase === 'attack') {
    for (const p of T.players) { if (p.ai.run > 0) p.ai.run -= 0.1; if (p.ai.runCd > 0) p.ai.runCd -= 0.1; }
    const c = G.ball.owner;
    T.sup = c && c.T === T ? T.players.filter(p => p !== c && !p.isGK && !(p.ai.run > 0) && p.state === 'ok' && !p.human)
      .sort((a, q) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z)).slice(0, 2) : null;
    if (T.sup && c.human) { // a human on the ball gets a dedicated helper ahead: the best-placed midfielder/forward comes to show
      const ax = c.x + T.dir * 12, h = T.players.filter(p => p !== c && !p.isGK && p.role !== 'DEF' && !(p.ai.run > 0) && p.state === 'ok' && !p.human)
        .sort((a, q) => Math.hypot(a.x - ax, a.z - c.z) - Math.hypot(q.x - ax, q.z - c.z))[0];
      if (h) T.sup = [h, T.sup.find(q => q !== h)].filter(Boolean);
    }
    // runs in behind at sensible moments: the carrier has time and is facing forward (or the human is driving
    // at them), there is room behind their line, and the runner starts on its shoulder - not random sprints
    if (c && c.T === T) {
      const cx = upPitch(T, c.x), fwd = Math.cos(c.face - (T.dir > 0 ? 0 : Math.PI)), line = lastLine(T), room = (T.dir * G.P.L / 2 - line) * T.dir;
      const humanGo = c.human && Input.S.mag > 0.3 && Input.S.mx * T.dir > 0.25;
      const running = T.players.filter(p => p.ai.run > 0).length, maxRun = 1 + (pressK(T) > 0.7 || humanGo ? 1 : 0);
      if (cx > 0.25 && cx < 0.88 && room > 7 && running < maxRun && (humanGo || pressure(c) < 0.55 && fwd > 0.2) && Math.random() < (humanGo ? 0.3 : 0.05 + 0.1 * pressK(T))) {
        let best = null, bs = -1e9;
        for (const p of T.players) {
          if (p === c || p.isGK || p.ai.run > 0 || p.ai.runCd > 0 || p.state !== 'ok' || p.human || p.role === 'DEF') continue;
          const gap = (line - p.x) * T.dir; if (gap > (humanGo ? 22 : 14) || gap < -3 || (p.x - c.x) * T.dir < (humanGo ? -14 : -4)) continue;
          const [, so] = nearestOppPt(G.teams[1 - T.idx], line + T.dir * 7, p.z);
          const s = Math.min(so, 8) - Math.abs(gap - 2) * 0.25 + (p.role === 'FWD' ? 1 : 0) - Math.abs(p.z - c.z) * 0.02;
          if (s > bs) { bs = s; best = p; }
        }
        if (best) { best.ai.run = rand(2, 3.2); best.ai.runCd = 4.5; best.ai.runZ = clamp(best.z * 0.75, -G.P.W / 2 + 4, G.P.W / 2 - 4); }
      }
    }
  } else { T.sup = null; for (const p of T.players) p.ai.run = 0; }
}
function lastLine(T) { // x of the deepest outfield defender of the other team (in T's attacking direction)
  const O = G.teams[1 - T.idx]; let m = -1e9;
  for (const q of O.players) if (!q.isGK) m = Math.max(m, q.x * T.dir);
  return m * T.dir;
}
function assignMarks(T) {
  const O = G.teams[1 - T.idx], P = G.P, gx = -T.dir * P.L / 2, b = G.ball;
  const threats = O.players.filter(q => !q.isGK && q !== b.owner && Math.abs(q.x - gx) < P.L * 0.62).sort((a, c) => Math.hypot(a.x - gx, a.z) - Math.hypot(c.x - gx, c.z));
  const free = T.players.filter(p => !p.isGK && p !== T.chaser && p !== T.second && !p.human && p.role !== 'FWD' && p.state === 'ok');
  for (const p of T.players) p.ai.mark = null;
  for (const q of threats) {
    let best = null, bd = 16;
    for (const p of free) { if (p.ai.mark) continue; const d = Math.hypot(p.x - q.x, p.z - q.z) + (p.role === 'DEF' ? -2 : 0); if (d < bd) { bd = d; best = p; } }
    if (best) best.ai.mark = q;
  }
}
function formSpot(p) {
  const T = p.T, P = G.P, b = G.ball, dir = T.dir;
  const bx = clamp((b.x * dir + P.L / 2) / P.L, 0, 1), att = T.phase === 'attack';
  // in possession the whole side moves up with the ball; out of it, a compact ~30 m block
  let nx = att ? 0.07 + p.fx * 0.6 + (bx - 0.45) * 0.75 : 0.06 + p.fx * 0.44 + (bx - 0.5) * 0.5;
  if (!att && p.role === 'DEF') nx = Math.min(nx, bx - 0.05);
  if (!att && p.role === 'MID') nx = Math.min(nx, bx + 0.03);
  if (att && p.role === 'FWD') nx = Math.max(nx, Math.min(0.8, bx + 0.08), Math.min(upPitch(T, lastLine(T)) - 0.015, bx + 0.33)); // strikers live on the last defender's shoulder
  nx += (T.ment || 0) + [-0.05, 0, 0.05][T.tactic == null ? 1 : T.tactic];
  nx = clamp(nx, p.role === 'DEF' ? 0.08 : 0.12, att ? 0.88 : 0.72);
  const z = p.fz * dir * (att ? 0.84 : 0.62) * P.W / 2 + b.z * (att ? 0.12 : 0.3);
  return { x: dir * (nx * P.L - P.L / 2), z: clamp(z, -P.W / 2 + 1.2, P.W / 2 - 1.2) };
}

// ---------------- player brain ----------------
function aiPlayer(p, dt) {
  const T = p.T, b = G.ball, wasSprint = p.sprint;
  p.wantFace = null; p.sprint = false; p.anim.jockey = false; p.anim.gkReady = false;
  if (p.state !== 'ok' || p.off) return;
  // fair reactions: nobody reads a kick the instant it's struck. For a beat after the OTHER side plays the ball,
  // outfielders keep doing what they were doing (Amateur ~0.4 s, Legendary ~0.12 s, plus a little per-player spread)
  if (G.phase === 'play' && !p.isGK && b.kicker && b.kicker.team !== p.team && !b.owner && !b.holder &&
      G.t - b.kickT < T.d.react * 0.85 + (p.slot * 37 % 10) * 0.007) { p.sprint = wasSprint; return; }
  if (G.phase === 'goal' || G.phase === 'replay') return aiCelebrate(p);
  if (G.phase === 'whistle' || G.phase === 'half' || G.phase === 'full') { p.want.s = 0; faceBall(p); return; }
  if ((G.phase === 'set' || G.phase === 'kickoff') && G.set && G.set.taker === p) return aiSetTaker(p);
  if (p.frozen) { p.want.s = 0; if (G.phase !== 'kickoff') faceBall(p); return; }
  if (p.isGK) return aiKeeper(p, dt);
  if (own(p)) return aiCarrier(p, dt);
  if (G.phase === 'dead' || G.phase === 'set' || G.phase === 'kickoff') return aiSetMove(p);
  // ---- open play ----
  const inc = b.pass && b.pass.to === p && !b.owner && !b.holder && G.t - b.pass.t < 4;
  if (inc) {
    const it = intercept(p, topSpeed(p, 'sprint'), 0.05); goTo(p, it.x, it.z, it.t > 0.7 ? 'sprint' : 'run', 0.25); if (Math.hypot(it.x - p.x, it.z - p.z) < 0.6) faceBall(p);
    // crosses into the box: finish first time
    const P = G.P, gx = T.dir * P.L / 2;
    if (b.pass.kind === 'cross' && !p.q && Math.abs(p.x - gx) < P.PAd && Math.abs(p.z) < P.PAw / 2) p.q = { kind: 'shoot', ang: 0, aim: sgn(rand(-1, 1)) * rand(0.4, 1), t: G.t, power: rand(0.55, 0.9) };
    return;
  }
  if (T.chaser === p && !b.holder) {
    if (b.owner && b.owner.team !== p.team) return aiPress(p, b.owner, dt);
    const it = intercept(p, topSpeed(p, 'sprint'), 0.05); goTo(p, it.x, it.z, 'sprint', 0.2); return;
  }
  if (T.second === p && b.owner && b.owner.team !== p.team) {
    // second man: double up when it pays (counter-press right after losing it, touchline trap, high-press tactic,
    // a human calling for pressure) - otherwise cover behind whoever is engaging, human or AI
    const c = b.owner, I = pressK(T), cx = upPitch(T, c.x);
    const counter = G.t - (T.lostT || -9) < 0.8 + 2.4 * I && cx > 0.5 && Math.hypot(c.x - p.x, c.z - p.z) < 12;
    const trap = I > 0.6 && Math.abs(c.z) > G.P.W / 2 - 8 && cx > 0.3 && Math.hypot(c.x - p.x, c.z - p.z) < 9;
    if (T.callPress > 0 || counter || trap || T.tactic === 2 && cx > 0.4) return aiPress(p, c, dt);
    if (T.chaser && Math.hypot(T.chaser.x - c.x, T.chaser.z - c.z) < 5) return aiCover(p, c);
  }
  if (T.phase === 'attack') return aiSupport(p);
  // defending
  if (p.ai.mark) {
    const q = p.ai.mark, gx = -T.dir * G.P.L / 2, dx = gx - q.x, dz = -q.z, dl = Math.hypot(dx, dz) || 1;
    const k = clamp(dl * 0.08, 1.2, 3.5), tx = q.x + dx / dl * k + (b.x - q.x) * 0.08, tz = q.z + dz / dl * k + (b.z - q.z) * 0.08;
    const runner = (q.vx * -T.dir) > 4;
    goTo(p, tx, tz, runner ? 'sprint' : 'run', 0.4); faceBall(p); return;
  }
  const s = formSpot(p); const d = Math.hypot(s.x - p.x, s.z - p.z), caught = (p.x - s.x) * T.dir > 6; // caught upfield: recovery sprint
  goTo(p, s.x, s.z, d > 14 || caught ? 'sprint' : d > 4 ? 'run' : 'jog', 0.8); if (d < 2) faceBall(p);
}
// how hard a side presses: 0.15 Amateur (sits off) .. 1 Legendary (hunts the ball everywhere)
const pressK = T => clamp((T.d.tackle - 0.4) / 1.1, 0.15, 1);
const upPitch = (T, x) => (x * T.dir + G.P.L / 2) / G.P.L; // 0 = our goal line, 1 = the goal we attack
function aiPress(p, c, dt) {
  const T = p.T, b = G.ball, gx = -T.dir * G.P.L / 2, dl = Math.hypot(gx - c.x, -c.z) || 1, I = pressK(T), cx = upPitch(T, c.x);
  // close down goal-side, then jockey a step off him. Weaker sides stand off, more so when he's deep in his own half
  const off = 1.2 + (1 - I) * 0.8 + (cx > 0.55 ? clamp((cx - 0.55) * 12 * (1 - I), 0, 4) : 0);
  const tx = c.x + (gx - c.x) / dl * off + c.vx * 0.15, tz = c.z + (-c.z) / dl * off + c.vz * 0.15;
  const d = Math.hypot(tx - p.x, tz - p.z), bd = Math.hypot(b.x - p.x, b.z - p.z);
  if (d > 2.6) goTo(p, tx, tz, d > 5 || I > 0.5 ? 'sprint' : 'run', 0.2);
  else { goTo(p, tx, tz, 'run', 0.15); p.anim.jockey = true; p.wantFace = Math.atan2(c.z - p.z, c.x - p.x); }
  // no lunging every frame: settle in front of him first, then go in when the ball is off his foot
  // (a rare speculative poke otherwise), and recover before the next try. Keeping it close beats the AI.
  const ai = p.ai; ai.jT = bd < 2.4 ? (ai.jT || 0) + dt : 0; ai.tkCd = (ai.tkCd || 0) - dt;
  const facing = Math.abs(angDiff(p.face, Math.atan2(b.z - p.z, b.x - p.x))) < 0.9;
  if (bd < 1.3 && facing && p.busy <= 0 && ai.tkCd <= 0 && ai.jT > 0.5 - I * 0.3) {
    const loose = Math.hypot(b.x - c.x, b.z - c.z) > 0.62;
    if (loose ? Math.random() < dt * (4 + 6 * I) : Math.random() < dt * 0.7 * I) { ai.tkCd = rand(0.8, 1.5) * (1.45 - I * 0.5); tackle(p); return; }
  }
  if (bd > 1.4 && bd < 2.4 && ai.tkCd <= 0 && Math.hypot(c.vx, c.vz) > 6.5 && !inOwnBox(p, c.x, c.z) && Math.abs(angDiff(p.face, Math.atan2(b.z - p.z, b.x - p.x))) < 0.5 && Math.random() < dt * 0.1 * T.d.tackle) { ai.tkCd = 2; slide(p); }
}
// the next man in: sit goal-side of the carrier so a beaten presser (human or AI) isn't the last line
function aiCover(p, c) {
  const T = p.T, gx = -T.dir * G.P.L / 2, dx = gx - c.x, dz = -c.z, dl = Math.hypot(dx, dz) || 1, k = Math.min(4 + 3 * pressK(T), dl * 0.45);
  const tx = c.x + dx / dl * k + c.vx * 0.3, tz = c.z + dz / dl * k + c.vz * 0.3;
  goTo(p, tx, tz, Math.hypot(tx - p.x, tz - p.z) > 6 ? 'sprint' : 'run', 0.5); faceBall(p);
}
function aiSupport(p) {
  const T = p.T, b = G.ball, P = G.P, c = b.owner;
  // crosses: get into the box
  if (c && c.T === T && inFinalWide(c) && (p.role === 'FWD' || p.role === 'MID' && p.fx > 0.44)) {
    const gx = T.dir * P.L / 2, slots = [[6, -2.5], [9, 1.5], [12, -0.5], [7, 3.5]], k = (p.slot * 7) % slots.length;
    const s = slots[k]; goTo(p, gx - T.dir * s[0], s[1] * -sgn(c.z || 1), 'run', 0.6); faceBall(p); return;
  }
  // overlapping full-back: bomb on down your wing when the ball is on your side in their half
  const bxN = (b.x * T.dir + P.L / 2) / P.L;
  if (p.role === 'DEF' && Math.abs(p.fz) > 0.6 && c && c.T === T && sgn(b.z || 1) === sgn(p.fz * T.dir) && bxN > 0.5 && bxN < 0.85 && p.stamina > 0.4) {
    goTo(p, clamp(b.x + T.dir * 7, -P.L / 2 + 4, P.L / 2 - 4), sgn(p.fz * T.dir) * (P.W / 2 - 3), 'sprint', 1); return;
  }
  if (p.ai.run > 0 && c && c.T === T) { // run in behind, on a slight diagonal towards goal
    const line = lastLine(T), tx = clamp(line + T.dir * 7, -P.L / 2 + 3, P.L / 2 - 3);
    goTo(p, tx, p.ai.runZ != null ? p.ai.runZ : clamp(p.z * 0.85, -P.W / 2 + 3, P.W / 2 - 3), 'sprint', 1); return;
  }
  // the two nearest show for it: angled options either side of the carrier (or a safe one back), out of his shadow
  if (c && c.T === T && T.sup && T.sup.includes(p)) {
    if (G.t - p.ai.spotT > 0.5 || !p.ai.spot || !p.ai.sup) {
      p.ai.spotT = G.t; p.ai.sup = true;
      const other = T.sup[0] === p ? T.sup[1] : T.sup[0], att = T.dir > 0 ? 0 : Math.PI;
      const ox = c.x + c.vx * 0.8, oz = c.z + c.vz * 0.8; // where he'll be: don't get left behind a carrier on the move
      // a human on the ball mostly looks forward: the first helper always offers an option ahead of him
      const fwdOnly = c.human && T.sup[0] === p;
      let best = null, bs = -1e9;
      for (const ang of [-2.3, -1.6, -0.9, -0.5, 0.5, 0.9, 1.6, 2.3]) for (const r of [9, 13]) {
        if (fwdOnly && Math.abs(ang) > 1) continue;
        const x = ox + Math.cos(att + ang) * r, z = oz + Math.sin(att + ang) * r;
        if (Math.abs(z) > P.W / 2 - 1.5 || Math.abs(x) > P.L / 2 - 2) continue;
        if (other && other.ai.sup && other.ai.spot && Math.hypot(other.ai.spot.x - x, other.ai.spot.z - z) < 8) continue;
        let m = 9; for (const o of G.players) if (o.team !== p.team) m = Math.min(m, Math.hypot(o.x - x, o.z - z));
        const sc = Math.min(m, 7) * 0.35 - laneRisk(c, x, z) * 2.5 + Math.cos(ang) * 0.5 - Math.hypot(x - p.x, z - p.z) * 0.06;
        if (sc > bs) { bs = sc; best = { x, z }; }
      }
      p.ai.spot = best || formSpot(p);
    }
    const d = goTo(p, p.ai.spot.x, p.ai.spot.z, Math.hypot(p.ai.spot.x - p.x, p.ai.spot.z - p.z) > 8 ? 'sprint' : 'run', 0.6);
    if (d < 3) faceBall(p); return;
  }
  if (p.ai.sup) { p.ai.sup = false; p.ai.spot = null; }
  // find space near the formation spot
  const s = formSpot(p);
  if (G.t - p.ai.spotT > 0.7 || !p.ai.spot) {
    p.ai.spotT = G.t; let best = s, bs = -1e9;
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU, r = i === 0 ? 0 : rand(2, 7), x = s.x + Math.cos(a) * r, z = clamp(s.z + Math.sin(a) * r, -P.W / 2 + 1.5, P.W / 2 - 1.5);
      let m = 9; for (const o of G.players) if (o.team !== p.team) m = Math.min(m, Math.hypot(o.x - x, o.z - z));
      const lane = c && c !== p ? laneRisk(c, x, z) : 0;
      const sc = Math.min(m, 8) * 0.3 - lane * 2 - r * 0.05 + (x - s.x) * T.dir * 0.03;
      if (sc > bs) { bs = sc; best = { x, z }; }
    }
    p.ai.spot = best;
  }
  // break forward when we've got it: anyone with ground to make up ahead of him sprints, not jogs
  const sd = Math.hypot(p.ai.spot.x - p.x, p.ai.spot.z - p.z), fwdGap = (p.ai.spot.x - p.x) * T.dir;
  const d = goTo(p, p.ai.spot.x, p.ai.spot.z, sd > 12 || fwdGap > 5 && c && c.T === T && upPitch(T, c.x) > 0.3 ? 'sprint' : 'run', 0.7);
  if (d < 2) faceBall(p);
}
function aiSetMove(p) {
  const T = p.T, P = G.P, st = G.set || G.pending || {}, b = G.ball;
  if (st.type === 'penalty') { p.want.s = 0; faceBall(p); return; }
  // the taker heads over to the ball while the referee sorts it out
  if (G.phase === 'dead' && st.taker === p && typeof restartSpot === 'function') { const r = restartSpot(st), d = goTo(p, r.x, r.z, Math.hypot(r.x - p.x, r.z - p.z) > 6 ? 'sprint' : 'run', 0.8); if (d < 3) faceBall(p); return; }
  // planned routine (corner / wide free kick runs, throw-in and goal-kick options): hold the start spot, then attack the zone
  const pl = st.plan, run = pl && pl.runs && pl.runs[p.id];
  if (run) {
    const go = G.phase === 'set' && st.t > (st.human ? 0.8 : st.wait + 0.45 - run.lead);
    const d = goTo(p, go ? run.tx : run.sx, go ? run.tz : run.sz, go ? 'sprint' : 'run', 0.35); if (d < 2.5) faceBall(p); return;
  }
  let s = formSpot(p);
  const setT = G.teams[st.team] || T, agx = setT.dir * P.L / 2, zs = sgn(st.z != null ? st.z : b.z) || 1; // the goal the set-piece team attacks
  const boxPlay = st.type === 'corner' || (st.type === 'free' && Math.hypot(agx - (st.x != null ? st.x : b.x), st.z || b.z) < 35);
  if (boxPlay) {
    const attacking = st.team === T.idx;
    if (attacking && !pl && (p.role !== 'DEF' || Math.abs(p.fz) < 0.5)) {
      const k = (p.slot * 5) % 6, sl = [[5, -3], [7, 2], [10, 0], [12, -4], [9, 4.5], [16, 0]][k];
      s = { x: agx - T.dir * sl[0], z: sl[1] * (st.type === 'corner' ? -zs : 1) };
    } else if (!attacking) {
      // mark once when the set piece is ready (no shuffling), the rest defend zones: near post, six-yard line, spot, edge
      if (G.phase === 'set' && !st.marked) { st.marked = true; assignMarks(T); }
      const q = p.ai.mark;
      if (q && !q.off && Math.hypot(q.x - agx, q.z) < 30) s = { x: q.x + (agx - q.x) * 0.12, z: q.z * 0.92 };
      else if (p.role !== 'FWD' || p.slot % 2) { const k = p.slot % 5, sl = [[0.6, 3.3], [5.2, 1.8], [5.6, -2.2], [9.5, 0], [16, -2]][k]; s = { x: agx - setT.dir * sl[0], z: sl[1] * zs }; }
    }
  }
  const d = goTo(p, s.x, s.z, G.phase === 'dead' ? 'jog' : 'run', 0.6); if (d < 1.5) faceBall(p);
}

// ---------------- on the ball ----------------
function aiCarrier(p, dt) {
  const T = p.T, b = G.ball, P = G.P;
  p.ai.think -= dt; p.ai.carry = (p.ai.carry || 0) + dt;
  if (p.ai.think <= 0) { p.ai.think = T.d.think * rand(0.7, 1.3) * (pressure(p) < 0.25 ? 1.6 : 1); if (decide(p)) { p.ai.carry = 0; return; } }
  // skill move to beat a defender right in front
  const [o, od] = nearestOpp(p);
  if (o && od < 1.7 && (p.skillCd || 0) <= 0 && Math.random() < dt * 1.2 * (p.at.ctrl / 90) * (T.d === DIFF[0] ? 0.4 : 1)) {
    const toO = Math.atan2(o.z - p.z, o.x - p.x);
    if (Math.abs(angDiff(p.face, toO)) < 0.9) { doSkill(p, p.face + (Math.random() < 0.5 ? 1 : -1) * rand(0.9, 1.4)); p.ai.dir = p.face; return; }
  }
  let a = p.ai.dir;
  // stay inside the lines
  const nx = p.x + Math.cos(a) * 3, nz = p.z + Math.sin(a) * 3;
  if (Math.abs(nz) > P.W / 2 - 1.5) a = Math.atan2(-sgn(nz) * 0.6, T.dir);
  if (Math.abs(nx) > P.L / 2 - 1.5) a = Math.atan2(-sgn(p.z || 1), -T.dir * 0.3);
  p.want.x = Math.cos(a); p.want.z = Math.sin(a); p.sprint = p.ai.sprint; p.want.s = topSpeed(p, p.ai.sprint ? 'sprint' : 'run');
}
function decide(p) {
  const T = p.T, b = G.ball, P = G.P, dir = T.dir, gx = dir * P.L / 2, noise = () => gauss() * 0.12 * T.d.err;
  const pres = pressure(p), dist = Math.hypot(gx - b.x, b.z), O = G.teams[1 - T.idx], gk = O.gkP;
  let best = { v: -1e9 };
  const consider = (v, f) => { v += noise(); if (v > best.v) best = { v, f }; };
  // dribble: look all the way round, prefer forward + space, stay off the lines
  const att = dir > 0 ? 0 : Math.PI, prev = p.ai.dir == null ? att : p.ai.dir;
  let bestDir = prev, bestSp = -1e9, bestSpace = 0;
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU, ex = p.x + Math.cos(a) * 4, ez = p.z + Math.sin(a) * 4;
    if (Math.abs(ez) > P.W / 2 - 1.2 || ex * dir > P.L / 2 - 1 || ex * dir < -P.L / 2 + 2) continue;
    let m = 9; for (const o of O.players) m = Math.min(m, Math.hypot(o.x - ex, o.z - ez));
    let sc = Math.cos(a - att) * 0.9 + Math.min(m, 7) * 0.3 + Math.cos(a - prev) * 0.15;
    if (Math.abs(ez) > P.W / 2 - 6) sc -= 0.3;
    if (dist < 32 && Math.abs(ez) < Math.abs(p.z)) sc += 0.25;
    if (sc > bestSp) { bestSp = sc; bestDir = a; bestSpace = m; }
  }
  const keepV = 0.3 + Math.min(bestSpace, 7) * 0.1 - pres * 0.6 + (p.ai.carry < 0.8 ? 0.3 : 0) + (pres < 0.2 ? 0.15 : 0) - Math.max(0, p.ai.carry - 3) * 0.22;
  consider(keepV, () => { p.ai.dir = bestDir; p.ai.sprint = bestSpace > 6 && p.stamina > 0.35; return false; });
  // crosses from wide areas into the box
  if (inFinalWide(p)) for (const q of T.players) {
    if (q === p || q.isGK) continue; const qg = Math.hypot(gx - q.x, q.z); if (qg > 15 || Math.abs(q.z) > P.GAw) continue;
    const [, od] = nearestOpp(q);
    consider(0.62 + clamp(od / 4, 0, 1) * 0.5 - (qg > 11 ? 0.15 : 0), () => { const t = leadPoint(p, q, 'cross'); kickToPoint(p, t.x, t.z, 'cross', { receiver: q }); return true; });
  }
  // shot
  const range = P.n === 11 ? 30 : P.n === 7 ? 24 : 18;
  if (dist < range && (b.x - gx) * dir < 0.5) {
    const ang = Math.abs(Math.atan2(P.GW / 2 - b.z, Math.abs(gx - b.x)) - Math.atan2(-P.GW / 2 - b.z, Math.abs(gx - b.x)));
    // shot selection: good sides work it into the box; hopeful long shots are an Amateur habit or a last resort
    const far = Math.pow(dist / range, 1.6), longBias = dist > 20 ? (T.d.err - 1) * 0.25 : 0;
    let v = 1.3 - far * 1.5 + ang * 0.9 + (dist < 12 ? 0.5 : dist < 18 ? 0.3 : 0) + pres * 0.15 + (T.ment || 0) * 2 + longBias;
    for (const o of O.players) { if (o.isGK) continue; const [d, t] = segDist(o.x, o.z, b.x, b.z, gx, 0); if (d < 1.1 && t > 0 && t < 0.9) v -= 0.22; }
    consider(v, () => { const aim = -sgn(gk.z - (b.z * 0.2) || rand(-1, 1)) * rand(0.55, 1); shoot(p, clamp(0.5 + dist / 45 + rand(-0.1, 0.15), 0.45, 0.97), aim); return true; });
  }
  // passes
  for (const q of T.players) {
    if (q === p || q.state !== 'ok') continue;
    const dd = Math.hypot(q.x - b.x, q.z - b.z); if (dd < 4 || dd > 48) continue;
    const prog = (q.x - b.x) * dir / P.L, [, od] = nearestOpp(q), open = clamp(od / 6, 0, 1);
    const kind = dd > 28 || laneRisk(p, q.x, q.z) > 0.6 && open > 0.6 ? 'lob' : 'ground';
    const lead = leadPoint(p, q, kind), risk = kind === 'ground' ? laneRisk(p, lead.x, lead.z, clamp(passSpeed(dd, 5) * 0.75, 8, 22)) : 0.25 + (1 - open) * 0.4;
    const qg = Math.hypot(gx - q.x, q.z);
    let v = prog * 2.3 + open * 0.6 - risk * 1.45 - (dd > 35 ? (dd - 35) * 0.03 : 0) + (qg < 22 ? 0.3 : 0) - (q.isGK ? 0.9 : 0) + (pres > 0.5 ? 0.15 : 0);
    if (inFinalWide(p) && qg < 16 && kind !== 'ground') v += 0.35;
    const bProg = (b.x * dir + P.L / 2) / P.L;
    if (pres > 0.45 && risk < 0.25 && bProg < 0.5) v += 0.3 * (1 - risk);        // recycle: keep it when pressed in your own half
    if (bProg > 0.62 && prog > 0 && qg < 24) v += 0.15;                          // final third: be direct
    if (open > 0.85 && Math.abs(q.z - b.z) > P.W * 0.45 && sgn(q.z) !== sgn(b.z)) v += 0.25; // switch the play to the open wing
    if (Math.abs(b.x - gx) < 9 && Math.abs(b.z) > P.GAw / 2 && qg < 15 && kind === 'ground' && open > 0.5) v += 0.25; // cut-back from the byline
    consider(v, () => { kickToPoint(p, lead.x, lead.z, inFinalWide(p) && kind === 'lob' ? 'cross' : kind, { receiver: q }); return true; });
    // through ball for runners
    if ((q.role === 'FWD' || q.ai.run > 0) && (q.x - b.x) * dir > -3) {
      const t = leadPoint(p, q, 'through'), [, so] = nearestOppPt(O, t.x, t.z), r2 = laneRisk(p, t.x, t.z, 14);
      if (Math.abs(t.z) < P.W / 2 - 1 && Math.abs(t.x) < P.L / 2 - 2) {
        const v2 = (t.x - b.x) * dir / P.L * 2.3 + clamp(so / 6, 0, 1) * 0.7 - r2 * 1.9 + (t.x * dir > lastLine(T) * dir ? 0.35 : 0) - 0.3;
        consider(v2, () => { kickToPoint(p, t.x, t.z, 'through', { receiver: q }); return true; });
      }
    }
  }
  // clear it when in trouble at the back
  if ((b.x * dir) < -P.L / 2 + P.PAd + 4 && pres > 0.6) consider(0.9, () => { clearBall(p); return true; });
  return best.f ? best.f() : false;
}
function nearestOppPt(O, x, z) { let m = 99, o = null; for (const q of O.players) { const d = Math.hypot(q.x - x, q.z - z); if (d < m) { m = d; o = q; } } return [o, m]; }

// ---------------- set pieces ----------------
function aiSetTaker(p) {
  const T = p.T, st = G.set, b = G.ball, P = G.P, iq = T.d.iq != null ? T.d.iq : 0.5, pl = st.plan;
  p.want.s = 0;
  if (T.human) return;
  if (st.t < st.wait) {
    if (st.type !== 'kickoff' && st.type !== 'penalty') { const t = st.aimT || (st.aimT = setAim(p)); if (t) p.wantFace = Math.atan2(t.z - p.z, t.x - p.x); } else if (st.runup) faceBall(p);
    // corners / wide free kicks: give the runners a moment (capped) to reach their starting spots
    if (pl && pl.target && st.t > st.wait - 1 && st.t < 3.2) {
      let ready = true; for (const id in pl.runs) { const r = pl.runs[id], c = G.players[id]; if (c && !c.off && c.state === 'ok' && Math.hypot(c.x - r.sx, c.z - r.sz) > 3) { ready = false; break; } }
      if (!ready) st.wait = st.t + 1;
    }
    return;
  }
  // run-up: approach the ball and strike it on arrival
  if (st.runup && !st.struck) {
    const f = st.face || 0, kx = b.x - Math.cos(f) * 0.42, kz = b.z - Math.sin(f) * 0.42, d = Math.hypot(kx - p.x, kz - p.z);
    if (d > 0.3 && st.t < st.wait + 1.8) { goTo(p, kx, kz, st.type === 'penalty' || st.type === 'goalkick' ? 'run' : 'jog', 0.05); p.wantFace = Math.atan2(b.z - p.z, b.x - p.x); return; }
    st.struck = true; p.frozen = true;
  }
  const gx = T.dir * P.L / 2;
  switch (st.type) {
    case 'kickoff': kickToPoint(p, st.mate.x, st.mate.z, 'ground', { receiver: st.mate }); break;
    case 'penalty': { // better takers on higher levels pick a corner; the odd one is scuffed down the middle
      const place = clamp(iq * 0.55 + p.at.shot / 100 * 0.45, 0, 1);
      const aim = Math.random() < 0.08 * (1 - iq) ? rand(-0.25, 0.25) : sgn(rand(-1, 1)) * clamp(rand(0.45, 0.8) + place * 0.3, 0.4, 1);
      shoot(p, rand(0.62, 0.8) + place * 0.1, aim); break;
    }
    case 'throw': {
      const q = bestShort(p, 22); b.holder = null;
      if (q) kickToPoint(p, q.x + (q.vx || 0) * 0.4, q.z + (q.vz || 0) * 0.4, Math.hypot(q.x - p.x, q.z - p.z) > 14 ? 'throwlong' : 'throw', { receiver: q });
      else kickToPoint(p, p.x + T.dir * 12, p.z - sgn(p.z) * 8, 'throwlong');
      break;
    }
    case 'corner': {
      if (pl && pl.short && !pl.short.off && Math.hypot(pl.short.x - b.x, pl.short.z - b.z) < 14) { const q = pl.short; kickToPoint(p, q.x, q.z, 'ground', { receiver: q }); break; }
      const r = pickRunner(pl, iq), t = r ? r.t : boxTarget(T);
      setDelivery(p, t.x + rand(-0.8, 0.8), t.z + rand(-0.8, 0.8), pl && pl.routine === 'near' && r && r.main ? 0.5 : 0.66, r && r.q); break;
    }
    case 'goalkick': {
      const q = Math.random() < 0.25 + iq * 0.45 ? bestShort(p, 28) : null;
      if (q) kickToPoint(p, q.x, q.z, 'ground', { receiver: q });
      else { const f = T.players.filter(x => x.role === 'FWD' || x.role === 'MID').sort((a, c) => (c.x - a.x) * T.dir)[Math.floor(Math.random() * 2)] || T.players[9]; const t = leadPoint(p, f, 'long'); kickToPoint(p, t.x, t.z, 'long', { receiver: f }); }
      break;
    }
    default: { // free kick
      const dist = Math.hypot(gx - b.x, b.z), range = P.n === 11 ? 30 : P.n === 7 ? 24 : 18;
      if (st.wall && dist < range && Math.random() < 0.5 + iq * 0.3) {
        // curl it over the wall into the near side, or round it into the keeper's corner
        const ws = st.wallSide || 1, far = Math.random() < 0.55;
        shoot(p, far ? rand(0.74, 0.9) : rand(0.88, 0.98), far ? -ws * rand(0.8, 1) : ws * rand(0.75, 1), { finesse: true });
      } else if (pl && pl.target) { const r = pickRunner(pl, iq); setDelivery(p, r.t.x + rand(-1, 1), r.t.z + rand(-1, 1), 0.6, r.q); }
      else if (!decide(p)) { const q = bestShort(p, 30); if (q) kickToPoint(p, q.x, q.z, 'ground', { receiver: q }); else clearBall(p); }
    }
  }
}
function pickRunner(pl, iq) { // the planned target, or (smarter sides) whichever runner has lost his marker
  if (!pl || !pl.target) return null;
  let q = pl.target, t = { x: pl.runs[q.id].tx, z: pl.runs[q.id].tz }, main = true;
  if (Math.random() < iq) {
    let bs = -1e9;
    for (const id in pl.runs) {
      const r = pl.runs[id], c = G.players[id]; if (!c || c.off || r.lead < 0.6 || c === pl.short) continue;
      const [, od] = nearestOpp(c), sc = Math.min(od, 4) - Math.hypot(c.x - r.tx, c.z - r.tz) * 0.3 + (c === pl.target ? 0.6 : 0);
      if (sc > bs) { bs = sc; q = c; t = { x: r.tx, z: r.tz }; main = c === pl.target; }
    }
  }
  return { q, t, main };
}
function setDelivery(p, tx, tz, ang, q) { // a lofted set-piece ball: arc by routine, accuracy by the taker and the level
  const b = G.ball, d = Math.hypot(tx - b.x, tz - b.z), err = (1.08 - p.at.pass / 100) * 0.07 * (p.T.human ? 0.65 : p.T.d.err);
  const s = solveLob(d, ang), e = 1 + gauss() * err * 0.45, a = Math.atan2(tz - b.z, tx - b.x) + gauss() * err;
  launch(p, Math.cos(a) * s.vh * e, s.vy * e, Math.sin(a) * s.vh * e, 0, 'cross', { receiver: q || null, tx, tz });
}
function setAim(p) {
  const st = G.set, pl = st && st.plan;
  if (pl && pl.aim && (st.type === 'corner' || st.type === 'free')) return pl.short && st.type === 'corner' ? { x: pl.short.x, z: pl.short.z } : pl.aim;
  if (st && st.wall) return { x: p.T.dir * G.P.L / 2, z: 0 };
  const q = bestShort(p, 30); return q ? { x: q.x, z: q.z } : null;
}
function bestShort(p, maxD) {
  let best = null, bs = -1e9;
  for (const q of p.T.players) {
    if (q === p || q.isGK) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > maxD || d < 3) continue;
    const [, od] = nearestOpp(q), s = Math.min(od, 7) - laneRisk(p, q.x, q.z) * 4 + (q.x - p.x) * p.T.dir * 0.05;
    if (s > bs) { bs = s; best = q; }
  }
  return best;
}

// ---------------- goalkeeper ----------------
function aiKeeper(p, dt) {
  const T = p.T, P = G.P, b = G.ball, dir = T.dir, gx = -dir * P.L / 2;
  if (b.holder === p) {
    p.want.s = 0; p.wantFace = dir > 0 ? 0 : Math.PI;
    if (p.ai.hold > rand(1.1, 1.9)) aiDistribute(p);
    return;
  }
  if (G.phase === 'dead' || G.phase === 'set' && !(G.set.type === 'penalty')) { const d = goTo(p, gx + dir * 1.5, clamp(b.z * 0.1, -1, 1), 'jog', 0.4); faceBall(p); return; }
  if (G.phase === 'set' && G.set.type === 'penalty') { p.want.s = 0; faceBall(p); p.anim.gkReady = true; return; }
  // react to shots
  // penalties: guess a side as it's struck (a quarter of the time stay big in the middle)
  if (!b.owner && b.shot && b.shot.pen && !b.shot.guessed && b.shot.from.team !== T.idx) {
    b.shot.guessed = true;
    if (Math.random() > 0.25) { const c0 = crossPlane(b.x, b.y, b.z, b.vx, b.vy, b.vz, b.wy, p.x), side = c0 ? sgn(c0.z) : 1, right = Math.random() < 0.5; startDive(p, (right ? side : -side) * P.GW * 0.33, c0 ? c0.y : 0.8, 0.42); }
    return;
  }
  if (b.shot && b.shot.pen && b.shot.from.team !== T.idx && G.t - b.shot.t < 0.5) { p.want.s = 0; return; }
  if (!b.owner && b.shot && b.shot.from.team !== T.idx) {
    if (b.shot.react == null) b.shot.react = 0.11 + T.d.react * 0.4 + (1 - p.at.gk / 100) * 0.15 + rand(0, 0.08); // ~0.3 s to read it
    const since = G.t - b.shot.t, react = b.shot.react;
    // bend is hard to read: early on he expects only part of the curl (a curler drags him the wrong way)
    const c = crossPlane(b.x, b.y, b.z, b.vx, b.vy, b.vz, b.wy * clamp((since - react) / 0.6, 0.2, 1), p.x, b.ts);
    if (c && Math.abs(c.z) < P.GW / 2 + 1.4 && c.y < P.GH + 0.8) {
      p.anim.gkReady = true; faceBall(p);
      if (since > react && p.state === 'ok') {
        const dz = c.z - p.z, adz = Math.abs(dz);
        // at him: stay big and take it in the hands (looseBall -> keeperGather). Otherwise set, shuffle across, and dive
        // at the last moment that still gets the gloves there (arms are out ~0.25 s after take-off) - or at once if late
        if ((adz > 0.6 || c.y > 2.15) && c.t < 0.3 + clamp(adz - 2.2, 0, 1.5) * 0.15) { startDive(p, c.z, c.y, c.t); return; }
        if (c.t > 0.5) { goTo(p, p.x, c.z, 'run', 0.05); p.want.s = Math.min(p.want.s, 2); } else p.want.s = 0; // a couple of side-steps, then set
        return;
      }
      p.want.s = 0; return;
    }
  }
  // collect loose balls in the box / sweep through balls
  if (!b.owner && !b.holder && inOwnBox(p, b.x, b.z)) {
    const mine = intercept(p, topSpeed(p, 'sprint'), 0.08, 2.4); let theirs = 9;
    for (const q of G.players) if (q.team !== p.team && q.state === 'ok') theirs = Math.min(theirs, intercept(q, topSpeed(q, 'sprint'), 0.12).t);
    // a ball in the air is only worth coming for inside his area of command (six-yard box + a couple of metres)
    const air = mine.y > 1.2 && Math.abs(mine.x - gx) > P.GAd + 2.5;
    if (mine.t < theirs + 0.2 && inOwnBox(p, mine.x, mine.z) && !air) { goTo(p, mine.x, mine.z, 'sprint', 0.1); return; }
  }
  // the bisector of the angle between the ball and the two posts: standing on it covers both sides equally
  const db = Math.hypot(b.x - gx, b.z), bx = Math.max(0.3, (b.x - gx) * dir), cosA = bx / Math.max(db, 0.1);
  const n1 = Math.hypot(bx, P.GW / 2 - b.z), n2 = Math.hypot(bx, P.GW / 2 + b.z);
  const ux = bx / n1 + bx / n2, uz = (P.GW / 2 - b.z) / n1 - (P.GW / 2 + b.z) / n2;
  const onBis = dep => ({ x: gx + dir * dep, z: b.z + uz * (bx - dep) / Math.max(0.05, ux) });
  // 1v1: a runner through on goal (not from a tight angle) -> come off the line on the bisector, spread at his feet
  if (b.owner && b.owner.team !== p.team && db < P.PAd + 2 && cosA > 0.5) {
    let blocked = false; for (const q of T.players) if (q !== p && !q.isGK && segDist(q.x, q.z, b.x, b.z, gx, 0)[0] < 1) blocked = true;
    if (!blocked) { const t = onBis(clamp(bx - 3.2, Math.min(bx, 1), 8)); goTo(p, t.x, t.z, 'sprint', 0.3); p.anim.gkReady = true; faceBall(p); if (Math.hypot(b.x - p.x, b.z - p.z) < 1.4 && Math.random() < dt * 2.5) slide(p); return; }
  }
  // positioning: on the bisector, further off the line as the ball comes from distance, tucked in on the near post
  // when the angle is tight (a near-post goal is the keeper's fault)
  const depth = db > 45 ? (P.n === 11 ? 9 : 5) : clamp(1 + (db - 8) * 0.07, 0.6, P.n === 11 ? 4.5 : 3) * clamp(cosA * 1.4, 0.35, 1);
  const tp = db > 45 ? { x: gx + dir * depth, z: b.z * depth / db } : onBis(Math.min(depth, bx));
  const tx = tp.x, tz = clamp(tp.z, -P.GW / 2 + 0.3, P.GW / 2 - 0.3);
  goTo(p, tx, tz, db < 28 ? 'run' : 'jog', 0.25); faceBall(p);
  if (db < 30) p.anim.gkReady = true;
}
function aiDistribute(p) {
  const T = p.T, b = G.ball;
  b.holder = null; b.y = 1.1;
  const short = bestShort(p, 32);
  if (short && Math.random() < 0.6) { setAnim(p, 'gkthrow'); kickToPoint(p, short.x, short.z, 'ground', { receiver: short }); setAnim(p, 'gkthrow'); }
  else { const f = T.players.filter(x => x.role !== 'GK' && x.role !== 'DEF').sort(() => Math.random() - 0.5)[0]; const t = leadPoint(p, f, 'long'); kickToPoint(p, t.x, t.z, 'long', { receiver: f }); }
  p.cd = 0.5;
}

// ---------------- after a goal ----------------
function aiCelebrate(p) {
  const T = p.T, P = G.P, sc = G.scorer, b = G.ball, won = G.goals.length && G.goals[G.goals.length - 1].team === T.idx;
  if (G.phase === 'replay') { p.want.s = 0; return; }
  if (won && sc) {
    if (p === sc) {
      if (!p.ai.cel) p.ai.cel = { x: sgn(b.x) * (P.L / 2 - 4), z: sgn(p.z || 1) * (P.W / 2 - 3) };
      const d = goTo(p, p.ai.cel.x, p.ai.cel.z, G.celebStyle === 2 && G.deadT > 1.2 ? 'jog' : 'run', 1);
      if (G.celebStyle === 2 && G.deadT > 1.2) { p.want.s = Math.max(0, 6 - (G.deadT - 1.2) * 5); } // knee slide glides to a stop
      if (p.anim.kind !== 'celebrate') setAnim(p, 'celebrate', { style: G.celebStyle === 2 ? 0 : G.celebStyle, dur: 99 });
      if (G.celebStyle === 2 && G.deadT > 1.2 && p.anim.style !== 2) setAnim(p, 'celebrate', { style: 2, dur: 99 });
      if (d < 1.2) p.wantFace = Math.atan2(-p.z, -p.x);
    } else if (!p.isGK) {
      // team-mates pile in: each picks a spot in a ring around the scorer
      const ang = p.slot * 2.3, rr = 1.1 + (p.slot % 3) * 0.35, tx = sc.x + Math.cos(ang) * rr, tz = sc.z + Math.sin(ang) * rr;
      const d = goTo(p, tx, tz, Math.hypot(tx - p.x, tz - p.z) > 10 ? 'sprint' : 'run', 0.4);
      if (d < 1.5 && p.anim.kind !== 'celebrate') setAnim(p, 'celebrate', { style: p.slot % 4 === 0 ? 1 : 0, dur: 99 });
      p.wantFace = Math.atan2(sc.z - p.z, sc.x - p.x);
    }
    else p.want.s = 0;
  } else {
    p.want.s = 0;
    if (p.anim.kind !== 'sad' && Math.random() < 0.03) setAnim(p, 'sad', { dur: 99 });
  }
}

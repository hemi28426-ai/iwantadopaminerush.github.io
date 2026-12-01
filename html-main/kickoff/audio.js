'use strict';
// ================= Kickoff — synthesized stadium sound (no audio files) =================
// Ball: ground pass, driven shot (+ air whoosh), lofted ball, header, chest, glove catch, throw, bounce, dribble taps,
//   post ring, net ripple, slide skid, body falls, keeper dives.
// Referee: pea whistle (trill + breath + stand echo) with a different blast per decision; none for throw-ins.
// Crowd: a big home end and a smaller away end. Each has a murmur bed (synthesized babble) and an excitement layer that
//   swells while its team attacks. One-shots: "ooh", groans, roar + cheering for goals, boos + fan whistles for fouls,
//   applause for saves, original terrace songs with claps and a drum, whistling for full time when your side leads.
// Testing without anyone hearing it: Sound.test(name, args, secs) renders one effect into an OfflineAudioContext (it
//   never reaches the speakers) and returns level stats; Sound.trace / Sound.counts log every hook that fired.
const Sound = (() => {
  const R = (a, b) => a + Math.random() * (b - a);
  const C = (v, a, b) => (v < a ? a : v > b ? b : v);
  // vowel formants (F1, F2, F3) for crowd voices
  const VOW = { oo: [310, 870, 2250], oh: [470, 830, 2600], aw: [580, 880, 2450], ah: [740, 1150, 2500], uh: [620, 1200, 2400], eh: [540, 1800, 2550], ee: [300, 2250, 3000] };
  const SEC = [{ size: 1, pan: 0.08 }, { size: 0.55, pan: -0.55 }]; // home end, away end
  // original terrace songs: [semitones above base, beats, vowel ('' = rest)]
  const TUNES = [
    { bpm: 96, base: 146.8, reps: 2, n: [[7, 1, 'oh'], [7, .5, 'ah'], [9, .5, 'ah'], [11, 1, 'eh'], [9, 1, 'oh'], [7, 1, 'oh'], [4, 1, 'ah'], [2, 2, 'oh'], [4, 1, 'ah'], [4, .5, 'eh'], [7, .5, 'ah'], [9, 1, 'oh'], [7, 1, 'ah'], [4, 1, 'eh'], [2, 1, 'ah'], [0, 2, 'oh']], claps: [], drum: [0, 4, 8, 12] },
    { bpm: 118, base: 164.8, reps: 4, n: [[5, 1, 'ah'], [0, 1, 'oh'], [0, 2, '']], claps: [2, 2.5, 3], drum: [0, 2, 2.5, 3] },
    { bpm: 112, base: 146.8, reps: 2, n: [[0, .5, 'uh'], [0, .5, 'uh'], [2, .5, 'ah'], [4, 1.5, 'oh'], [4, .5, 'uh'], [4, .5, 'uh'], [5, .5, 'ah'], [7, 1.5, 'oh'], [9, .5, 'ah'], [7, .5, 'ah'], [5, .5, 'eh'], [4, .5, 'ah'], [2, 1, 'oh'], [0, 3, 'oh']], claps: [], drum: [0, 2, 4, 6, 8, 10] },
  ];
  const GOAL_SONG = { bpm: 132, base: 174.6, reps: 2, n: [[0, .5, 'ah'], [4, .5, 'ah'], [7, .5, 'ah'], [12, 1.5, 'oh'], [11, .5, 'ah'], [9, .5, 'ah'], [7, 1.5, 'oh'], [5, .5, 'eh'], [4, 1, 'ah'], [2, 1, 'ah'], [5, .5, 'ah'], [9, .5, 'ah'], [12, .5, 'ah'], [14, 1.5, 'oh'], [12, .5, 'ah'], [11, .5, 'ah'], [12, 3, 'oh'], [0, 1, '']], claps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], drum: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] };
  const RHYTHMS = [ // clap patterns (beats in one bar) + an accent shout
    { bpm: 104, reps: 4, beats: 4, claps: [0, 1, 2, 2.5, 3], drum: [0, 2], hey: 3.5 },
    { bpm: 126, reps: 3, beats: 8, claps: [0, .75, 1.5, 2, 3, 4, 4.75, 5.5, 6, 7], drum: [0, 1.5, 4, 5.5], hey: 7.5 },
  ];
  const beatsOf = tu => (tu.n ? tu.n.reduce((s, x) => s + x[1], 0) : tu.beats);
  const tuneLen = tu => beatsOf(tu) * 60 / tu.bpm * tu.reps;

  // ---------------- synth engine: builds every sound on a live or an offline context ----------------
  function Engine(ctx) {
    const sr = ctx.sampleRate, now = () => ctx.currentTime;
    // buffers: gen fills N+F samples, the tail is crossfaded into the head so loops are seamless
    function makeBuf(ch, sec, rate, gen, fade, norm) {
      const N = Math.max(2, Math.floor(rate * sec)), F = fade ? Math.floor(rate * fade) : 0, M = N + F, tmp = [];
      for (let c = 0; c < ch; c++) tmp.push(new Float32Array(M));
      gen(tmp, M, rate);
      let k = 1;
      if (norm) { let pk = 1e-9; for (const a of tmp) for (let i = 0; i < M; i++) { const v = Math.abs(a[i]); if (v > pk) pk = v; } k = norm / pk; }
      const b = ctx.createBuffer(ch, N, rate);
      for (let c = 0; c < ch; c++) {
        const d = b.getChannelData(c), a = tmp[c];
        for (let i = 0; i < N; i++) d[i] = a[i] * k;
        for (let i = 0; i < F; i++) { const w = i / F * Math.PI / 2; d[i] = (a[i] * Math.sin(w) + a[N + i] * Math.cos(w)) * k; }
      }
      return b;
    }
    const gWhite = (a, n) => { const d = a[0]; for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; };
    const gPink = (a, n) => { const d = a[0]; let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; } };
    const gBrown = (a, n) => { const d = a[0]; let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l; } };
    // hand claps: short bright noise bursts, either spread over the buffer or bunched around t0 (one crowd clap)
    function gClaps(a, n, rate, count, t0, spread) {
      const Lc = a[0], Rc = a[1];
      for (let k = 0; k < count; k++) {
        const at = t0 == null ? (Math.random() * (n - 400)) | 0 : C(((t0 + (Math.random() + Math.random() + Math.random() - 1.5) * spread) * rate) | 0, 0, n - 400);
        const len = (R(0.004, 0.012) * rate) | 0, g = R(0.25, 1), p = Math.random(), br = R(0.2, 0.75), tau = len * 0.3;
        let lp = 0;
        for (let j = 0; j < len; j++) { const w = Math.random() * 2 - 1; lp += (w - lp) * br; const s = (w - lp * 0.7) * Math.exp(-j / tau) * g; Lc[at + j] += s * (1 - p); Rc[at + j] += s * p; }
      }
    }
    // crowd babble: 16 synthetic voices chatting in syllables and phrases (pulse + breath through two formants)
    function gBabble(a, n, rate) {
      const Lc = a[0], Rc = a[1], vows = Object.keys(VOW).map(k => VOW[k]), ka = 1 - Math.exp(-1 / (0.016 * rate)), dip = 0.035 * rate;
      for (let v = 0; v < 12; v++) {
        const male = Math.random() < 0.7, base = male ? R(95, 150) : R(170, 255), fs = male ? 1 : 1.17, p = Math.random(), gl = Math.cos(p * 1.5708), gr = Math.sin(p * 1.5708);
        const r1 = Math.exp(-Math.PI * 110 / rate), r2 = Math.exp(-Math.PI * 150 / rate), q1 = r1 * r1, q2 = r2 * r2, k1 = (1 - r1) * 2, k2 = (1 - r2) * 1.4;
        let ph = Math.random(), inc = base / rate, amp = 0, tgt = 0, syl = 0, talk = Math.random() < 0.6, phrase = R(0.2, 2) * rate, c1 = 0, c2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
        for (let i = 0; i < n; i++) {
          if (--phrase <= 0) { talk = !talk; phrase = (talk ? R(0.7, 3.2) : R(0.3, 2.2)) * rate; }
          if (--syl <= 0) {
            syl = R(0.09, 0.3) * rate; tgt = talk ? R(0.3, 1) : 0; inc = base * R(0.86, 1.18) / rate;
            const w = vows[(Math.random() * vows.length) | 0];
            c1 = 2 * r1 * Math.cos(2 * Math.PI * w[0] * fs * R(0.9, 1.12) / rate); c2 = 2 * r2 * Math.cos(2 * Math.PI * w[1] * fs * R(0.9, 1.12) / rate);
          }
          amp += ((syl < dip ? tgt * 0.12 : tgt) - amp) * ka;
          ph += inc; if (ph >= 1) ph -= 1;
          const s0 = ph * 1.3 - 0.65 + (Math.random() - 0.5) * 0.7;
          const u = s0 + c1 * y1 - q1 * y2; y2 = y1; y1 = u;
          const w2 = s0 + c2 * z1 - q2 * z2; z2 = z1; z1 = w2;
          const s = (u * k1 + w2 * k2) * amp;
          Lc[i] += s * gl; Rc[i] += s * gr;
        }
      }
    }
    // open-air stadium: short bright-to-dark tail plus slap echoes off the stands
    function gIR(a, n, rate) {
      for (const d of a) {
        let lp = 0;
        for (let i = 0; i < n; i++) { const t = i / rate; lp += (Math.random() * 2 - 1 - lp) * (0.1 + 0.55 * Math.exp(-t * 2.6)); d[i] = lp * Math.exp(-t * 3.3) * Math.min(1, t / 0.006); }
        for (const e of [[0.07, 0.55], [0.12, 0.45], [0.18, 0.32], [0.25, 0.22], [0.33, 0.14], [0.42, 0.09]]) { const k = ((e[0] + R(-0.012, 0.012)) * rate) | 0; for (let j = 0; j < 120 && k + j < n; j++) d[k + j] += (Math.random() * 2 - 1) * e[1] * Math.exp(-j / 30); }
      }
    }
    const white = makeBuf(1, 2, sr, gWhite, 0.01), pink = makeBuf(1, 3, sr, gPink, 0.02), brown = makeBuf(1, 2, sr, gBrown, 0.05, 0.9);
    const CLAP = makeBuf(2, 0.3, 22050, (a, n, r) => gClaps(a, n, r, 70, 0.03, 0.03), 0, 0.9);
    let APPL = null, BABBLE = null;
    const appl = () => APPL || (APPL = makeBuf(2, 3, 22050, (a, n, r) => gClaps(a, n, r, Math.floor(n / r * 650)), 0.25, 0.9));
    const babble = () => BABBLE || (BABBLE = makeBuf(2, 4, 16000, gBabble, 0.3, 0.9));
    const re = new Float32Array(40), im = new Float32Array(40); for (let k = 1; k < 40; k++) im[k] = 1 / Math.pow(k, 1.35);
    const VOX = ctx.createPeriodicWave(re, im); // voice-like source (harmonics rolling off faster than a saw)

    // ---------- buses: sfx + crowd -> master -> safety limiter; shared stadium reverb ----------
    const out = ctx.createGain(); out.gain.value = 1;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.2;
    out.connect(lim); lim.connect(ctx.destination);
    const sfx = ctx.createGain(), crowd = ctx.createGain(); sfx.connect(out); crowd.connect(out);
    const verb = ctx.createConvolver(); verb.buffer = makeBuf(2, 2.2, sr, gIR); const vret = ctx.createGain(); vret.gain.value = 0.7; verb.connect(vret); vret.connect(out);

    function route(n, bus, pan, wet) {
      let o = n;
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = C(pan, -1, 1); n.connect(p); o = p; }
      o.connect(bus || sfx);
      if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; o.connect(w); w.connect(verb); }
    }
    function env(p, t, a, pk, h, d) {
      pk = Math.max(0.0002, pk); a = Math.max(0.0005, a);
      p.setValueAtTime(0.0001, t); p.exponentialRampToValueAtTime(pk, t + a);
      if (h > 0) p.setValueAtTime(pk, t + a + h);
      p.exponentialRampToValueAtTime(0.0001, t + a + h + d); return t + a + h + d;
    }
    function nz(t, b, type, f, q, pk, a, h, d, o) {
      o = o || {};
      const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; if (o.rate) s.playbackRate.value = o.rate;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
      if (o.f1) fl.frequency.exponentialRampToValueAtTime(o.f1, t + (o.sweep || a + h + d));
      const g = ctx.createGain(), end = env(g.gain, t, a, pk, h, d);
      s.connect(fl); fl.connect(g); route(g, o.bus, o.pan, o.wet);
      s.start(t, Math.random() * b.duration * 0.9); s.stop(end + 0.03);
    }
    function tone(t, type, f0, f1, pk, a, h, d, o) {
      o = o || {};
      const os = ctx.createOscillator(); if (type === 'vox') os.setPeriodicWave(VOX); else os.type = type;
      os.frequency.setValueAtTime(f0, t); if (f1) os.frequency.exponentialRampToValueAtTime(f1, t + (o.glide || a + h + d));
      const g = ctx.createGain(), end = env(g.gain, t, a, pk, h, d);
      os.connect(g); route(g, o.bus, o.pan, o.wet); os.start(t); os.stop(end + 0.03);
    }
    // a crowd shouting / singing one vowel: detuned voices -> 3 formant filters -> envelope (optional vowel morph + tremolo)
    function chorus(t, o) {
      const n = o.n || 8, h = o.h || 0, dur = o.a + h + o.d, sec = o.sec || 0;
      const og = ctx.createGain(); env(og.gain, t, o.a, o.pk, h, o.d);
      let last = og;
      if (o.trem) { const tg = ctx.createGain(); tg.gain.value = 0.75; const lfo = ctx.createOscillator(); lfo.frequency.value = o.trem; const lg = ctx.createGain(); lg.gain.value = 0.25; lfo.connect(lg); lg.connect(tg.gain); og.connect(tg); lfo.start(t); lfo.stop(t + dur + 0.1); last = tg; }
      if (o.bus) last.connect(o.bus); else route(last, crowd, SEC[sec].pan + R(-0.15, 0.15), o.wet == null ? 0.4 : o.wet);
      // two formant banks (lower and higher voices) so it isn't one synthetic vocal tract
      const A = VOW[o.vow || 'oo'], B = o.vow2 ? VOW[o.vow2] : null;
      const bank = sc => {
        const m = ctx.createGain(); m.gain.value = 1 / Math.sqrt(n);
        for (let k = 0; k < 3; k++) {
          const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [3, 5, 7][k]; f.frequency.setValueAtTime(A[k] * sc, t);
          if (B) f.frequency.linearRampToValueAtTime(B[k] * sc, t + dur * 0.75);
          const g = ctx.createGain(); g.gain.value = [2.2, 1.6, 0.8][k]; m.connect(f); f.connect(g); g.connect(og);
        }
        return m;
      };
      const mix = bank(1), mixHi = bank(1.17);
      const gl = o.glide || [1, 1, 1], top = t + (o.top != null ? o.top : o.a);
      for (let i = 0; i < n; i++) { // each voice: own pitch, onset and a slow wander, so it never sits as a static chord
        const os = ctx.createOscillator(); os.setPeriodicWave(VOX);
        const hi = i % 3 === 2, f = Math.exp(R(Math.log(o.lo), Math.log(o.hi))) * (hi ? 1.6 : 1), st = t + Math.random() * (o.jit || 0.08);
        os.frequency.setValueAtTime(f * gl[0], st); os.frequency.linearRampToValueAtTime(f * gl[1] * R(0.97, 1.03), top + R(0, 0.12)); os.frequency.linearRampToValueAtTime(f * gl[2] * R(0.95, 1.05), t + dur);
        os.detune.setValueAtTime(R(-25, 25), st); os.detune.linearRampToValueAtTime(R(-40, 40), st + dur * 0.4); os.detune.linearRampToValueAtTime(R(-40, 40), t + dur);
        os.connect(hi ? mixHi : mix); os.start(st); os.stop(t + dur + 0.05);
      }
      if (o.breath) { const s = ctx.createBufferSource(); s.buffer = pink; s.loop = true; const bg = ctx.createGain(); bg.gain.value = o.breath; s.connect(bg); bg.connect(mix); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05); }
      if (o.bab) { // real babble (many talkers) swept along the same pitch contour fills it out into a crowd
        const s = ctx.createBufferSource(); s.buffer = babble(); s.loop = true;
        s.playbackRate.setValueAtTime(gl[0], t); s.playbackRate.linearRampToValueAtTime(gl[1], top); s.playbackRate.linearRampToValueAtTime(gl[2], t + dur);
        const bg = ctx.createGain(); bg.gain.value = o.bab; s.connect(bg); bg.connect(mix); s.start(t, R(0, 3)); s.stop(t + dur + 0.05);
      }
    }
    function fanWhistle(t, sec, pk) {
      const f = R(1900, 3200), dur = R(0.22, 0.75), os = ctx.createOscillator();
      os.frequency.setValueAtTime(f * 0.78, t); os.frequency.exponentialRampToValueAtTime(f * R(1.04, 1.18), t + 0.06);
      if (Math.random() < 0.5) { os.frequency.exponentialRampToValueAtTime(f * 0.84, t + dur * 0.55); os.frequency.exponentialRampToValueAtTime(f * 1.08, t + dur); }
      else os.frequency.exponentialRampToValueAtTime(f * 0.72, t + dur);
      const g = ctx.createGain(); env(g.gain, t, 0.025, pk, dur * 0.5, dur * 0.5);
      os.connect(g); route(g, crowd, SEC[sec].pan + R(-0.35, 0.35), 0.5); os.start(t); os.stop(t + dur + 0.1);
    }
    function applause(t, sec, pk, a, h, d, dest) {
      const s = ctx.createBufferSource(); s.buffer = appl(); s.loop = true; s.playbackRate.value = R(0.93, 1.07);
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 350; f.Q.value = 0.5;
      const g = ctx.createGain(), end = env(g.gain, t, a, pk, h, d);
      s.connect(f); f.connect(g); if (dest) g.connect(dest); else route(g, crowd, SEC[sec].pan, 0.4);
      s.start(t, R(0, 2)); s.stop(end + 0.05);
    }
    function clapAt(t, sec, pk, dest) {
      const s = ctx.createBufferSource(); s.buffer = CLAP; s.playbackRate.value = R(0.94, 1.06);
      const g = ctx.createGain(); g.gain.value = pk; s.connect(g); if (dest) g.connect(dest); else route(g, crowd, SEC[sec].pan, 0.45); s.start(t);
    }
    function drum(t, sec, pk, dest) { // the big bass drum behind the goal
      tone(t, 'sine', 125, 50, pk, 0.003, 0, 0.42, { bus: dest || crowd, glide: 0.1, wet: dest ? 0 : 0.4 });
      nz(t, white, 'lowpass', 1400, 0.7, pk * 0.3, 0.002, 0, 0.035, { bus: dest || crowd });
    }
    function songBus(t, sec, dur, lvl) {
      const sg = ctx.createGain(); sg.gain.setValueAtTime(0.0001, t); sg.gain.exponentialRampToValueAtTime(lvl, t + 0.3);
      sg.gain.setValueAtTime(lvl, t + Math.max(0.35, dur - 0.3)); sg.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
      route(sg, crowd, SEC[sec].pan, 0.45); return sg;
    }

    // ---------- ball ----------
    // percussive layers decay ~80 dB over d, so d sets how long the body of the hit lasts (d 0.25 = -10 dB after 30 ms)
    function whoosh(t, p, pan, g) { nz(t, pink, 'bandpass', 1500 + p * 700, 1.5, (0.04 + p * 0.1) * g, 0.05, 0.03, 0.3 + p * 0.25, { pan, f1: 520, wet: 0.12 }); }
    function kick(power, kind, pan, g) {
      const t = now() + 0.004, p = C(power, 0.03, 1), o = { pan, wet: 0.12 }, ow = { pan, wet: 0.2 };
      switch (kind) {
        case 'touch': tone(t, 'sine', 170, 95, (0.15 + 0.3 * p) * g, 0.001, 0, 0.09, o); nz(t, white, 'bandpass', 1700, 1.3, 0.12 * g, 0.0006, 0, 0.02, o); return;
        case 'bounce': tone(t, 'sine', 95 + p * 50, 55, (0.08 + p * 0.45) * g, 0.002, 0, 0.16, o); nz(t, pink, 'lowpass', 500 + p * 700, 0.7, (0.04 + p * 0.2) * g, 0.002, 0, 0.08, o); return;
        case 'chest': tone(t, 'sine', 120, 70, (0.2 + p * 0.4) * g, 0.003, 0, 0.2, o); nz(t, pink, 'lowpass', 420, 0.8, (0.18 + p * 0.3) * g, 0.003, 0, 0.15, o); return;
        case 'catch': nz(t, white, 'bandpass', 1350, 0.9, 0.5 * g, 0.001, 0, 0.07, ow); tone(t, 'sine', 140, 75, 0.35 * g, 0.002, 0, 0.18, o); nz(t, pink, 'lowpass', 600, 0.7, 0.2 * g, 0.002, 0, 0.12, o); return;
        case 'throw': case 'gkthrow': nz(t, white, 'bandpass', 900, 0.8, 0.35 * g, 0.002, 0, 0.06, o); nz(t + 0.02, pink, 'bandpass', 750, 1.2, 0.3 * g, 0.06, 0, 0.3, { pan, f1: 420 }); return;
        case 'header': nz(t, white, 'bandpass', 620 + p * 260, 1.4, (0.35 + p * 0.45) * g, 0.001, 0, 0.09, ow); tone(t, 'sine', 210 + p * 60, 120, (0.3 + p * 0.4) * g, 0.002, 0, 0.16, o); if (p > 0.45) whoosh(t + 0.03, p * 0.6, pan, g); return;
        case 'shot':
          tone(t, 'sine', 160 + p * 70, 48, (0.45 + p * 0.4) * g, 0.0015, 0, 0.24 + p * 0.1, { pan, wet: 0.22, glide: 0.09 });
          nz(t, white, 'bandpass', 2300 + p * 1400, 1.1, (0.2 + p * 0.45) * g, 0.0008, 0, 0.05 + p * 0.02, { pan, wet: 0.25 });
          nz(t, white, 'highpass', 5200, 0.7, (0.06 + p * 0.15) * g, 0.0005, 0, 0.02, o);
          if (p > 0.3) whoosh(t + 0.04, p, pan, g); return;
        case 'lob': case 'cross': case 'long': case 'clear':
          tone(t, 'sine', 140 + p * 50, 52, (0.35 + p * 0.4) * g, 0.002, 0, 0.26, { pan, wet: 0.18, glide: 0.09 });
          nz(t, white, 'bandpass', 1500 + p * 700, 1, (0.12 + p * 0.3) * g, 0.001, 0, 0.05, ow);
          if (p > 0.45) whoosh(t + 0.05, p * 0.6, pan, g); return;
        default: // ground pass, through ball, blocks and knocks
          tone(t, 'sine', 135 + p * 60, 62, (0.25 + p * 0.5) * g, 0.0015, 0, 0.17 + p * 0.06, { pan, wet: 0.12, glide: 0.06 });
          nz(t, white, 'bandpass', 1300 + p * 900, 1.2, (0.1 + p * 0.33) * g, 0.0008, 0, 0.035 + p * 0.015, { pan, wet: 0.15 });
      }
    }
    function post(power, pan, g) { // ball crack + ringing aluminium (inharmonic partials, slight beating)
      const t = now() + 0.003, p = C(power, 0.15, 1), f0 = R(390, 430);
      nz(t, white, 'bandpass', 2500, 0.9, 0.4 * p * g, 0.0006, 0, 0.04, { pan, wet: 0.3 });
      tone(t, 'sine', 150, 70, 0.35 * p * g, 0.001, 0, 0.15, { pan });
      for (const [m, a, d] of [[1, 1, 1.3], [2.76, 0.5, 0.85], [5.4, 0.28, 0.5], [8.93, 0.16, 0.3], [13.3, 0.08, 0.18]]) {
        tone(t, 'sine', f0 * m, 0, 0.22 * p * a * g, 0.0008, 0, d * (0.55 + 0.6 * p), { pan, wet: 0.35 });
        tone(t, 'sine', f0 * m * 1.0045, 0, 0.08 * p * a * g, 0.0008, 0, d * 0.7, { pan });
      }
    }
    function net(power, pan, g) { // thud into the mesh, cords snapping taut, swish
      const t = now() + 0.003, p = C(power, 0.1, 1);
      nz(t, pink, 'lowpass', 650, 0.7, (0.2 + p * 0.3) * g, 0.003, 0, 0.18, { pan });
      for (let i = 0; i < 4; i++) nz(t + i * R(0.02, 0.05), white, 'bandpass', R(3200, 6200), 1, (0.08 + p * 0.14) * (1 - i * 0.18) * g, 0.003, 0, R(0.08, 0.16), { pan, wet: 0.12 });
      nz(t + 0.01, white, 'highpass', 2400, 0.6, (0.06 + p * 0.12) * g, 0.03, 0.06, 0.32, { pan, wet: 0.2, f1: 4200 });
    }
    function skid(pan, g) { const t = now() + 0.02; nz(t, pink, 'bandpass', 1800, 0.8, 0.16 * g, 0.04, 0.25, 0.35, { pan, f1: 650, wet: 0.08 }); nz(t, white, 'highpass', 3600, 0.6, 0.06 * g, 0.03, 0.2, 0.3, { pan }); }
    function thud(pan, g, dl) { const t = now() + (dl || 0); tone(t, 'sine', 95, 50, 0.35 * g, 0.004, 0, 0.25, { pan, wet: 0.1 }); nz(t, pink, 'lowpass', 380, 0.8, 0.3 * g, 0.004, 0, 0.2, { pan }); nz(t + 0.01, pink, 'bandpass', 1500, 0.9, 0.06 * g, 0.02, 0.05, 0.2, { pan }); }
    function dive(pan, g) { nz(now() + 0.05, pink, 'bandpass', 900, 1.1, 0.08 * g, 0.08, 0.05, 0.25, { pan, f1: 500 }); thud(pan, g * 0.85, 0.55); }

    // ---------- referee ----------
    const BLASTS = { short: [[0.17, 0.75]], kickoff: [[0.5, 0.9]], go: [[0.26, 0.8]], foul: [[0.34, 1]], hard: [[0.1, 0.85], [0.42, 1.05]], penalty: [[0.14, 0.95], [0.9, 1.1]], half: [[0.42, 0.9], [0.95, 1]], full: [[0.34, 0.95], [0.34, 0.95], [1.25, 1.05]] };
    function blast(t, len, loud, pan) { // pea whistle: ~3 kHz tone, the pea flutters it (FM + AM), breath noise, stand echo
      const f = R(2850, 3100), og = ctx.createGain(), pk = 0.12 * loud, sw = len > 0.3 ? 1.12 : 1;
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(pk, t + 0.02);
      if (sw > 1) og.gain.linearRampToValueAtTime(pk * sw, t + len * 0.7);
      og.gain.setValueAtTime(pk * sw, t + len - 0.02); og.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.035);
      route(og, sfx, pan, 0.6);
      const am = ctx.createGain(); am.gain.value = 0.72; am.connect(og);
      const o1 = ctx.createOscillator(); o1.frequency.setValueAtTime(f * 0.95, t); o1.frequency.exponentialRampToValueAtTime(f, t + 0.045);
      const o2 = ctx.createOscillator(); o2.frequency.setValueAtTime(f * 1.9, t); o2.frequency.exponentialRampToValueAtTime(f * 2, t + 0.045);
      const g2 = ctx.createGain(); g2.gain.value = 0.1;
      const pea = ctx.createOscillator(); pea.frequency.value = R(23, 33);
      const d1 = ctx.createGain(); d1.gain.value = f * 0.04; const d2 = ctx.createGain(); d2.gain.value = f * 0.08; const da = ctx.createGain(); da.gain.value = 0.28;
      pea.connect(d1); d1.connect(o1.frequency); pea.connect(d2); d2.connect(o2.frequency); pea.connect(da); da.connect(am.gain);
      o1.connect(am); o2.connect(g2); g2.connect(am);
      const s = ctx.createBufferSource(); s.buffer = white; s.loop = true; const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f; bf.Q.value = 2.5;
      const bg = ctx.createGain(); bg.gain.value = 0.22; s.connect(bf); bf.connect(bg); bg.connect(og);
      const end = t + len + 0.06;
      for (const n of [o1, o2, pea]) { n.start(t); n.stop(end); }
      s.start(t, Math.random()); s.stop(end);
    }
    function whistle(kind, pan) { let t = now() + 0.03; for (const [len, loud] of BLASTS[kind] || BLASTS.short) { const L = len * R(0.9, 1.1); blast(t, L, loud, pan); t += L + R(0.11, 0.17); } }

    // ---------- crowd one-shots (sec 0 = home end, 1 = away end; size ~0..1) ----------
    const Z = (sec, size) => SEC[sec].size * size;
    function ooh(sec, size) { // "ooooOH" as a chance flashes past
      const t = now() + 0.04, z = Z(sec, size), o = 1 - sec;
      chorus(t, { n: 16, lo: 110, hi: 260, vow: 'oo', vow2: 'oh', a: 0.3, h: 0.3, d: 1.15, pk: 0.18 * z, glide: [0.9, 1.3, 0.78], top: 0.38, sec, breath: 0.4, jit: 0.14, bab: 1.2 });
      nz(t, pink, 'bandpass', 650, 0.9, 0.06 * z, 0.28, 0.25, 1.0, { bus: crowd, pan: SEC[sec].pan, wet: 0.4, f1: 480 });
      chorus(t + 0.08, { n: 6, lo: 110, hi: 260, vow: 'oh', a: 0.25, h: 0.15, d: 0.8, pk: 0.09 * Z(o, size), glide: [1, 1.15, 0.85], sec: o, breath: 0.3 });
      applause(t + 0.9, sec, 0.16 * z, 0.3, 0.4, 1.4);
    }
    function groan(sec, size) { chorus(now() + 0.05, { n: 12, lo: 100, hi: 220, vow: 'aw', vow2: 'uh', a: 0.18, h: 0.25, d: 1.1, pk: 0.22 * Z(sec, size), glide: [1.12, 1.02, 0.78], top: 0.2, sec, breath: 0.35, jit: 0.12, bab: 1 }); }
    function cheer(sec, size) {
      const t = now() + 0.04, z = Z(sec, size);
      chorus(t, { n: 12, lo: 130, hi: 330, vow: 'ah', vow2: 'eh', a: 0.1, h: 0.35, d: 1.1, pk: 0.21 * z, glide: [0.92, 1.25, 1.02], top: 0.15, sec, breath: 0.45, jit: 0.12, bab: 1.2 });
      nz(t, pink, 'bandpass', 1000, 0.7, 0.1 * z, 0.1, 0.3, 1.0, { bus: crowd, pan: SEC[sec].pan, wet: 0.4 });
      applause(t + 0.25, sec, 0.22 * z, 0.25, 0.8, 1.8);
      for (let i = 0; i < 1 + size * 2; i++) fanWhistle(t + R(0.05, 0.9), sec, R(0.02, 0.05) * z);
    }
    function roar(sec, size) { // a goal: noise swell, shouting voices, screams, whistles, applause, the drum
      const t = now() + 0.02, z = Z(sec, size);
      nz(t, pink, 'bandpass', 600, 0.55, 0.42 * z, 0.22, 1.6, 5, { bus: crowd, pan: SEC[sec].pan, wet: 0.5, f1: 1300, sweep: 0.5 });
      nz(t, brown, 'lowpass', 420, 0.7, 0.3 * z, 0.3, 1.2, 4.5, { bus: crowd, pan: SEC[sec].pan, wet: 0.4 });
      chorus(t + 0.05, { n: 18, lo: 140, hi: 360, vow: 'ah', vow2: 'eh', a: 0.28, h: 1.3, d: 3.2, pk: 0.38 * z, glide: [0.85, 1.35, 1.05], top: 0.5, sec, breath: 0.5, jit: 0.18, bab: 1.4 });
      chorus(t + 0.15, { n: 6, lo: 300, hi: 640, vow: 'eh', vow2: 'ee', a: 0.3, h: 0.9, d: 2.4, pk: 0.16 * z, glide: [0.9, 1.25, 1.0], sec, breath: 0.3 });
      applause(t + 0.6, sec, 0.32 * z, 1.0, 3.0, 4.0);
      for (let i = 0; i < 3 + size * 6; i++) fanWhistle(t + R(0.2, 3.5), sec, R(0.025, 0.06) * z);
      if (size > 0.5) { let dt = 1.2; for (let i = 0; i < 12; i++) { drum(t + dt, sec, 0.38 * z); dt += Math.max(0.2, 0.42 - i * 0.03); } }
    }
    function jeer(sec, size) { // boos with a waver, plus derisive whistles
      const t = now() + 0.12, z = Z(sec, size);
      chorus(t, { n: 14, lo: 88, hi: 175, vow: 'oo', a: 0.35, h: R(0.6, 1.1), d: 0.9, pk: 0.22 * z, glide: [0.96, 1.04, 0.9], top: 0.4, sec, breath: 0.3, jit: 0.3, trem: R(4.5, 6), bab: 0.8 });
      for (let i = 0; i < 2 + size * 4; i++) fanWhistle(t + R(0, 1.4), sec, R(0.03, 0.07) * z);
    }
    function applaud(sec, size) { applause(now() + 0.05, sec, 0.45 * Z(sec, size), 0.25, 0.5 + size, 1.6 + size); }
    function appreciate(sec, size) { const t = now() + 0.08; chorus(t, { n: 7, lo: 120, hi: 300, vow: 'oh', a: 0.15, h: 0.15, d: 0.6, pk: 0.18 * Z(sec, size), glide: [0.95, 1.18, 1.0], sec, breath: 0.3 }); applause(t + 0.3, sec, 0.2 * Z(sec, size), 0.2, 0.3, 1.0); }
    function whistles(sec, size) { const t = now(); for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) fanWhistle(t + R(0, 0.9), sec, R(0.03, 0.06) * Z(sec, size)); }

    // ---------- terrace songs (all original) ----------
    function song(t, sec, tune, size) {
      const beat = 60 / tune.bpm, base = tune.base * (sec ? 1.06 : 1) * R(0.98, 1.02), bar = beatsOf(tune), dur = bar * beat * tune.reps;
      const sg = songBus(t, sec, dur, 0.09 * Z(sec, size));
      const vo = ctx.createGain(); vo.gain.value = 0; vo.connect(sg);
      const mix = ctx.createGain(); mix.gain.value = 1 / 3;
      const fl = [0, 1, 2].map(k => { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [3, 5, 7][k]; f.frequency.value = VOW.oh[k]; const g = ctx.createGain(); g.gain.value = [2.2, 1.6, 0.8][k]; mix.connect(f); f.connect(g); g.connect(vo); return f; });
      const voices = [];
      for (let i = 0; i < 9; i++) { const os = ctx.createOscillator(); os.setPeriodicWave(VOX); os.detune.value = R(-22, 22); os.frequency.value = base; os.connect(mix); os.start(t); os.stop(t + dur + 0.7); voices.push({ os, oct: i < 2 ? 2 : 1, j: R(0, 0.05) }); }
      let tn = t;
      for (let r = 0; r < tune.reps; r++) for (const [semi, len, vw] of tune.n) {
        const L = len * beat;
        if (vw) {
          const f = base * Math.pow(2, semi / 12);
          for (const v of voices) v.os.frequency.setTargetAtTime(f * v.oct, tn + v.j, 0.018);
          vo.gain.setTargetAtTime(1, tn, 0.025); vo.gain.setTargetAtTime(0.3, tn + Math.max(0.06, L - 0.09), 0.03);
          fl.forEach((F, k) => F.frequency.setTargetAtTime(VOW[vw][k], tn, 0.03));
        } else vo.gain.setTargetAtTime(0, tn, 0.04);
        tn += L;
      }
      for (let r = 0; r < tune.reps; r++) { const t0 = t + r * bar * beat; for (const c of tune.claps) clapAt(t0 + c * beat, sec, 0.7, sg); for (const d of tune.drum) drum(t0 + d * beat, sec, 0.55, sg); }
      return { g: sg, dur: dur + 0.6 };
    }
    function rhythm(t, sec, rh, size) {
      const beat = 60 / rh.bpm, dur = rh.beats * beat * rh.reps, sg = songBus(t, sec, dur, 0.2 * Z(sec, size));
      for (let r = 0; r < rh.reps; r++) {
        const t0 = t + r * rh.beats * beat;
        for (const c of rh.claps) clapAt(t0 + c * beat, sec, 0.8, sg);
        for (const d of rh.drum) drum(t0 + d * beat, sec, 0.55, sg);
        if (rh.hey != null) chorus(t0 + rh.hey * beat, { n: 8, lo: 120, hi: 300, vow: 'eh', vow2: 'ah', a: 0.03, h: 0.08, d: 0.22, pk: 0.7, glide: [1.05, 1.1, 0.9], sec, jit: 0.04, bus: sg });
      }
      return { g: sg, dur: dur + 0.6 };
    }
    function slowClap(t, sec, size) { // slow claps that speed up into applause and a cheer
      let tt = t, gap = 1.1, k = 0; const sg = songBus(t, sec, 10, 0.25 * Z(sec, size));
      while (gap > 0.17 && k < 40) { clapAt(tt, sec, 0.55 + k * 0.03, sg); tt += gap; gap *= 0.87; k++; }
      applause(tt, sec, 0.5, 0.3, 1.0, 1.5, sg);
      chorus(tt, { n: 9, lo: 130, hi: 360, vow: 'ah', vow2: 'eh', a: 0.1, h: 0.4, d: 1.0, pk: 0.6, glide: [0.92, 1.2, 1.0], sec, breath: 0.4, bus: sg });
      return { g: sg, dur: tt - t + 3 };
    }
    function build(t, sec, size) { // corner / free kick: claps getting quicker
      const sg = songBus(t, sec, 3, 0.4 * Z(sec, size)); let tt = t, gap = 0.62;
      for (let i = 0; i < 6; i++) { clapAt(tt, sec, 0.55 + i * 0.08, sg); tt += gap; gap *= 0.82; }
      return { g: sg, dur: tt - t + 0.6 };
    }

    // ---------- continuous crowd: per end a babble bed, an excitement layer (faster babble) and a roar layer ----------
    let layers = null;
    function startCrowd() {
      if (layers) return;
      const bab = babble();
      layers = SEC.map((S, i) => {
        let pn = crowd;
        if (ctx.createStereoPanner) { pn = ctx.createStereoPanner(); pn.pan.value = S.pan; pn.connect(crowd); }
        const send = ctx.createGain(); send.gain.value = 0.3; pn.connect(send); send.connect(verb);
        const mk = (b, rate, type, f, q) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(pn); s.start(now() + 0.05, R(0, b.duration * 0.9)); return { g, f: fl }; };
        return { bed: mk(bab, i ? 1.04 : 0.97, 'lowpass', 1500, 0.5), ex: mk(bab, i ? 1.26 : 1.2, 'bandpass', 950, 0.4), ro: mk(pink, i ? 1.05 : 1, 'bandpass', 800, 0.55) };
      });
    }
    function setCrowd(i, bed, ex, ro, bright) {
      const l = layers && layers[i]; if (!l) return; const t = now();
      l.bed.g.gain.setTargetAtTime(bed, t, 0.25); l.ex.g.gain.setTargetAtTime(ex, t, 0.18); l.ro.g.gain.setTargetAtTime(ro, t, 0.18);
      l.ex.f.frequency.setTargetAtTime(800 + 700 * bright, t, 0.3); l.ro.f.frequency.setTargetAtTime(650 + 900 * bright, t, 0.3);
    }
    const crowdBus = v => crowd.gain.setTargetAtTime(v, now(), 0.3);
    const master = v => out.gain.setTargetAtTime(v, now(), 0.05);
    return { out, kick, post, net, skid, thud, dive, whistle, ooh, groan, cheer, roar, jeer, applaud, appreciate, whistles, song, rhythm, slowClap, build, startCrowd, setCrowd, crowdBus, master };
  }

  // ---------------- the live game sound ----------------
  let ctx = null, E = null, muted = false, vol = 0.8, debug = false, V = null;
  const trace = [], counts = {};
  const fresh = () => ({ match: null, phase: '', shot: null, lastShot: null, lastShotT: -9, holder: null, scores: [0, 0], koWh: false, setObj: null, setWh: false, chantT: R(8, 14), song: null, songQ: [], clock: 0, ex: [0.05, 0.05], roar: [0, 0], rise: [0, 0], hush: 0, lateT: 2, penT: 0, oohT: -9, crowdT: 0, touchO: null, touchK: 0, prevSt: new WeakMap() });
  let S = fresh();
  function tr(ev, v) {
    counts[ev] = (counts[ev] || 0) + 1;
    trace.push((typeof G !== 'undefined' && G && G.t != null ? G.t.toFixed(2) : '-') + ' ' + ev + (v != null ? ' ' + (typeof v === 'number' ? v.toFixed(2) : v) : ''));
    if (trace.length > 80) trace.shift();
  }
  const live = () => !!E && !muted && ctx.state !== 'closed' && (ctx.state === 'running' || debug);
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); E = Engine(ctx); E.out.gain.value = muted ? 0 : vol; } catch (e) { ctx = null; E = null; return; }
    // a hidden tab stops the frame loop, so the crowd would hang at whatever level it had: fade it out until we're back
    document.addEventListener('visibilitychange', () => { if (E) E.master(document.hidden || muted ? 0 : vol); });
  }
  function where(x, y, z) { // [stereo pan, distance gain] of a point as seen by the match camera
    const c = typeof World !== 'undefined' && World && World.cam; if (!c || typeof THREE === 'undefined') return [0, 1];
    V = V || new THREE.Vector3(); V.set(x, y || 0, z);
    const d = V.distanceTo(c.position); V.project(c);
    return [V.z < 1 ? C(V.x * 0.75, -0.85, 0.85) : 0, C(1.3 - d / 110, 0.45, 1)];
  }
  const atBall = () => (G && G.ball ? where(G.ball.x, G.ball.y, G.ball.z) : [0, 1]);
  const shooterTeam = () => { const b = G.ball, s = b.shot || S.lastShot; if (G.so) return G.so.turn; if (s && s.from) return s.from.team; if (b.last) return b.last.isGK ? 1 - b.last.team : b.last.team; return 0; };
  function react(kind, sec, size) { if (sec !== 0 && sec !== 1) return; tr('crowd:' + kind, sec); if (live()) E[kind](sec, size); }

  // ---------- hooks called by the sim ----------
  function kick(power = 0.5, kind) {
    let p = power;
    if (kind === 'bounce' && G && G.ball) p = C(Math.abs(G.ball.vy) / 5, 0.04, 1); // bounce height = how hard it landed
    tr('kick:' + (kind || 'knock'), p);
    if (!live()) return;
    const [pan, g] = atBall(); E.kick(p, kind, pan, g);
  }
  function whistle(type = 0) {
    let kind = typeof type === 'string' ? type : ['short', 'foul', 'half', 'full'][type] || 'short';
    const pd = G && G.pending;
    if (type === 0 && G) { // the sim's short whistle means different things by phase
      if (G.phase === 'kickoff') kind = 'kickoff';
      else if (G.phase === 'set') kind = 'go';
      else if (pd && G.phase === 'dead' && (pd.type === 'throw' || pd.type === 'goalkick' || pd.type === 'corner')) { tr('whistle:none', pd.type); return; } // refs don't blow for the ball going out
    }
    if (type === 1 && pd) kind = pd.type === 'penalty' ? 'penalty' : pd.hard ? 'hard' : 'foul';
    tr('whistle:' + kind);
    if (live()) E.whistle(kind, R(-0.25, 0.25));
  }
  function goal(big) {
    if (!G || !G.teams) return;
    let k = G.so ? G.so.turn : G.training ? 0 : -1;
    if (k < 0) { for (let i = 0; i < 2; i++) if (G.teams[i].score > S.scores[i]) k = i; if (k < 0) k = G.concede != null ? 1 - G.concede : 0; }
    tr('goal', k); stopSong();
    S.roar[k] = G.training ? 0.3 : 1; S.rise[k] = 0;
    if (!G.training && !G.so) S.songQ.push({ at: S.clock + 5.5, sec: k, name: 'goal' });
    if (!live()) return;
    const size = G.training ? 0.35 : G.so ? 0.85 : big === false && G.human >= 0 && k === G.human ? 0.9 : 1;
    E.roar(k, size);
    if (!G.training) E.groan(1 - k, 0.9);
  }
  function ooh() {
    const sec = shooterTeam();
    if (S.clock - S.oohT < 1.2) return; S.oohT = S.clock;
    tr('ooh', sec); stopSong(); S.rise[sec] = Math.max(S.rise[sec], 0.5);
    if (live()) E.ooh(sec, 1);
  }
  function post(power = 0.6) { tr('post', power); if (live()) { const [pan, g] = atBall(); E.post(power, pan, g); } ooh(); }
  function net(power = 0.5) { tr('net', power); if (live()) { const [pan, g] = atBall(); E.net(power, pan, g); } }
  // crowd reactions to what the commentary announces (Comm.say passes every event here)
  function onEvent(key, d) {
    if (typeof G === 'undefined' || !G || !G.teams || G.teams.length < 2 || !G.ball) return;
    const b = G.ball, pd = G.pending, tIdx = d && d.team ? G.teams.findIndex(t => t.def.name === d.team) : -1;
    switch (key) {
      case 'foul': if (pd) react('jeer', pd.team, pd.hard ? 0.9 : 0.55); break; // the fouled side boos
      case 'pen': if (pd) { react('cheer', pd.team, 0.9); react('jeer', 1 - pd.team, 0.8); } break;
      case 'yellow': case 'red': { const ft = tIdx >= 0 ? tIdx : pd && pd.by ? pd.by.team : -1; if (ft >= 0) { react('cheer', 1 - ft, key === 'red' ? 0.9 : 0.45); react('jeer', ft, key === 'red' ? 0.85 : 0.4); } break; }
      case 'corner': if (pd) { react('cheer', pd.team, 0.35); S.songQ.push({ at: S.clock + 0.7, sec: pd.team, name: 'build' }); } break;
      case 'save': case 'bigSave': { const s = b.shot || S.lastShot, kt = s && s.from ? 1 - s.from.team : -1; react('applaud', kt, key === 'bigSave' ? 0.9 : 0.5); if (key === 'bigSave') react('cheer', kt, 0.45); break; }
      case 'tackle': { const p = b.owner || b.last; if (p) react('applaud', p.team, 0.3); break; }
      case 'skill': { const p = b.owner || b.last; if (p) react('appreciate', p.team, 0.6); break; }
      case 'wide': case 'over': { const s = b.shot || S.lastShot; if (s && s.from && S.clock - S.oohT > 1) react('groan', s.from.team, 0.6); break; }
      case 'kickoff': case 'kickoff2': react('cheer', 0, 0.8); react('cheer', 1, 0.8); break;
      case 'half': case 'full': {
        const df = G.teams[0].score - G.teams[1].score, full = key === 'full';
        if (df > 0) { react('cheer', 0, full ? 1 : 0.6); react('applaud', 0, 1); react('groan', 1, 0.5); if (full) S.songQ.push({ at: S.clock + 2.5, sec: 0, name: 'goal' }); }
        else if (df < 0) { react('jeer', 0, full ? 0.9 : 0.55); react('cheer', 1, full ? 1 : 0.6); react('applaud', 1, 0.8); }
        else { react('applaud', 0, 0.7); react('applaud', 1, 0.6); if (full) react('jeer', 0, 0.3); }
        break;
      }
    }
  }
  function startSong(sec, name) {
    stopSong();
    const tu = name === 'goal' ? GOAL_SONG : name[0] === 't' ? TUNES[+name[1]] : name[0] === 'r' ? RHYTHMS[+name[1]] : null;
    tr('song:' + name, sec);
    S.song = { g: null, until: S.clock + (tu ? tuneLen(tu) + 0.6 : name === 'slow' ? 10 : 3.5), name, sec };
    if (!live()) return;
    const t = ctx.currentTime + 0.08, size = name === 'goal' ? 1 : 0.8;
    const r = name === 'goal' || name[0] === 't' ? E.song(t, sec, tu, size) : name[0] === 'r' ? E.rhythm(t, sec, tu, size) : name === 'slow' ? E.slowClap(t, sec, size) : E.build(t, sec, size);
    S.song.g = r.g; S.song.until = S.clock + r.dur;
  }
  function stopSong() {
    if (!S.song) return; const g = S.song.g; S.song = null; tr('song:stop');
    if (g && ctx) { const t = ctx.currentTime, p = g.gain; if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); } p.setTargetAtTime(0, t, 0.15); }
  }
  function body(p, s) { // slides, falls, dives
    const kind = s === 'slide' ? 'skid' : s === 'fall' ? 'thud' : s === 'dive' ? 'dive' : null; if (!kind) return;
    tr('body:' + kind); if (!live()) return;
    const [pan, g] = where(p.x, 0, p.z);
    if (kind === 'thud') E.thud(pan, g, 0.25); else E[kind](pan, g);
  }

  // ---------- per frame: watch the match, drive the crowd ----------
  function update(dt) {
    if (typeof G === 'undefined' || !G || !G.ball || !G.teams || G.teams.length < 2) return;
    dt = Math.min(0.1, dt || 0); S.clock += dt;
    if (G.goals !== S.match) { if (S.song) stopSong(); const c = S.clock; S = fresh(); S.clock = c; S.match = G.goals; S.phase = G.phase; }
    if (E) E.startCrowd();
    const b = G.ball, ph = G.phase;
    if (ph !== S.phase) {
      S.phase = ph; tr('phase:' + ph);
      if (ph === 'soEnd' && G.so && G.so.winner >= 0) { const w = G.so.winner; react('roar', w, 0.9); react('groan', 1 - w, 0.8); S.songQ.push({ at: S.clock + 4, sec: w, name: 'goal' }); }
    }
    // shots: the crowd draws breath as it's struck; keeper claims get a hand
    if (b.shot && b.shot !== S.shot) {
      S.shot = S.lastShot = b.shot; S.lastShotT = S.clock; const k = b.shot.from.team;
      tr('shot', k); stopSong(); S.rise[k] = Math.max(S.rise[k], b.shot.on ? 0.9 : 0.55); S.rise[1 - k] = Math.max(S.rise[1 - k], 0.25);
    } else if (!b.shot) S.shot = null;
    if (b.holder !== S.holder) { const h = b.holder; if (h && h.isGK && S.lastShot && S.lastShot.from.team !== h.team && S.clock - S.lastShotT < 3) react('applaud', h.team, 0.45); S.holder = h; }
    // penalties: the stadium hushes, the defending end whistles to put the taker off (the sim blows the restarts)
    if (ph === 'set' && G.set) {
      if (G.set !== S.setObj) { S.setObj = G.set; if (G.set.type === 'penalty') { S.hush = 1; S.penT = 0.4; stopSong(); } }
      const ty = G.set.type;
      if (S.hush > 0.5 && ty === 'penalty' && (S.penT -= dt) <= 0) { S.penT = R(0.8, 1.6); react('whistles', 1 - G.set.team, 0.5); } // try to put the taker off
    } else S.hush = Math.max(0, S.hush - dt * 2);
    // bodies on the grass + close-control taps
    for (const p of G.players) { const s = p.state, was = S.prevSt.get(p); if (s !== was) { S.prevSt.set(p, s); if (was !== undefined && !p.off) body(p, s); } }
    const o = b.owner;
    if (o && ph === 'play') {
      const k = Math.floor((o.touchPh - Math.PI / 2) / (Math.PI * 2)), sp = Math.hypot(o.vx, o.vz);
      if (S.touchO === o && k > S.touchK && sp > 1.5) { counts.touch = (counts.touch || 0) + 1; if (live()) { const [pan, g] = atBall(); E.kick(0.1 + sp * 0.02, 'touch', pan, g); } }
      S.touchO = o; S.touchK = k;
    } else S.touchO = null;
    S.scores[0] = G.teams[0].score; S.scores[1] = G.teams[1].score;
    // late on: the leading side whistles for full time while the other team has the ball
    if (G.half === 2 && G.clock > G.halfLen * 0.93 && ph === 'play' && !G.so) {
      const df = G.teams[0].score - G.teams[1].score;
      if (df !== 0) { const lead = df > 0 ? 0 : 1; if (o && o.team !== lead && (S.lateT -= dt) <= 0) { S.lateT = R(1.2, 3); react('whistles', lead, 0.6); } }
    }
    // songs: queued (goal song, corner claps) and spontaneous ones in calm spells
    for (let i = 0; i < S.songQ.length; i++) if (S.songQ[i].at <= S.clock) { const q = S.songQ.splice(i--, 1)[0]; startSong(q.sec, q.name); }
    if (S.song && S.clock > S.song.until) S.song = null;
    const calm = (ph === 'play' || ph === 'dead' || ph === 'set') && S.ex[0] < 0.32 && S.ex[1] < 0.32 && S.hush < 0.1 && !G.training && !G.so && S.roar[0] < 0.1 && S.roar[1] < 0.1;
    if (calm && !S.song && (S.chantT -= dt) <= 0) {
      S.chantT = R(12, 26);
      const df = G.teams[0].score - G.teams[1].score, sec = Math.random() < (df < -1 ? 0.35 : df > 1 ? 0.85 : 0.68) ? 0 : 1;
      const behind = sec === 0 ? df < 0 : df > 0, late = G.half === 2 && G.clock > G.halfLen * 0.75, r = Math.random();
      startSong(sec, behind && late && r < 0.4 ? 'slow' : r < 0.45 ? 't' + Math.floor(Math.random() * TUNES.length) : r < 0.88 ? 'r' + Math.floor(Math.random() * RHYTHMS.length) : 'slow');
    }
    if ((S.crowdT -= dt) <= 0) { crowdModel(Math.max(dt, 1 / 15 - S.crowdT)); S.crowdT = 1 / 15; }
  }
  // excitement per end: how close the ball is to the goal that end's team attacks, and who has it
  function crowdModel(dt) {
    const b = G.ball, P = G.P, ph = G.phase, play = ph === 'play';
    const tense = G.half === 2 && G.clock > G.halfLen * 0.8 && Math.abs(G.teams[0].score - G.teams[1].score) <= 1 ? 1.25 : 1;
    for (let k = 0; k < 2; k++) {
      const T = G.teams[k], d = Math.hypot(T.dir * P.L / 2 - b.x, b.z * 0.7);
      let dg = C((36 - d) / 26, 0, 1); dg = dg * dg * (3 - 2 * dg);
      const own = b.owner ? (b.owner.team === k ? 1 : 0.15) : b.holder ? (b.holder.team === k ? 0.3 : 0) : b.last && b.last.team === k ? 0.85 : 0.5;
      let tgt = 0.05 + (play ? dg * own * 0.75 * tense : 0);
      if (ph === 'set' && G.set && G.set.team === k) tgt = Math.max(tgt, G.set.type === 'corner' ? 0.45 : G.set.type === 'free' && G.set.wall ? 0.4 : G.set.type === 'penalty' ? 0.25 : 0.05);
      if (ph === 'goal' || ph === 'replay') tgt = S.roar[k] > 0.2 ? 0.9 : 0.04;
      if (ph === 'intro') tgt = 0.3;
      S.ex[k] += (tgt - S.ex[k]) * Math.min(1, dt * (tgt > S.ex[k] ? 2.4 : 0.7));
      S.roar[k] = Math.max(0, S.roar[k] - dt * 0.14); S.rise[k] = Math.max(0, S.rise[k] - dt * 0.6);
    }
    if (!E) return;
    const mul = (ph === 'paused' ? 0.25 : ph === 'half' || ph === 'full' ? 0.6 : ph === 'boot' ? 0 : 1) * (G.demo ? 0.5 : 1) * (G.training ? 0.35 : 1);
    E.crowdBus(mul);
    for (let k = 0; k < 2; k++) {
      const z = SEC[k].size, ex = S.ex[k], nerv = S.ex[1 - k] * 0.25, ro = S.roar[k], ri = S.rise[k], hu = S.hush;
      E.setCrowd(k, z * (0.08 + 0.04 * ex + 0.04 * nerv) * (1 - 0.65 * hu), z * (0.015 + 0.7 * ex * ex + 0.35 * ri + 0.45 * ro) * (1 - 0.6 * hu), z * (0.008 + 0.22 * ex + 0.18 * ri + 0.36 * ro), C(ex + ro + ri * 0.5, 0, 1));
    }
  }

  // ---------- offline check: render one effect to memory (never audible) and measure it ----------
  function measure(buf) {
    const L = buf.getChannelData(0), Rc = buf.getChannelData(1), n = L.length, rate = buf.sampleRate, win = Math.floor(rate * 0.05), envd = [];
    let pk = 0, sum = 0, clip = 0, zc = 0, prev = 0;
    for (let i = 0; i < n; i++) { const v = (L[i] + Rc[i]) * 0.5, a = Math.max(Math.abs(L[i]), Math.abs(Rc[i])); if (a > pk) pk = a; if (a > 0.99) clip++; sum += v * v; if ((v > 0) !== (prev > 0)) zc++; prev = v; }
    for (let i = 0; i < n; i += win) { let s = 0; const e = Math.min(n, i + win); for (let j = i; j < e; j++) s += L[j] * L[j] + Rc[j] * Rc[j]; envd.push(+(10 * Math.log10(s / (2 * (e - i)) + 1e-12)).toFixed(1)); }
    let on = 0; for (const e of envd) if (e > -40) on++;
    return { peak: +pk.toFixed(3), rmsDb: +(20 * Math.log10(Math.sqrt(sum / n) + 1e-12)).toFixed(1), maxDb: Math.max(...envd), secOn: +(on * 0.05).toFixed(2), clip, hz: Math.round(zc / 2 / (n / rate)), env: envd.filter((_, i) => i % 4 === 0) };
  }
  function test(name, args, secs) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) return Promise.resolve(null);
    const rate = 44100, oc = new OAC(2, Math.ceil(rate * (secs || 2)), rate), e = Engine(oc), a = args || [];
    if (name === 'crowd') { e.startCrowd(); e.setCrowd(0, a[0], a[1], a[2], a[3] || 0); e.setCrowd(1, a[0] * 0.55, a[1] * 0.55, a[2] * 0.55, a[3] || 0); }
    else if (name === 'song') e.song(0.05, a[0] || 0, a[1] === 'goal' ? GOAL_SONG : TUNES[a[1] || 0], a[2] || 1);
    else if (name === 'rhythm') e.rhythm(0.05, a[0] || 0, RHYTHMS[a[1] || 0], a[2] || 1);
    else if (name === 'slowClap' || name === 'build') e[name](0.05, a[0] || 0, a[1] || 1);
    else e[name].apply(null, a);
    return oc.startRendering().then(measure);
  }

  return {
    init, kick, whistle, goal, ooh, post, net, update, onEvent, test,
    get muted() { return muted; },
    set muted(v) { muted = !!v; if (E) E.master(muted ? 0 : vol); },
    toggle() { this.muted = !muted; return muted; },
    get volume() { return vol; }, set volume(v) { vol = C(+v || 0, 0, 1); if (E && !muted) E.master(vol); },
    get debug() { return debug; }, set debug(v) { debug = !!v; },
    get trace() { return trace.slice(); }, get counts() { return Object.assign({}, counts); }, get state() { return S; },
    get ctxState() { return ctx ? ctx.state : 'none'; },
  };
})();

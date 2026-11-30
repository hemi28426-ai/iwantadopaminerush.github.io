'use strict';
// ================= Kickoff — menus, HUD, radar =================
const UI = (() => {
  const $ = id => document.getElementById(id);
  const EL = {}, el = id => EL[id] || (EL[id] = $(id));
  const HALF = [2, 3, 4, 6], CAMS = ['Close', 'Broadcast', 'Wide'], SIZES = [11, 7, 5];
  let opts = { home: 0, away: 1, diff: 1, mode: 11, half: 1, cam: 1, sound: true, tactic: 1, night: false };
  const TACT = ['Defensive', 'Balanced', 'Attacking'];
  const K = a => Input.keyName(a), MOVE = () => Input.layout === 'classic' ? 'Arrow keys' : 'WASD / Arrows', AIM = () => Input.layout === 'classic' ? '↑ / ↓' : 'W / S';
  const kb = (key, t) => `<kbd>${key}</kbd>${t || ''}`, KK = a => `<kbd>${K(a)}</kbd>`;
  const LAYOUT = () => Input.layout === 'classic' ? 'Classic (Arrows + A S D W)' : 'WASD + J K L';
  const toggleLayout = () => { opts.layout = Input.layout === 'classic' ? 'default' : 'classic'; Input.setLayout(opts.layout); save(); if (screen === 'controls') go('controls', ctlBack); };
  let ctlBack = 'main';
  try { Object.assign(opts, JSON.parse(localStorage.getItem('kickoff_opts') || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem('kickoff_opts', JSON.stringify(opts)); } catch (e) {} };
  let screen = null, items = [], sel = 0, tag = 'Quick Match';
  const ovr = id => Math.round(Object.values(TEAMS[id].r).reduce((a, b) => a + b, 0) / 5);
  const cyc = (v, n, d) => (v + d + n) % n;

  // ---------- kit, crest and rating art (original, drawn inline — no image files) ----------
  const trimOf = k => colDist(k[1], k[0]) > 60 ? k[1] : lum(k[0]) > 0.62 ? 0x1a1a1a : 0xffffff;
  const vis = k => lum(k[0]) < 0.14 ? trimOf(k) : k[0];           // a kit colour that still reads on dark panels
  const tcol = T => hexCss(vis(T.kit));
  const kitChip = k => `<span class="kit" style="background:linear-gradient(90deg,${hexCss(k[0])} 0 65%,${hexCss(k[1])} 65%)"></span>`;
  const kitHTML = id => kitChip(TEAMS[id].home);
  function kitSVG(k, num) {
    const c = hexCss, tr = c(trimOf(k)), so = c(k[2] == null ? k[0] : k[2]), nc = lum(k[0]) > 0.62 ? '#111' : '#fff', ol = 'rgba(0,0,0,.45)';
    return `<svg class="kitsvg" viewBox="0 0 60 86" aria-hidden="true"><path d="M17 5 24 2q6 6 12 0l7 3 14 9-6 12-7-3v27H16V23l-7 3-6-12z" fill="${c(k[0])}" stroke="${ol}"/><path d="M3 14l6 12 3.2-1.4-6-12zM57 14l-6 12-3.2-1.4 6-12z" fill="${tr}"/><path d="M24 2q6 7 12 0" fill="none" stroke="${tr}" stroke-width="2.6"/>` +
      (num != null ? `<text x="30" y="41" text-anchor="middle" font-size="15" font-weight="900" fill="${nc}" font-family="Segoe UI,Arial,sans-serif">${num}</text>` : '') +
      `<path d="M16 52h28l2 15H32.5L30 60l-2.5 7H14z" fill="${c(k[1])}" stroke="${ol}"/><rect x="16.5" y="70" width="9" height="14" rx="2" fill="${so}" stroke="${ol}"/><rect x="34.5" y="70" width="9" height="14" rx="2" fill="${so}" stroke="${ol}"/></svg>`;
  }
  function crest(id) {
    const T = TEAMS[id], a = hexCss(T.home[0]), b = hexCss(trimOf(T.home));
    return `<svg class="crest" viewBox="0 0 40 46" aria-hidden="true"><path d="M20 2 37 7.5 35.6 27Q33 38.5 20 44 7 38.5 4.4 27L3 7.5z" fill="${a}" stroke="${b}" stroke-width="2.4" stroke-linejoin="round"/><path d="M8 13.5h24" stroke="${b}" stroke-width="1.6" opacity=".75"/><text x="20" y="30.5" text-anchor="middle" font-size="11.5" font-weight="900" fill="${b}" font-family="Segoe UI,Arial,sans-serif">${T.short}</text></svg>`;
  }
  const starsHTML = id => { const n = clamp(Math.round((ovr(id) - 60) / 5 * 2) / 2, 0.5, 5); let s = ''; for (let i = 1; i <= 5; i++) s += `<span class="${n >= i ? 'f' : n >= i - 0.5 ? 'h' : ''}">★</span>`; return `<span class="stars">${s}</span>`; };
  const attrs = id => { const r = TEAMS[id].r, a = (l, v) => `<span>${l}</span><u><span style="width:${(clamp((v - 55) / 40, 0.05, 1) * 100).toFixed(0)}%"></span></u><b>${Math.round(v)}</b>`; return `<div class="attrs">${a('ATT', (r.shot + r.pace) / 2)}${a('MID', r.pass)}${a('DEF', (r.def + r.gk) / 2)}</div>`; };
  const kitsNow = () => typeof chooseKits === 'function' ? chooseKits(opts.home, opts.away, opts.kit) : [TEAMS[opts.home].home, TEAMS[opts.away].home];
  const teamCard = side => {
    const id = side ? opts.away : opts.home, T = TEAMS[id], k = kitsNow()[side];
    return `<small>${side ? 'Opponent · CPU' : 'Your club'}</small><div class="tcard">${kitSVG(k, side ? 9 : 10)}<div class="tinfo"><div class="tname">${crest(id)}<span>${T.name}</span></div><div class="tmeta"><span class="ovr">${ovr(id)}</span>${starsHTML(id)}<span class="fm">${T.form}</span></div>${attrs(id)}</div></div>`;
  };

  const SCREENS = {
    main: () => ({ title: true, foot: `<div class="foot">An original football game · Esc pauses · M mutes</div><div class="mrec"><span>Played<b>${REC.p}</b></span><span>Won<b>${REC.w}</b></span><span>Cups<b>${REC.cups}</b></span></div>`, items: [
      { label: 'Quick Match', desc: 'Pick two clubs and play a one-off match.', act: () => { setupMode = 'match'; go('setup'); } },
      { label: () => cup && cup.round < 3 && !cup.out ? `Kickoff Cup <em>${ROUNDS[cup.round]}</em>` : 'Kickoff Cup', desc: 'Three knockout rounds. Win them all to lift the trophy.', act: () => { if (cup && cup.round < 3 && !cup.out) go('cup'); else { setupMode = 'cup'; go('setup'); } } },
      { label: 'Penalty Shootout', desc: 'Straight to the spot: five each, then sudden death.', act: () => { setupMode = 'shootout'; go('setup'); } },
      { label: 'Training Ground', desc: 'Practise finishing, free kicks and penalties.', act: () => go('training') },
      { label: 'Records', desc: 'Your results, trophies and bests on this device.', act: () => go('records') },
      { label: 'Controls', desc: 'Keyboard, gamepad and touch layouts.', act: () => go('controls', 'main') },
      { label: () => 'Sound: ' + (opts.sound ? 'On' : 'Off'), desc: 'Crowd, whistles and commentary.', opt: d => { opts.sound = !opts.sound; Sound.muted = !opts.sound; save(); } },
    ] }),
    setup: () => ({ head: ({ match: 'Quick Match', cup: 'Kickoff Cup', shootout: 'Penalty Shootout' })[setupMode], sub: 'Match setup', items: [
      { label: () => teamCard(0), opt: d => { opts.home = cyc(opts.home, TEAMS.length, d); if (opts.home === opts.away) opts.home = cyc(opts.home, TEAMS.length, d); }, cls: 'team home' },
      { label: () => teamCard(1), opt: d => { opts.away = cyc(opts.away, TEAMS.length, d); if (opts.home === opts.away) opts.away = cyc(opts.away, TEAMS.length, d); }, cls: 'team away' },
      { label: () => `<small>Your kit</small>${kitChip(kitsNow()[0])}${opts.kit === 'away' ? 'Away' : 'Home'}`, opt: () => { opts.kit = opts.kit === 'away' ? 'home' : 'away'; } },
      { label: () => `<small>Tactics</small>${TACT[opts.tactic == null ? 1 : opts.tactic]}`, opt: d => { opts.tactic = cyc(opts.tactic == null ? 1 : opts.tactic, 3, d); } },
      { label: () => `<small>Difficulty</small>${DIFF[opts.diff].name}`, opt: d => { opts.diff = cyc(opts.diff, DIFF.length, d); } },
      { label: () => `<small>Team size</small>${opts.mode} v ${opts.mode}`, opt: d => { opts.mode = SIZES[cyc(SIZES.indexOf(opts.mode), 3, d)]; } },
      { label: () => `<small>Half length</small>${HALF[opts.half]} min`, opt: d => { opts.half = cyc(opts.half, HALF.length, d); } },
      { label: () => `<small>Camera</small>${CAMS[opts.cam]}`, opt: d => { opts.cam = cyc(opts.cam, 3, d); } },
      { label: () => `<small>Kick-off time</small>${opts.night ? 'Night (floodlights)' : 'Day'}`, opt: () => { opts.night = !opts.night; } },
      { label: () => `<small>Weather</small>${{ clear: 'Clear', rain: 'Rain (wet, fast pitch)', snow: 'Snow (heavy pitch)', random: 'Random' }[opts.weather || 'clear']}`, opt: d => { const L = ['clear', 'rain', 'snow', 'random']; opts.weather = L[cyc(L.indexOf(opts.weather || 'clear'), 4, d)]; } },
      { label: () => `<small>Graphics</small>${{ auto: 'Auto', high: 'High', low: 'Low (faster)' }[opts.gfx || 'auto']}`, opt: d => { const L = ['auto', 'high', 'low']; opts.gfx = L[cyc(L.indexOf(opts.gfx || 'auto'), 3, d)]; World.setQuality(opts.gfx === 'low'); } },
      { label: () => ({ match: 'Kick Off!', cup: 'Start the Cup', shootout: 'Take Penalties' })[setupMode], act: startMatch, cls: 'go' },
      { label: 'Back', act: () => go('main'), cls: 'back' },
    ] }),
    records: () => ({ head: 'Records', sub: 'This device', html: recHTML(), items: [{ label: 'Back', act: () => go('main'), cls: 'back' }] }),
    training: () => ({ head: 'Training Ground', html: `<p class="sub2">Practise with ${TEAMS[opts.home].name}'s best finisher against their keeper. Esc for the menu.</p>`, items: [
      { label: 'Shooting', act: () => startTrain('shoot'), cls: 'go' }, { label: 'Free Kicks (with a wall)', act: () => startTrain('free') }, { label: 'Penalties', act: () => startTrain('pens') },
      { label: () => `<small>Team</small>${crest(opts.home)}${TEAMS[opts.home].name}`, opt: d => { opts.home = cyc(opts.home, TEAMS.length, d); if (opts.home === opts.away) opts.away = cyc(opts.away, TEAMS.length, 1); } },
      { label: 'Back', act: () => go('main'), cls: 'back' }] }),
    cup: () => ({ head: 'Kickoff Cup', sub: TEAMS[cup.team].name, html: cupHTML(), items: cup.out || cup.round >= 3 ? [{ label: 'New Cup', act: () => { setupMode = 'cup'; go('setup'); }, cls: 'go' }, { label: 'Main Menu', act: toMenu }] : [{ label: `Play the ${ROUNDS[cup.round]}`, act: playCupRound, cls: 'go' }, { label: 'Abandon Cup', act: () => { cup = null; saveCup(); go('main'); } }, { label: 'Main Menu', act: () => go('main') }] }),
    soEnd: () => ({ head: 'Penalties', html: soHTML(true), items: G.cup ? [{ label: 'Continue', act: () => cupResult(G.so.winner), cls: 'go' }] : [{ label: 'Go Again', act: startMatch, cls: 'go' }, { label: 'Main Menu', act: toMenu }] }),
    champs: () => ({ head: '', html: `<div class="champ"><div class="tro">🏆</div><div class="ct">CHAMPIONS!</div><div class="cs">${crest(cup.team)}${TEAMS[cup.team].name} win the Kickoff Cup</div>${cupHTML()}</div><div class="confetti">${Array.from({ length: 60 }, (_, i) => `<i style="left:${Math.random() * 100}%;animation-delay:${(Math.random() * 3).toFixed(2)}s;background:${['#ffe14d', '#2ee07a', '#ff5252', '#5aa9e6', '#fff'][i % 5]}"></i>`).join('')}</div>`, items: [{ label: 'New Cup', act: () => { setupMode = 'cup'; go('setup'); }, cls: 'go' }, { label: 'Main Menu', act: toMenu }] }),
    controls: back => ({ head: 'Controls', html: `<table class="ctl">
      <tr><th></th><th>Keyboard</th><th>Gamepad</th><th>Touch</th></tr>
      <tr><td>Move</td><td>${MOVE()}</td><td>Left stick</td><td>Joystick</td></tr>
      <tr><td>Sprint</td><td>${KK('sprint')}</td><td>RT</td><td>SPRINT</td></tr>
      <tr><td>Pass</td><td>${KK('pass')} / Space</td><td>A</td><td>PASS</td></tr>
      <tr><td>Shoot (hold = power)</td><td>${KK('shoot')}</td><td>B</td><td>SHOOT</td></tr>
      <tr><td>Through ball</td><td>${KK('through')}</td><td>Y</td><td>THRU</td></tr>
      <tr><td>Lob / Cross</td><td>${KK('lob')}</td><td>X</td><td>LOB</td></tr>
      <tr><td>Finesse shot (curl)</td><td>${KK('finesse')}</td><td>LT</td><td></td></tr>
      <tr><td>Skill move (with direction)</td><td>${KK('skill')}</td><td>RB</td><td>SKILL</td></tr>
      <tr><td>Switch player</td><td>${KK('switch')}</td><td>LB</td><td>SWITCH</td></tr>
      <tr><td colspan=4 class="sub">Defending</td></tr>
      <tr><td>Contain (hold)</td><td>${KK('pass')}</td><td>A</td><td>PASS</td></tr>
      <tr><td>Tackle</td><td>${KK('shoot')}</td><td>B</td><td>SHOOT</td></tr>
      <tr><td>Slide tackle</td><td>${KK('through')}</td><td>Y</td><td>THRU</td></tr>
      <tr><td>Team-mate press (hold)</td><td>${KK('lob')}</td><td>X</td><td>LOB</td></tr>
      <tr><td colspan=4 class="sub">Tips</td></tr>
      <tr><td colspan=4>Aim shots with ${AIM()} while you shoot. Press pass or shoot <b>before</b> a cross arrives for a first-time finish. Esc pauses, M mutes.</td></tr>
      </table>`, items: [{ label: () => `<small>Keyboard layout</small>${LAYOUT()}`, opt: () => toggleLayout() }, { label: 'Back', act: () => go(back || 'main'), cls: 'back' }] }),
    pause: () => ({ head: 'Paused', html: pauseHTML(), items: [
      { label: 'Resume', act: resume, cls: 'go' },
      { label: () => `<small>Tactics</small>${TACT[humanTeam() ? humanTeam().tactic : 1]}`, opt: d => { const H = humanTeam(); if (H) { H.tactic = cyc(H.tactic, 3, d); opts.tactic = H.tactic; } } },
      { label: 'Restart Match', act: restart },
      { label: 'Controls', act: () => go('controls', 'pause') },
      { label: () => 'Sound: ' + (opts.sound ? 'On' : 'Off'), opt: () => { opts.sound = !opts.sound; Sound.muted = !opts.sound; save(); } },
      { label: 'Quit to Menu', act: toMenu },
    ] }),
    half: () => ({ head: 'Half Time', html: resultHTML(false), items: [{ label: 'Start 2nd Half', act: () => { hide(); startSecondHalf(); }, cls: 'go' }, { label: 'Quit to Menu', act: toMenu }] }),
    full: () => {
      if (G.cup) {
        const [A, B] = G.teams, draw = A.score === B.score;
        return { head: 'Full Time', sub: tag, html: resultHTML(true), items: [draw ? { label: 'Penalties!', act: () => { hide(); el('hud').classList.add('on'); startShootout(); }, cls: 'go' } : { label: 'Continue', act: () => cupResult(A.score > B.score ? 0 : 1), cls: 'go' }] };
      }
      return { head: 'Full Time', html: resultHTML(true), items: [{ label: 'Rematch', act: startMatch, cls: 'go' }, { label: 'Main Menu', act: toMenu }] };
    },
  };
  // ---------- records (this device) ----------
  let REC = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, best: null, cups: 0, sow: 0, sol: 0, train: { shoot: 0, free: 0, pens: 0 }, teams: {} };
  try { Object.assign(REC, JSON.parse(localStorage.getItem('kickoff_rec') || '{}')); } catch (e) {}
  const saveRec = () => { try { localStorage.setItem('kickoff_rec', JSON.stringify(REC)); } catch (e) {} };
  function recordMatch() {
    if (G.demo || G.recorded || G.training) return; G.recorded = true;
    const [A, B] = G.teams, gf = A.score, ga = B.score;
    REC.p++; REC.gf += gf; REC.ga += ga; if (gf > ga) REC.w++; else if (gf < ga) REC.l++; else REC.d++;
    REC.teams[A.id] = (REC.teams[A.id] || 0) + 1;
    if (gf > ga && (!REC.best || gf - ga > REC.best.m || gf - ga === REC.best.m && gf > REC.best.gf)) REC.best = { m: gf - ga, gf, ga, vs: B.def.name, team: A.def.name };
    saveRec();
  }
  function recordTraining() { const t = G.training; if (!t) return; if (t.goals > (REC.train[t.kind] || 0)) { REC.train[t.kind] = t.goals; saveRec(); } }
  function recHTML() {
    const fav = Object.entries(REC.teams).sort((a, b) => b[1] - a[1])[0], pct = REC.p ? Math.round(REC.w / REC.p * 100) : 0;
    const tile = (l, v, c) => `<div class="rtile ${c || ''}"><b>${v}</b><span>${l}</span></div>`, row = (l, v) => `<tr><th>${l}</th><td>${v}</td></tr>`;
    return `<div class="rtiles">${tile('Played', REC.p)}${tile('Won', REC.w, 'w')}${tile('Drawn', REC.d)}${tile('Lost', REC.l, 'l')}${tile('Win rate', pct + '%')}${tile('Goals for', REC.gf)}${tile('Goals against', REC.ga)}${tile('Cups won', REC.cups ? '🏆 ' + REC.cups : 0)}</div>
      <table class="stats rec">${row('Biggest win', REC.best ? `${REC.best.team} ${REC.best.gf}-${REC.best.ga} ${REC.best.vs}` : '—')}${row('Shootouts won · lost', `${REC.sow} · ${REC.sol}`)}${row('Training bests (goals)', `Shooting ${REC.train.shoot || 0} · Free kicks ${REC.train.free || 0} · Penalties ${REC.train.pens || 0}`)}
      ${row('Favourite club', fav && TEAMS[fav[0]] ? `${crest(+fav[0])} ${TEAMS[fav[0]].name} (${fav[1]})` : '—')}</table>`;
  }
  // ---------- cup ----------
  const ROUNDS = ['Quarter-final', 'Semi-final', 'Final'];
  let setupMode = 'match', cup = null;
  try { cup = JSON.parse(localStorage.getItem('kickoff_cup') || 'null'); } catch (e) {}
  const saveCup = () => { try { localStorage.setItem('kickoff_cup', JSON.stringify(cup)); } catch (e) {} };
  function newCup() {
    const pool = TEAMS.map((_, i) => i).filter(i => i !== opts.home).sort(() => Math.random() - 0.5);
    cup = { team: opts.home, opps: pool.slice(0, 3), round: 0, res: [], out: false }; saveCup();
  }
  function cupHTML() {
    return `<div class="bracket">${ROUNDS.map((r, i) => { const o = cup.opps[i], res = cup.res[i]; const st = res ? (res.won ? 'won' : 'lost') : i === cup.round && !cup.out ? 'next' : '';
      return `<div class="rd ${st}"><small>${r}</small><div>${crest(cup.team)}${TEAMS[cup.team].short} <b>${res ? res.s : 'vs'}</b> ${TEAMS[o].short}${crest(o)}</div>${res && res.p ? `<i>pens ${res.p}</i>` : st === 'next' ? '<i>Next match</i>' : ''}</div>`; }).join('')}<div class="rd cupT ${!cup.out && cup.round >= 3 ? 'won' : ''}"><span>🏆</span><small>${!cup.out && cup.round >= 3 ? 'Champions' : 'Lift the cup'}</small></div></div>`;
  }
  const pickWeather = () => { const w = opts.weather || 'clear'; return w === 'random' ? ['clear', 'clear', 'rain', 'snow'][Math.floor(Math.random() * 4)] : w; };
  function playCupRound() {
    hide(); wipe(); Sound.init(); Cam.style = opts.cam; tag = 'Kickoff Cup · ' + ROUNDS[cup.round];
    G.cup = cup;
    newMatch({ home: cup.team, away: cup.opps[cup.round], human: 0, mode: opts.mode, halfLen: HALF[opts.half] * 60, diff: Math.min(3, opts.diff + (cup.round === 2 ? 1 : 0)), night: cup.round === 2 || !!opts.night, tactic: opts.tactic == null ? 1 : opts.tactic, weather: pickWeather(), kit: opts.kit });
    G.cup = cup; setTeams();
  }
  function cupResult(w) {
    const [A, B] = G.teams, pens = G.so ? G.so.k.map(k => k.reduce((x, y) => x + y, 0)).join('-') : null;
    cup.res[cup.round] = { won: w === 0, s: `${A.score}-${B.score}`, p: pens };
    if (w !== 0) cup.out = true; else cup.round++;
    if (!cup.out && cup.round >= 3) { REC.cups++; saveRec(); }
    saveCup(); el('hud').classList.remove('on'); startDemo();
    if (!cup.out && cup.round >= 3) go('champs'); else go('cup');
  }
  function soHTML(big) {
    if (!G.so) return '';
    const [A, B] = G.teams, row = (T, k) => `<div class="sor">${crest(T.id)}<span>${T.def.short}</span>${Array.from({ length: Math.max(5, k.length) }, (_, i) => `<i class="${k[i] == null ? '' : k[i] ? 'y' : 'n'}">${k[i] == null ? '' : k[i] ? '●' : '✕'}</i>`).join('')}<b>${k.reduce((x, y) => x + y, 0)}</b></div>`;
    const w = G.so.winner >= 0 ? `<div class="sow">${G.teams[G.so.winner].def.name} win on penalties!</div>` : '';
    return `<div class="so ${big ? 'big' : ''}">${row(A, G.so.k[0])}${row(B, G.so.k[1])}${big ? w : ''}</div>`;
  }
  function startTrain(kind) {
    recordTraining(); save(); hide(); wipe(); Sound.init(); Sound.muted = !opts.sound; Cam.style = opts.cam; tag = 'Training'; G.cup = null;
    newMatch({ home: opts.home, away: opts.away, human: 0, mode: 11, halfLen: 99999, diff: opts.diff, night: !!opts.night, weather: 'clear' });
    G.phase = 'kickoff'; intro(false); setTeams(); paused = false; startTraining(kind);
  }
  function shootoutEnd(w) { if (G.demo) return; if (w === 0) REC.sow++; else REC.sol++; saveRec(); setTimeout(() => go('soEnd'), 900); }
  // ---------- ratings + result screens ----------
  function rating(p) {
    const s = p.ps, own = G.teams[p.team].score, opp = G.teams[1 - p.team].score;
    let r = 6.1 + s.g * 1.1 + s.a * 0.7 + s.on * 0.2 + s.sh * 0.05 + s.pk * 0.04 - (s.pa - s.pk) * 0.04 + s.tk * 0.18 + s.sv * 0.45;
    if (p.isGK || p.role === 'DEF') r += opp === 0 ? 0.6 : -0.22 * opp;
    if (own > opp) r += 0.3; if (p.off) r -= 1.5;
    return clamp(r, 3, 10);
  }
  const rcls = r => r >= 8 ? 'r8' : r >= 7 ? 'r7' : r >= 6 ? 'r6' : 'r5';
  function potmHTML() {
    const all = G.players.map(p => ({ p, r: rating(p) })).sort((a, b) => b.r - a.r), m = all[0];
    if (!m) return '';
    const line = p => [p.ps.g && p.ps.g + ' goal' + (p.ps.g > 1 ? 's' : ''), p.ps.a && p.ps.a + ' assist' + (p.ps.a > 1 ? 's' : ''), p.ps.sv && p.ps.sv + ' saves', p.ps.tk && p.ps.tk + ' tackles', p.ps.pa && `${p.ps.pk}/${p.ps.pa} passes`].filter(Boolean).join(' · ');
    const k = m.p.isGK ? [m.p.T.def.gk[0], m.p.T.def.gk[1], m.p.T.def.gk[0]] : m.p.T.kit;
    return `<div class="potm">${kitSVG(k, m.p.num)}<div class="pinfo2"><div class="pt">Player of the match</div><div class="pn">${m.p.name}<b class="${rcls(m.r)}">${m.r.toFixed(1)}</b></div><div class="pl">${m.p.T.def.name} · ${line(m.p) || 'Ran the show'}</div></div></div>`;
  }
  function ratingsPanel(full) {
    const all = G.players.map(p => ({ p, r: rating(p) })), top = full ? all.slice().sort((a, b) => b.r - a.r)[0] : null;
    const col = t => { const T = G.teams[t]; return `<div><div class="ptm">${crest(T.id)}${T.def.short}</div>${all.filter(x => x.p.team === t).map(x => `<div class="pr${x.p.off ? ' off' : ''}${x === top ? ' best' : ''}"><span class="ps">${x.p.isGK ? 'GK' : x.p.role}</span><span class="pnm">${x.p.name}${x.p.ps.g ? `<span class="gl">${'⚽'.repeat(Math.min(3, x.p.ps.g))}</span>` : ''}${x.p.off ? '<span class="rc"></span>' : x.p.yellow ? '<span class="yc"></span>' : ''}</span><b class="${rcls(x.r)}">${x.r.toFixed(1)}</b></div>`).join('')}</div>`; };
    return `<div class="pan"><div class="ph">Player ratings</div><div class="plist">${col(0)}${col(1)}</div></div>`;
  }
  function statRow(l, x, y, xs, ys, ca, cb) {
    const bar = x + y > 0 ? `<i style="flex:${x};background:${ca}"></i><i style="flex:${y};background:${cb}"></i>` : '<i style="flex:1;background:rgba(255,255,255,.14)"></i>';
    return `<div class="srow"><b>${xs == null ? x : xs}</b><span>${l}</span><b>${ys == null ? y : ys}</b><div class="sbar">${bar}</div></div>`;
  }
  function statsRows(short) {
    const [A, B] = G.teams, [a, b] = G.stats, tp = a.poss + b.poss || 1, ca = tcol(A), cb = tcol(B), pa = Math.round(a.poss / tp * 100);
    const R = (l, x, y, xs, ys) => statRow(l, x, y, xs, ys, ca, cb);
    let h = R('Possession', pa, 100 - pa, pa + '%', 100 - pa + '%') + R('Shots', a.shots, b.shots) + R('On target', a.onT, b.onT);
    if (!short) h += R('Passes', a.passOk, b.passOk, `${a.passOk}<small>/${a.passes}</small>`, `${b.passOk}<small>/${b.passes}</small>`) + R('Tackles', a.tackles, b.tackles) + R('Saves', a.saves, b.saves) + R('Corners', a.corners, b.corners) + R('Fouls', a.fouls, b.fouls) + R('Cards', a.cards || 0, b.cards || 0);
    return h;
  }
  function scoreHead() {
    const [A, B] = G.teams;
    return `<div class="fs" style="--hc:${tcol(A)};--ac:${tcol(B)}"><span>${crest(A.id)}<em>${A.def.name}</em></span><b>${A.score}<i>-</i>${B.score}</b><span><em>${B.def.name}</em>${crest(B.id)}</span></div>`;
  }
  function resultHTML(full) {
    const sc = t => G.goals.filter(g => g.team === t).map(g => `<span class="gl">⚽</span> ${g.name} ${g.min}'${g.og ? ' (og)' : ''}${g.assist ? ` <i>(${g.assist})</i>` : ''}`).join('<br>') || '&nbsp;';
    return `<div class="res">${scoreHead()}<div class="scorers"><div>${sc(0)}</div><div>${sc(1)}</div></div><div class="rcols"><div class="pan"><div class="ph">Match stats</div>${statsRows(false)}</div>${ratingsPanel(full)}</div>${full ? potmHTML() : ''}</div>`;
  }
  function pauseHTML() {
    if (!G.teams.length) return '';
    if (G.training) { const t = G.training; return `<p class="sub2">${{ shoot: 'Shooting', free: 'Free kicks', pens: 'Penalties' }[t.kind] || 'Training'} · Goals ${t.goals} from ${t.shots}</p>`; }
    if (G.so) return soHTML(true);
    return `<div class="res mini">${scoreHead()}<div class="pinfo"><span>${clockHTML()}</span>${G.half === 1 ? 'First half' : 'Second half'} · ${tag}</div><div class="pan">${statsRows(true)}</div></div>`;
  }
  // ---------- menu engine ----------
  function go(name, arg) {
    if (name === 'controls') ctlBack = arg || ctlBack;
    const s = SCREENS[name](arg); screen = name; items = s.items; sel = 0; padPrev = null;
    const m = el('menu'); m.className = 'show s-' + name + (s.title ? ' title' : ''); document.body.classList.add('menu-on');
    m.innerHTML = (s.title ? `<div class="logo"><div class="k">KICKOFF</div><div class="u">UNBLOCKED</div></div>` : s.head ? `<h2>${s.head}${s.sub ? `<small>${s.sub}</small>` : ''}</h2>` : '') + (s.html || '') +
      `<div class="items">${items.map((it, i) => `<div class="mi ${it.opt ? 'opt' : ''} ${it.cls || ''}" data-i="${i}" style="--i:${i}">${it.opt ? '<i class="l">◀</i>' : ''}<span class="lb"></span>${it.desc ? `<div class="d">${it.desc}</div>` : ''}${it.opt ? '<i class="r">▶</i>' : ''}</div>`).join('')}</div>` + (s.foot || '');
    m.scrollTop = 0;
    m.querySelectorAll('.mi').forEach(e => {
      const i = +e.dataset.i;
      e.addEventListener('mouseenter', () => { if (sel !== i) { sel = i; paint(); } });
      e.addEventListener('click', ev => { Sound.init(); const it = items[i]; if (it.opt) { it.opt(ev.target.classList.contains('l') ? -1 : 1); save(); paint(); } else it.act(); });
    });
    paint();
  }
  function paint() { el('menu').querySelectorAll('.mi').forEach((e, i) => { const it = items[i]; if (!it) return; e.querySelector('.lb').innerHTML = typeof it.label === 'function' ? it.label() : it.label; e.classList.toggle('sel', i === sel); }); }
  const showSel = () => { const s = el('menu').querySelector('.mi.sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' }); };
  function hide() { el('menu').className = ''; screen = null; document.body.classList.remove('menu-on'); }
  function wipe() { const w = el('wipe'); if (!w) return; w.className = ''; void w.offsetWidth; w.className = 'on'; }
  // one navigation path for keyboard and gamepad: up/down select, left/right change an option, ok, back
  function navAct(a) {
    if (!screen || !items.length) return;
    Sound.init();
    if (a === 'down') { sel = (sel + 1) % items.length; paint(); showSel(); }
    else if (a === 'up') { sel = (sel - 1 + items.length) % items.length; paint(); showSel(); }
    else if (a === 'left' || a === 'right') { const it = items[sel]; if (it.opt) { it.opt(a === 'left' ? -1 : 1); save(); paint(); } }
    else if (a === 'ok') { const it = items[sel]; if (it.opt) { it.opt(1); save(); paint(); } else it.act(); }
    else if (a === 'back') { if (screen === 'pause') resume(); else if (screen === 'controls') go(ctlBack); else if (['setup', 'records', 'training', 'cup'].includes(screen)) go('main'); }
  }
  Input.onKey(e => {
    if (!screen) return;
    const classic = Input.layout === 'classic', c = e.code;
    const a = c === 'ArrowDown' || c === 'KeyS' && !classic ? 'down' : c === 'ArrowUp' || c === 'KeyW' && !classic ? 'up' : c === 'ArrowLeft' || !classic && c === 'KeyA' ? 'left' : c === 'ArrowRight' || !classic && c === 'KeyD' ? 'right' : c === 'Enter' || c === 'Space' || c === (classic ? 'KeyS' : 'KeyJ') ? 'ok' : c === 'Escape' ? 'back' : null;
    if (a) navAct(a); else Sound.init();
  });
  // gamepad in menus: d-pad / left stick (with auto-repeat), A select, B back, Start resumes from pause
  let padPrev = null, padRep = 0;
  function padMenu(dt) {
    if (!screen || !navigator.getGamepads) { padPrev = null; return; }
    let gp = null; try { for (const g of navigator.getGamepads()) if (g && g.connected) { gp = g; break; } } catch (e) {}
    if (!gp) return;
    const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    const st = { up: b(12) || ay < -0.6, down: b(13) || ay > 0.6, left: b(14) || ax < -0.6, right: b(15) || ax > 0.6, a: b(0), b: b(1), start: b(9) };
    if (!padPrev) { padPrev = st; return; }            // first frame on a screen: ignore whatever was already held
    const dir = st.up ? 'up' : st.down ? 'down' : st.left ? 'left' : st.right ? 'right' : null;
    let fire = null;
    if (dir && !padPrev[dir]) { fire = dir; padRep = 0.42; } else if (dir && (padRep -= dt) <= 0) { fire = dir; padRep = 0.13; }
    if (st.a && !padPrev.a) fire = 'ok'; else if (st.b && !padPrev.b) fire = 'back'; else if (st.start && !padPrev.start && screen === 'pause') fire = 'back';
    padPrev = st;
    if (fire) navAct(fire);
  }
  function startMatch() {
    save(); hide(); wipe(); Sound.init(); Sound.muted = !opts.sound;
    Cam.style = opts.cam;
    if (setupMode === 'cup') { newCup(); go('cup'); return; }
    G.cup = null;
    if (setupMode === 'shootout') {
      tag = 'Penalty Shootout';
      newMatch({ home: opts.home, away: opts.away, human: 0, mode: opts.mode, halfLen: 60, diff: opts.diff, night: !!opts.night, kit: opts.kit });
      G.phase = 'kickoff'; intro(false); setTeams(); paused = false; startShootout(); return;
    }
    tag = 'Quick Match';
    newMatch({ home: opts.home, away: opts.away, human: 0, mode: opts.mode, halfLen: HALF[opts.half] * 60, diff: opts.diff, night: !!opts.night, tactic: opts.tactic == null ? 1 : opts.tactic, weather: pickWeather(), kit: opts.kit });
    setTeams(); paused = false;
  }
  // restart whatever is being played (a cup tie replays the same round instead of starting a new cup)
  function restart() {
    paused = false;
    if (G.cup) return playCupRound();
    if (G.training) return startTrain(G.training.kind);
    const m = setupMode; setupMode = G.so ? 'shootout' : 'match'; startMatch(); setupMode = m;
  }
  let paused = false, prevPhase = null;
  function pause() { if (G.demo || screen) return; prevPhase = G.phase; G.phase = 'paused'; paused = true; go('pause'); }
  function resume() { hide(); if (paused) { G.phase = prevPhase; paused = false; } }
  function toMenu() { recordTraining(); paused = false; el('hud').classList.remove('on'); wipe(); startDemo(); go('main'); }
  let lastS = '', lastClock = '', lastHalf = '', lastHint = null, lastP = null, lastStam = -1, lastPow = -1;
  function setTeams() {
    const [A, B] = G.teams;
    el('hT').innerHTML = `<i style="background:${tcol(A)}"></i>${A.def.short}`; el('aT').innerHTML = `${B.def.short}<i style="background:${tcol(B)}"></i>`;
    lastS = ''; lastClock = ''; lastHalf = ''; lastHint = null; lastP = null; lastStam = lastPow = -1;
    const H = humanTeam(); if (H) { el('player').style.setProperty('--tc', tcol(H)); el('plabel').style.setProperty('--tc', tcol(H)); }
  }
  function card(kind, p) {
    if (G.demo) return;
    const f = el('flash'); f.innerHTML = `<span class="cardi ${kind}"></span>${kind === 'red' ? 'RED' : 'YELLOW'} CARD <small>${p.name}${p.T && p.T.def ? ' · ' + p.T.def.short : ''}</small>`;
    f.style.color = kind === 'red' ? '#ff5252' : '#ffe14d'; f.style.setProperty('--tc', f.style.color); f.className = ''; void f.offsetWidth; f.className = 'on';
  }
  function flash(t, T) { if (G.demo) return; const f = el('flash'); f.textContent = t; f.style.color = T ? hexCss(lum(T.kit[0]) < 0.25 ? 0xffffff : T.kit[0]) : '#fff'; f.style.setProperty('--tc', T ? tcol(T) : '#ffe14d'); f.className = ''; void f.offsetWidth; f.className = 'on'; }
  function goal(T, p, min, og) {
    if (G.demo) return;
    const g = el('goalBanner'), [A, B] = G.teams, k = T.kit[0];
    g.querySelector('.g').textContent = og ? 'OWN GOAL' : 'GOAL';
    g.querySelector('.s').innerHTML = `<span class="gs">${crest(T.id)}${p ? p.name + (og ? ' (OG)' : '') : ''}<b>${min}'</b></span><span class="gsc">${A.def.short}<em>${A.score} - ${B.score}</em>${B.def.short}</span>`;
    g.style.setProperty('--tc', hexCss(k)); g.style.setProperty('--tx', lum(k) > 0.6 ? '#0b1326' : '#fff'); g.style.setProperty('--t2', hexCss(trimOf(T.kit)));
    g.className = ''; void g.offsetWidth; g.className = 'on';
  }
  function halftime() { if (G.demo) { startDemo(); return; } go('half'); }
  function fulltime() { if (G.demo) { startDemo(); return; } recordMatch(); go('full'); }
  function replayTag(on) { el('replayTag').className = on ? 'on' : ''; }
  function intro(on) {
    const e = el('intro'); el('hud').classList.toggle('on', !on && !G.demo); if (!on) { e.className = ''; return; }
    const [A, B] = G.teams;
    const wx = { rain: ' · Rain', snow: ' · Snow' }[G.weather] || '';
    e.innerHTML = `<div class="itag">${tag}</div><div class="it" style="--hc:${tcol(A)};--ac:${tcol(B)}"><span class="ih">${crest(A.id)}${A.def.name}</span><b>VS</b><span class="ia">${B.def.name}${crest(B.id)}</span></div><div class="is">${G.mode} v ${G.mode} · ${DIFF[G.diff].name} · ${World.night ? 'Under the lights' : 'Afternoon kick-off'}${wx}<br><small>Press Enter to skip</small></div>`;
    e.className = ''; void e.offsetWidth; e.className = 'on';
  }
  // ---------- HUD ----------
  function clockHTML() {
    const sec = Math.min(G.halfLen * (1 + (G.extra || 0) / 45), G.clock) / G.halfLen * 45 * 60 + (G.half - 1) * 45 * 60, m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + (G.extra && G.clock >= G.halfLen ? `<em class="ext">+${G.extra}</em>` : '');
  }
  function update(dt) {
    padMenu(dt || 1 / 60);
    if (!G.teams.length) return;
    const [A, B] = G.teams, hudOn = el('hud').classList.contains('on');
    const ss = A.score + '|' + B.score;
    if (ss !== lastS) { el('hS').textContent = A.score; el('aS').textContent = B.score; const sc = el('hS').parentNode; if (lastS) { sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); } lastS = ss; }
    const ck = G.so ? 'PENS' : G.training ? 'TRAINING' : clockHTML(); if (ck !== lastClock) { el('clock').innerHTML = ck; lastClock = ck; }
    const hf = G.so || G.training ? '' : G.half === 1 ? '1ST' : '2ND'; if (hf !== lastHalf) { el('half').textContent = hf; el('half').style.display = hf ? '' : 'none'; lastHalf = hf; }
    const H = humanTeam(), c = H && H.ctrl;
    if (c) {
      if (c !== lastP) { lastP = c; el('pname').innerHTML = `<b>${c.num}</b><span>${c.name}</span><em>${c.isGK ? 'GK' : c.role}</em>`; }
      const st = Math.round(c.stamina * 100); if (st !== lastStam) { lastStam = st; el('pstam').style.width = st + '%'; el('pstam').parentNode.classList.toggle('low', st < 35); }
      const pw = Math.round(c.charge * 100); if (pw !== lastPow) { lastPow = pw; el('ppow').style.width = pw + '%'; el('ppow').parentNode.style.opacity = pw > 0 ? 1 : 0.3; const lab = el('plabel'); lab.style.setProperty('--pw', (pw / 100).toFixed(2)); lab.classList.toggle('chg', pw > 0); }
    }
    let hint = '';
    if (H && (G.phase === 'set' || G.phase === 'kickoff') && G.set && G.set.team === H.idx) {
      const P_ = K('pass'), S_ = K('shoot'), L_ = K('lob'), F_ = K('finesse'), AI = `<kbd>${AIM()}</kbd>Aim`;
      hint = { kickoff: `<b>Kick-off</b>${kb(P_, 'Pass')}`, throw: `<b>Throw-in</b>${kb(P_, 'Short')}${kb(L_, 'Long')}`, corner: `<b>Corner</b>${kb(L_, 'Cross')}${kb(P_, 'Short')}`, goalkick: `<b>Goal kick</b>${kb(P_, 'Short')}${kb(L_, 'Long')}`, free: `<b>Free kick</b>${kb(P_, 'Pass')}${kb(L_, 'Lob')}${kb(S_, 'Shoot')}${kb(F_, 'Curl')}${AI}`, penalty: `<b>Penalty</b>Hold ${kb(S_, 'Power')}${AI}` }[G.set.type] || '';
    } else if (H && G.phase === 'set' && G.set && G.set.type === 'penalty' && G.set.team !== H.idx) hint = `<b>Penalty against</b>Hold <kbd>${AIM()}</kbd>to pick a side to dive`;
    else if (H && G.ball.holder && G.ball.holder.T === H && G.ball.holder.isGK) hint = `<b>Keeper</b>${kb(K('pass'), 'Throw')}${kb(K('lob'), 'Kick')}`;
    if (G.training && !hint) { const t = G.training; hint = `<b>${{ shoot: 'Shooting', free: 'Free kicks', pens: 'Penalties' }[t.kind]}</b>Goals ${t.goals} / ${t.shots}${kb('Esc', 'Menu')}`; }
    if (hint !== lastHint) { lastHint = hint; const h = el('hint'); if (hint) h.innerHTML = hint; h.style.opacity = hint ? 1 : 0; }
    const so = el('soPanel'); if (G.so && !G.demo) { const h = soHTML(false); if (so._h !== h) { so.innerHTML = h; so._h = h; } so.style.display = 'block'; } else if (so.style.display !== 'none') so.style.display = 'none';
    if (hudOn) radar();
  }
  // ---------- radar (crisp on high-DPI screens; size follows the CSS box) ----------
  let rW = 0, rH = 0, rDpr = 1;
  const rcol = new WeakMap(), teamCss = T => { let c = rcol.get(T); if (!c) rcol.set(T, c = tcol(T)); return c; };
  addEventListener('resize', () => { rW = 0; });
  function radar() {
    const cv = el('radar');
    if (!rW) { rW = cv.clientWidth || -1; rH = cv.clientHeight || -1; rDpr = Math.min(2, window.devicePixelRatio || 1); if (rW > 0) { cv.width = Math.round(rW * rDpr); cv.height = Math.round(rH * rDpr); } }
    if (rW <= 0) return;
    const g = cv.getContext('2d'), P = G.P, pad = 7, sx = (rW - pad * 2) / P.L, sz = (rH - pad * 2) / P.W;
    const X = x => pad + (x + P.L / 2) * sx, Z = z => pad + (z + P.W / 2) * sz;
    g.setTransform(rDpr, 0, 0, rDpr, 0, 0); g.clearRect(0, 0, rW, rH);
    g.fillStyle = 'rgba(70,160,90,.16)'; for (let i = 0; i < 10; i += 2) g.fillRect(X(-P.L / 2 + i * P.L / 10), Z(-P.W / 2), P.L / 10 * sx, P.W * sz);
    g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1;
    g.strokeRect(X(-P.L / 2), Z(-P.W / 2), P.L * sx, P.W * sz); g.beginPath(); g.moveTo(X(0), Z(-P.W / 2)); g.lineTo(X(0), Z(P.W / 2)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), P.circle * sx, 0, TAU); g.stroke();
    for (const s of [-1, 1]) g.strokeRect(s > 0 ? X(P.L / 2 - P.PAd) : X(-P.L / 2), Z(-P.PAw / 2), P.PAd * sx, P.PAw * sz);
    g.fillStyle = '#fff'; for (const s of [-1, 1]) g.fillRect(X(s * P.L / 2) - (s > 0 ? 0 : 2.5), Z(-P.GW / 2), 2.5, P.GW * sz);
    let me = null;
    for (const p of G.players) {
      if (p.off) continue;
      if (p.human) { me = p; continue; }
      g.fillStyle = p.isGK ? hexCss(p.T.def.gk[0]) : teamCss(p.T); g.beginPath(); g.arc(X(p.x), Z(p.z), 3.5, 0, TAU); g.fill();
      g.lineWidth = 1.2; g.strokeStyle = 'rgba(0,0,0,.75)'; g.stroke();
    }
    if (me) {
      const x = X(me.x), z = Z(me.z);
      g.fillStyle = teamCss(me.T); g.beginPath(); g.arc(x, z, 4.6, 0, TAU); g.fill(); g.lineWidth = 2; g.strokeStyle = '#ffe14d'; g.stroke();
      g.beginPath(); g.moveTo(x + Math.cos(me.face) * 9, z + Math.sin(me.face) * 9); g.lineTo(x + Math.cos(me.face + 2.5) * 6, z + Math.sin(me.face + 2.5) * 6); g.lineTo(x + Math.cos(me.face - 2.5) * 6, z + Math.sin(me.face - 2.5) * 6); g.closePath(); g.fillStyle = '#ffe14d'; g.fill();
    }
    const b = G.ball; g.fillStyle = '#fff'; g.beginPath(); g.arc(X(b.x), Z(b.z), 2.6 + Math.min(2.4, Math.max(0, b.y) * 0.3), 0, TAU); g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#000'; g.stroke();
  }
  function startDemo() {
    const a = Math.floor(Math.random() * TEAMS.length); let b = Math.floor(Math.random() * TEAMS.length); if (b === a) b = (a + 3) % TEAMS.length;
    Cam.style = 1; newMatch({ home: a, away: b, human: -1, mode: 11, halfLen: 99999, diff: 1, demo: true, night: Math.random() < 0.4, weather: Math.random() < 0.2 ? (Math.random() < 0.5 ? 'rain' : 'snow') : 'clear' });
  }
  function init() { Sound.muted = !opts.sound; Input.setLayout(opts.layout || 'default'); World.setQuality(opts.gfx === 'low'); startDemo(); go('main'); }
  return { init, update, flash, card, goal, halftime, fulltime, replayTag, intro, shootoutEnd, pause, resume, get screen() { return screen; }, opts, startDemo, go };
})();
window.UI = UI;

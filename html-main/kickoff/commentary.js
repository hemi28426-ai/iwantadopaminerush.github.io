'use strict';
// ================= Kickoff — live commentary captions (original lines) =================
// Comm.say(key, data, prio) comes from the sim. Each key is refined by the match situation (score, minute, braces,
// hat-tricks, comebacks, late drama, shootout stakes) before a line is picked, and a line isn't reused until most of its
// pool has been heard. Comm.update also watches the match for things the sim doesn't announce: added time, penalties and
// free kicks being lined up, counter-attacks, long passing moves, late pressure and quiet spells. Every event is passed
// on to Sound.onEvent so the crowd reacts to it too.
const Comm = (() => {
  const L = {
    kickoff: ['{home} against {away}, and we are under way!', 'The referee gets us started. {team} kick off.', 'Here we go! {team} get the ball rolling.', "And we're off! {home} versus {away}.", 'A big crowd, a big game. {team} start us off.'],
    kickoff2: ['The second half is under way.', '{team} get the second half started. {score}.', 'Back out they come. Forty-five minutes to settle it.', "We go again. It's {score}."],
    kickoff2Nil: ['Still goalless. Who will make the breakthrough?', 'The second half begins with no goals yet.', 'Nothing in it at the break. The second half is under way.'],
    kickoff2Lead: ['{lead} lead {ls}. Can {trail} find a way back?', '{trail} have a mountain to climb. Second half under way.'],
    goal: ['GOAL! {name} finds the net!', '{name} scores! What a moment for {team}!', "It's in! {name} with the finish!", 'GOAL for {team}! {name} makes no mistake!', '{name}! Calm as you like!', 'Past the keeper and in! {name}!', '{name} rifles it home!', '{name} gets the goal! {team} celebrate!'],
    goalHead: ['A towering header from {name}!', '{name} rises highest and powers it in!', 'Header... GOAL! {name} with a bullet!', '{name} meets it with his head and it flies in!'],
    goalLong: ['From distance! {name} lets fly and it flies in!', 'What a strike from {name}! The keeper had no chance!', 'Oh, that is special! {name} from long range!', '{name} hits it from miles out, and it goes in!'],
    goalPen: ['{name} sends the keeper the wrong way!', 'Cool as you like from the spot. {name}.', '{name} buries the penalty!', "No mistake from the spot. {name}'s penalty is perfect."],
    og: ["Oh dear, it's gone in off {name}!", "An own goal! {name} won't want to see that again.", 'Disaster for {name}! Into his own net!', 'It deflects in off {name}. Cruel luck.'],
    goalHat: ['HAT-TRICK! {name} has three!', "That's his third! A hat-trick for {name}!", 'Three for {name}! Someone get him the match ball!'],
    goalMore: ['{name} AGAIN! He just cannot stop scoring!', "Another for {name}! That's {tally} today!"],
    goalWinner: ["GOAL! {name}! Surely that's the winner!", 'Late, late drama! {name} puts {team} in front!', '{name} at the death! Can you believe it?!', '{name} with a late, late goal! {team} lead!'],
    goalLeveller: ['GOAL! {name} rescues {team} at the death!', "They've done it! {name} levels it late on!", 'Never give up! {name} snatches the equaliser!'],
    goalEarly: ['What a start! {name} scores in minute {min}!', 'Barely started and {name} has scored!', '{name} strikes early for {team}!'],
    // follow-ups a few seconds after a goal: what it means
    f_equal: ["And we're level! {score}.", 'All square again at {ls}.', 'Game on! {ls}.', 'Back on terms. {score}.'],
    f_opener: ['The deadlock is broken. {team} lead.', 'First blood to {team}.', '{team} make the breakthrough.'],
    f_lead: ['{team} are in front, {ls}.', 'That puts {team} ahead.', '{team} lead again. {score}.'],
    f_twoClear: ['{team} double their advantage. {ls}.', 'Two goals to the good now for {team}.', 'That gives {team} some breathing room.'],
    f_rout: ['This is turning into a rout! {score}.', '{team} are running riot!', 'A procession now, {ls}.'],
    f_consolation: ['A consolation for {team}, but is it too little, too late?', 'Just a consolation. {score}.', 'Some pride restored for {team}.'],
    f_pullBack: ['Game on! {team} pull one back, {ls}.', 'Now we have a match! {score}.', '{team} are back in it!'],
    f_brace: ["That's his second of the game.", '{name} has two now!', 'A brace for {name}.'],
    f_assist: ['Lovely work from {assist} to set that up.', '{assist} with the assist. What a ball.', 'Great vision from {assist} there.'],
    f_quickReply: ['Straight back up the other end! What a response!', '{team} hit back almost immediately!', 'That reply came in no time at all!'],
    f_comebackLevel: ['From two goals down, {team} are level!', 'What a fightback from {team}! {ls}.'],
    f_comebackLead: ['What a turnaround! {team} were two down and now they lead!', 'An incredible comeback! {team} in front!'],
    f_beforeHalf: ['What a time to score, right before the break!', 'A goal just before half time. That changes the team talk.', '{team} strike on the stroke of half time!'],
    f_holdOn: ['{left} minutes left. Can {team} hold on?', 'Just {left} minutes for {team} to see this out.'],
    f_saveLate: ['That could be a match-winning save.', '{name} is keeping {team} in this.'],
    save: ['Good save by {name}.', '{name} gets down well to keep it out.', 'Strong hands from {name}.', '{name} is equal to it.', '{name} gathers it safely.', 'Comfortable in the end for {name}.'],
    bigSave: ['What a stop from {name}!', 'Brilliant from {name}, fingertips!', 'How has {name} kept that out?!', 'Superb reflexes from {name}!', '{name} at full stretch! Magnificent!', 'A world-class save from {name}!'],
    savePen: ['SAVED! {name} denies {shooter} from the spot!', '{name} guesses right and keeps out the penalty!', 'Penalty saved! {name} is the hero!'],
    wide: ['Just wide from {name}!', 'Inches away!', '{name} drags it wide.', 'The wrong side of the post.', '{name} will be disappointed with that.', 'Off target. {name} snatched at it.'],
    over: ['Over the bar.', '{name} blazes it over!', 'Too much on that one from {name}.', "That's gone into the stands.", '{name} leans back and it sails over.'],
    missLate: ['That was the chance! {team} still need a goal.', '{name} had the chance to change everything!', 'Oh, {name}! That was the moment!'],
    post: ['Off the woodwork!', 'It cannons back off the frame! So close!', 'The goal frame saves them!', '{name} hits the woodwork! Unlucky!'],
    tackle: ['Good tackle by {name}.', '{name} wins it back.', 'Strong challenge from {name}.', 'Timed to perfection by {name}.', '{name} reads it and nicks the ball.'],
    skill: ['Lovely skill from {name}!', '{name} leaves his man for dead!', 'Silky feet from {name}.', "Oh, that's nice! {name} beats his man.", '{name} makes it look easy.'],
    foul: ['Free kick. {name} gave that away.', 'The referee blows. Foul by {name}.', 'Clumsy from {name}.', '{name} catches him late. Free kick.', 'A cynical one from {name}.'],
    foulHard: ['{name} goes in hard. That is reckless!', 'Ouch! A wild challenge from {name}.', '{name} flies in and takes the man.'],
    foulRange: ['Free kick in a dangerous position for {team}!', "That's in shooting range. {team} will fancy this.", '{name} gives away a free kick in a risky area.'],
    pen: ['PENALTY! The referee points to the spot!', "That's a penalty! {name} has given it away!", 'Penalty to {team}! A huge moment!'],
    penLate: ['A penalty, this late on! Huge!', 'PENALTY! This could decide it!'],
    penStep: ['{name} steps up to take it...', '{name} places the ball on the spot.', "It's {name} against {gk}..."],
    freeStep: ['{name} stands over the free kick...', 'This is in range for {name}...', 'The wall is set. {name} to take.'],
    yellow: ['{name} goes into the book.', 'A yellow card for {name}.', 'The referee reaches for his pocket. Yellow for {name}.', '{name} is booked.'],
    red: ['RED CARD! {name} is off!', '{name} sees red! {team} are down to {n}.', 'Off he goes! {name} has been sent off!'],
    offside: ["The flag is up. {name} strayed offside.", 'Offside. {name} went too early.'],
    corner: ['Corner to {team}.', '{team} will have a corner.', 'Out for a corner. {team} send bodies forward.', 'Corner kick. A chance for {team} to load the box.'],
    cornerLate: ['A late corner. Big chance for {team}!', '{team} have a corner. This could be their last chance.'],
    counter: ['{team} break at pace!', 'Quick counter from {team}!', '{name} is away! {team} on the break!', 'They are out in numbers! {team} countering!'],
    passing: ['{team} are keeping the ball nicely.', 'Patient build-up from {team}.', 'Lovely passing from {team}.', '{team} are making the ball do the work.'],
    pressure: ['{team} are throwing everything forward now.', 'Can {team} find an equaliser?', 'The pressure is building on {opp}.', '{team} are camped in the {opp} half.'],
    lastMin: ["We're into the final minute!", 'Time is running out!', 'Last minute of normal time.'],
    lastMinTrail: ['{trail} have one minute to save this!', 'Last chance for {trail}!'],
    lastMinLevel: ['One minute left, all square. Who wants it more?', 'Still level with a minute to go!'],
    extra: ['{n} added {mins} at the end of the half.', 'The board goes up: {n} added {mins}.'],
    extra2: ['The board goes up: {n} {mins} of added time.', "We'll have {n} more {mins}.", '{n} {mins} added on. Time for one more twist?'],
    half: ["That's half time. {score}.", 'The whistle goes for the break. {score}.', 'Half time here. {score}.'],
    halfNil: ['Half time, and no goals yet.', 'Goalless at the break.', 'Nothing to separate them at half time.'],
    full: ["It's all over! {score}.", 'Full time! {score}.', 'The final whistle goes. {score}.'],
    fullWin: ['Full time! {winner} edge it, {ls}.', "It's over! {winner} hang on to win {ls}.", 'The points go to {winner}! {ls} it ends.'],
    fullBig: ['Full time. A dominant display from {winner}, {ls}.', 'A thrashing! {winner} win {ls}.', 'Total control from {winner}. {score}.'],
    fullDraw: ['Full time. Honours even at {score}.', 'It ends all square. {score}.', 'Nothing to separate them. {score}.'],
    fullNil: ['A goalless draw. Both defences can be proud.', 'Full time, and it finishes nil-nil.'],
    fullComeback: ['What a comeback! {winner} win it {ls}!', 'From behind to win! {winner} take it {ls}!'],
    fullHero: ['Full time! {winner} win {ls}, and {name} is the hero!', "It's over! A day {name} will never forget. {score}."],
    soFirst: ['Penalties it is. {name} goes first for {team}.', 'The shootout begins. {name} steps up.'],
    soStep: ['{name} steps up for {team}.', 'Next up: {name}.', '{name} against {gk}.'],
    soWin: ['Score this and {team} win it!', '{name} can win it for {team}!'],
    soMust: ['{name} must score to keep {team} alive.', 'Miss and {team} are out. {name} to take.'],
    soSudden: ['Sudden death now. {name} steps up.', 'Sudden death! Nerves of steel needed, {name}.'],
    soScore: ['Scored!', 'Buried it!', 'No mistake from {name}.', '{name} makes it look easy.', 'Right into the corner!'],
    soMiss: ['Saved!', 'Missed!', 'The keeper guessed right!', '{name} misses! Agony!', '{gk} saves from {name}!'],
    soEnd: ['{team} win the shootout!', "It's over! {team} hold their nerve!", '{team} are through on penalties!'],
    fillNil: ['Still goalless, {min} minutes played.', '{min} minutes gone and no breakthrough yet.', 'Plenty of effort, but no goals so far.'],
    fillLead: ['{lead} lead {ls} with {min} minutes played.', 'It is {score} as we pass {min} minutes.'],
    fillLateLead: ['{lead} are {left} minutes from victory.', 'Can {trail} find something in the last {left} minutes?'],
    fillLevel: ['Level at {score}. Who will take control?', 'It is {score}, and this one is finely balanced.'],
    fillPoss: ['{team} are enjoying {poss}% of the ball.', '{team} are dominating possession, {poss}%.'],
    fillEven: ['Possession is shared pretty evenly so far.', 'A real battle in midfield.'],
    fillShots: ['{team} have had {sh} shots so far.', '{sh} attempts on goal for {team} already.'],
    fillKeeper: ['{gk} has been busy today: {n} saves already.', '{n} saves for {gk} so far. Keeping them in it.'],
    fillCrowd: ['The {fans} supporters are in full voice.', 'Listen to the noise from the {fans} fans!', 'What an atmosphere in here!'],
  };
  let clk = 0, lastClk = -99, lastKey = '', lastPrio = 0, el = null, hideT = 0;
  const queue = [], hist = [], used = new Map();
  const fresh = () => ({ match: null, maxDef: [0, 0], set: null, soTaker: null, soEnd: false, extraHalf: 0, own: null, turnT: -99, deep: false, countered: false, pass: null, passN: 0, pressT: -99, talkG: 0, kick: null, lastShot: null });
  let st = fresh();
  const has = () => typeof G !== 'undefined' && G && G.teams && G.teams.length > 1 && G.ball;
  function sync() { if (G.goals !== st.match) { st = fresh(); st.match = G.goals; queue.length = 0; lastPrio = 0; } } // new match: forget the old one

  function pick(key) { // random line, avoiding the ones heard recently
    const a = L[key]; let r = used.get(key); if (!r) used.set(key, r = []);
    const free = []; for (let i = 0; i < a.length; i++) if (!r.includes(i)) free.push(i);
    const i = free.length ? free[(Math.random() * free.length) | 0] : (Math.random() * a.length) | 0;
    r.push(i); if (r.length > Math.max(1, a.length - 1)) r.shift();
    return a[i];
  }
  function line(key, d) { // a line whose blanks can all be filled
    for (let k = 0; k < 6; k++) {
      let miss = false; const s = pick(key).replace(/\{(\w+)\}/g, (_, n) => { const v = d[n]; if (v == null || v === '') { miss = true; return ''; } return v; });
      if (!miss) return s;
    }
    const plain = L[key].filter(x => !x.includes('{')); return plain.length ? plain[(Math.random() * plain.length) | 0] : null;
  }
  function sit() {
    const A = G.teams[0], B = G.teams[1], h = G.halfLen || 1, half = G.half || 1;
    const min = Math.min(45, Math.floor(G.clock / h * 45) + 1) + (half - 1) * 45, diff = A.score - B.score;
    const lead = diff > 0 ? A : diff < 0 ? B : null;
    return { A, B, min, diff, lead, trail: lead ? (lead === A ? B : A) : null, late: half === 2 && G.clock >= h * 0.84, left: Math.max(1, 90 - min), goals: A.score + B.score };
  }
  const scoreLine = () => { const A = G.teams[0], B = G.teams[1]; return `${A.def.name} ${A.score}-${B.score} ${B.def.name}`; };
  const ls = T => { const O = G.teams[1 - T.idx]; return `${Math.max(T.score, O.score)}-${Math.min(T.score, O.score)}`; };

  // refine the sim's key with the match situation; fills the data the lines need
  function refine(key, d, s) {
    const b = G.ball, pd = G.pending;
    switch (key) {
      case 'goal': case 'goalHead': case 'goalLong': case 'goalPen': case 'og': return goalLine(key, d, s);
      case 'save': case 'bigSave': {
        const sh = b.shot || st.lastShot, keeper = G.players.find(p => p.isGK && p.name === d.name && (!sh || p.team !== sh.from.team));
        if (sh && sh.pen) { d.shooter = sh.from.name; return 'savePen'; }
        if (keeper && s.late && (s.diff === 0 || s.lead && s.lead.idx === keeper.team) && Math.random() < 0.6) later(2.4, 'f_saveLate', { name: d.name, team: keeper.T.def.name }, 1.4);
        return key;
      }
      case 'wide': case 'over': case 'post': {
        const sh = b.shot || st.lastShot;
        if (sh) { d.name = d.name || sh.from.name; d.team = sh.from.T.def.name; if (key !== 'post' && s.late && (!s.lead || s.lead !== sh.from.T) && Math.abs(s.diff) <= 1 && G.clock >= G.halfLen * 0.93) return 'missLate'; }
        return key;
      }
      case 'foul': {
        if (pd && pd.by) {
          d.name = pd.by.name; d.team = G.teams[pd.team].def.name;
          const T = G.teams[pd.team], dg = Math.hypot(T.dir * G.P.L / 2 - pd.x, pd.z);
          if (dg < G.P.L * 0.3 && Math.abs(pd.z) < G.P.PAw / 2 + 8) return 'foulRange';
          if (pd.hard) return 'foulHard';
        }
        return 'foul';
      }
      case 'pen': if (pd) { d.team = G.teams[pd.team].def.name; if (pd.by) d.name = pd.by.name; } return s.late ? 'penLate' : 'pen';
      case 'corner': if (pd) { d.team = G.teams[pd.team].def.name; if (s.late && s.trail && s.trail.idx === pd.team) return 'cornerLate'; } return 'corner';
      case 'kickoff2':
        if (s.lead && Math.abs(s.diff) >= 2) { d.lead = s.lead.def.name; d.trail = s.trail.def.name; d.ls = ls(s.lead); return 'kickoff2Lead'; }
        return s.goals === 0 ? 'kickoff2Nil' : 'kickoff2';
      case 'half': return s.goals === 0 ? 'halfNil' : 'half';
      case 'full': {
        if (!s.lead) return s.goals === 0 ? 'fullNil' : 'full' === key && Math.random() < 0.3 ? 'full' : 'fullDraw';
        d.winner = s.lead.def.name; d.ls = ls(s.lead);
        const hero = topScorer(s.lead.idx);
        if (st.maxDef[s.lead.idx] >= 2) return 'fullComeback';
        if (hero && hero.n >= 3) { d.name = hero.name; return 'fullHero'; }
        return Math.abs(s.diff) >= 3 ? 'fullBig' : 'fullWin';
      }
      case 'lastMin':
        if (s.trail && Math.abs(s.diff) === 1) { d.trail = s.trail.def.name; return 'lastMinTrail'; }
        return s.diff === 0 ? 'lastMinLevel' : 'lastMin';
      case 'soScore': case 'soMiss': {
        if (st.soTaker) d.name = st.soTaker.name;
        const D = st.soTaker ? G.teams[1 - st.soTaker.team] : null; if (D) d.gk = D.gkP.name;
        return key;
      }
      default: return key;
    }
  }
  function topScorer(team) {
    const n = {}; let best = null;
    for (const g of G.goals) if (g.team === team && !g.og) { n[g.name] = (n[g.name] || 0) + 1; if (!best || n[g.name] > best.n) best = { name: g.name, n: n[g.name] }; }
    return best;
  }
  function goalLine(key, d, s) {
    const g = G.goals[G.goals.length - 1]; if (!g) return key;
    const T = G.teams[g.team], O = G.teams[1 - g.team], mine = T.score, theirs = O.score, prev = G.goals[G.goals.length - 2];
    Object.assign(d, { name: d.name || g.name, team: T.def.name, opp: O.def.name, min: g.min, assist: g.assist || '', ls: ls(T), left: s.left });
    const tally = g.og ? 0 : G.goals.filter(x => x.team === g.team && x.name === g.name && !x.og).length; d.tally = tally;
    let main = key;
    if (!g.og) {
      if (tally === 3) main = 'goalHat'; else if (tally >= 4) main = 'goalMore';
      else if (s.late && mine === theirs + 1) main = 'goalWinner';
      else if (s.late && mine === theirs) main = 'goalLeveller';
      else if (g.min <= 3 && G.goals.length === 1 && key === 'goal') main = 'goalEarly';
    }
    let next;
    if (st.maxDef[g.team] >= 2 && mine === theirs) next = 'f_comebackLevel';
    else if (st.maxDef[g.team] >= 2 && mine === theirs + 1) next = 'f_comebackLead';
    else if (prev && prev.team !== g.team && g.min - prev.min <= 2) next = 'f_quickReply';
    else if (G.half === 1 && G.clock >= G.halfLen * 43 / 45 && Math.random() < 0.7) next = 'f_beforeHalf';
    else if (tally === 2) next = 'f_brace';
    else if (mine - theirs >= 3) next = 'f_rout';
    else if (theirs - mine >= 2) next = 'f_consolation';
    else if (theirs - mine === 1) next = 'f_pullBack';
    else if (mine === theirs) next = 'f_equal';
    else if (s.late) next = 'f_holdOn';
    else if (G.goals.length === 1) next = 'f_opener';
    else if (mine - theirs === 2) next = 'f_twoClear';
    else next = 'f_lead';
    if (g.assist && !g.og && Math.random() < 0.35 && /f_(lead|opener|twoClear|rout|equal)/.test(next)) next = 'f_assist';
    later(2.7, next, Object.assign({}, d), 2);
    return main;
  }
  function soResult(k) { // same rules as the sim's shootout
    const a = k[0].reduce((x, y) => x + y, 0), b = k[1].reduce((x, y) => x + y, 0), na = k[0].length, nb = k[1].length;
    if (na <= 5 && nb <= 5) { if (a + (5 - na) < b) return 1; if (b + (5 - nb) < a) return 0; if (na === 5 && nb === 5 && a !== b) return a > b ? 0 : 1; return -1; }
    return na === nb && a !== b ? (a > b ? 0 : 1) : -1;
  }
  function soStakes(tk, T, D) {
    const k = G.so.k, me = T.idx, ifKick = sc => { const kk = [k[0].slice(), k[1].slice()]; kk[me].push(sc ? 1 : 0); return soResult(kk); };
    const d = { name: tk.name, team: T.def.name, opp: D.def.name, gk: D.gkP.name };
    const key = k[0].length + k[1].length === 0 ? 'soFirst' : ifKick(true) === me ? 'soWin' : ifKick(false) === 1 - me ? 'soMust' : k[0].length >= 5 && k[1].length >= 5 ? 'soSudden' : 'soStep';
    later(0.5, key, d, 2);
  }

  function say(key, data, prio) {
    const d = Object.assign({}, data || {}); prio = prio == null ? 1 : prio;
    try { if (typeof Sound !== 'undefined' && Sound.onEvent) Sound.onEvent(key, d); } catch (e) { /* the crowd never breaks the match */ }
    if (!has()) return;
    sync(); if (G.demo) return;
    if ((key === 'kickoff' || key === 'kickoff2') && G.phase === 'intro') { st.kick = { key, d, prio }; return; } // wait for the walk-out to finish
    const s = sit();
    d.score = scoreLine(); d.home = s.A.def.name; d.away = s.B.def.name; if (d.min == null) d.min = s.min; if (d.left == null) d.left = s.left;
    let k2 = key; try { k2 = refine(key, d, s); } catch (e) { k2 = key; }
    if (!L[k2]) k2 = key; if (!L[k2]) return;
    // big moments always get through; smaller talk waits its turn
    const since = clk - lastClk;
    if (prio < 2 && since < 2.6) return;
    if (prio < lastPrio && since < 3.4) return;
    if (k2 === lastKey && since < 9 && prio < 2) return;
    const txt = line(k2, d); if (!txt) return;
    lastClk = clk; lastKey = k2; lastPrio = prio; st.talkG = G.t;
    hist.push(`${G.t.toFixed(1)} [${k2}] ${txt}`); if (hist.length > 40) hist.shift();
    el = el || document.getElementById('comm'); if (!el) return;
    const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    let html = esc(txt);
    if (window.innerWidth < 700 && txt.length > 34) { // the caption doesn't wrap: on phones split long lines at the space nearest the middle
      let cut = -1; for (let i = 0; i < txt.length; i++) if (txt[i] === ' ' && (cut < 0 || Math.abs(i - txt.length / 2) < Math.abs(cut - txt.length / 2))) cut = i;
      if (cut > 0) html = esc(txt.slice(0, cut)) + '<br>' + esc(txt.slice(cut + 1));
    }
    el.innerHTML = '<b>●</b> ' + html;
    el.className = ''; void el.offsetWidth; el.className = 'on'; hideT = Math.min(5, 2.4 + txt.length * 0.04);
  }
  function later(delay, key, d, prio = 1) {
    if (!key || key === 'equal' || key === 'lead') return; // the goal line schedules its own, smarter follow-up
    queue.push({ at: clk + delay, key, d, prio });
  }

  // things the sim doesn't announce
  function watch() {
    const b = G.ball, ph = G.phase, P = G.P;
    for (let k = 0; k < 2; k++) st.maxDef[k] = Math.max(st.maxDef[k], G.teams[1 - k].score - G.teams[k].score);
    if (G.demo) return;
    if (st.kick && ph !== 'intro') { const q = st.kick; st.kick = null; say(q.key, q.d, q.prio); }
    if (b.shot) st.lastShot = b.shot;
    if (G.extra != null && st.extraHalf !== G.half && G.phase !== 'whistle') { st.extraHalf = G.half; say(G.half === 2 ? 'extra2' : 'extra', { n: G.extra, mins: G.extra === 1 ? 'minute' : 'minutes' }, 1.2); }
    if (ph === 'set' && G.set && G.set !== st.set) {
      st.set = G.set; const tk = G.set.taker, T = G.teams[G.set.team], D = G.teams[1 - G.set.team];
      if (tk && G.set.type === 'penalty') { if (G.so) { st.soTaker = tk; soStakes(tk, T, D); } else later(0.7, 'penStep', { name: tk.name, gk: D.gkP.name, team: T.def.name }, 1.6); }
      else if (tk && G.set.type === 'free' && G.set.wall && !G.training) later(0.8, 'freeStep', { name: tk.name, team: T.def.name }, 1.1);
    }
    if (ph === 'soEnd' && G.so && !st.soEnd && G.so.winner >= 0) { st.soEnd = true; later(1.4, 'soEnd', { team: G.teams[G.so.winner].def.name }, 2); }
    if (ph !== 'play' || G.training || G.so) return;
    // possession changes, counter-attacks, passing moves
    const own = b.owner ? b.owner.team : b.holder ? b.holder.team : null;
    if (own != null && own !== st.own) { st.own = own; st.turnT = G.t; st.deep = b.x * G.teams[own].dir < -P.L * 0.1; st.countered = false; st.passN = 0; }
    if (b.pass && b.pass !== st.pass) { st.pass = b.pass; if (b.pass.from.team === st.own && b.pass.to) { st.passN++; if (st.passN === 8 || st.passN === 14) say('passing', { team: G.teams[st.own].def.name }, 0.5); } }
    if (st.deep && !st.countered && b.owner && b.owner.team === st.own && G.t - st.turnT < 7 && b.x * G.teams[st.own].dir > P.L * 0.2) {
      st.countered = true; say('counter', { team: G.teams[st.own].def.name, name: b.owner.name }, 0.8);
    }
    const s = sit();
    if (s.late && s.trail && Math.abs(s.diff) <= 1 && b.owner && b.owner.team === s.trail.idx && G.t - st.pressT > 40 && b.x * s.trail.dir > P.L * 0.2) {
      st.pressT = G.t; say('pressure', { team: s.trail.def.name, opp: G.teams[1 - s.trail.idx].def.name }, 0.6);
    }
    if (G.t - st.talkG > 34 && clk - lastClk > 24) { st.talkG = G.t; filler(s); }
  }
  function filler(s) { // a quiet spell: the state of the game, the stats, the keepers, the crowd (never the same topic twice running)
    const d = { min: s.min, left: s.left }, a = G.stats[0], c = G.stats[1], pt = a.poss + c.poss, opts = ['state'];
    const sg = typeof Sound !== 'undefined' && Sound.state && Sound.state.song;
    if (pt > 40) opts.push('poss');
    if (a.shots + c.shots > 3) opts.push('shots');
    if (a.saves + c.saves > 1) opts.push('keeper');
    if (sg && sg.sec != null) opts.push('crowd', 'crowd');
    const pool = opts.filter(o => o !== st.fillLast), kind = pool.length ? pool[(Math.random() * pool.length) | 0] : 'state';
    st.fillLast = kind;
    let key;
    if (kind === 'poss') { const k = a.poss >= c.poss ? 0 : 1; d.team = G.teams[k].def.name; d.poss = Math.round(G.stats[k].poss / pt * 100); key = d.poss < 56 ? 'fillEven' : 'fillPoss'; }
    else if (kind === 'shots') { const k = a.shots >= c.shots ? 0 : 1; d.team = G.teams[k].def.name; d.sh = G.stats[k].shots; key = 'fillShots'; }
    else if (kind === 'keeper') { const k = a.saves >= c.saves ? 0 : 1; d.gk = G.teams[k].gkP.name; d.n = G.stats[k].saves; key = 'fillKeeper'; }
    else if (kind === 'crowd') { d.fans = G.teams[sg.sec].def.name; key = 'fillCrowd'; }
    else if (s.goals === 0) key = 'fillNil';
    else if (s.lead) { d.lead = s.lead.def.name; d.trail = s.trail.def.name; d.ls = ls(s.lead); key = s.late ? 'fillLateLead' : 'fillLead'; }
    else key = 'fillLevel';
    say(key, d, 0.3);
  }
  function update(dt) {
    clk += Math.min(0.25, dt || 0);
    if (hideT > 0 && (hideT -= dt) <= 0 && el) el.className = '';
    if (has()) sync();
    for (let i = 0; i < queue.length; i++) if (queue[i].at <= clk) { const q = queue.splice(i--, 1)[0]; say(q.key, q.d, q.prio); }
    if (has()) watch();
  }
  const score = () => (has() ? scoreLine() : '');
  return { say, later, update, score, get history() { return hist.slice(); }, lines: L };
})();
window.Comm = Comm;

(function () {
  'use strict';
  const D = window.WOTR_DATA, AI = window.ShadowAI;
  const KEY = 'wotr-shadow-ai-v1';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const L = AI.FACE_LABEL;

  // ---------- state ----------
  function newGame() {
    return {
      turn: 1, phase: 'start', over: null,
      minions: { saruman: false, witchking: false, mouth: false },
      nations: clone(D.nations), fpNations: clone(D.fpNations),
      vp: { shadow: 0, fp: 0 },
      fellowship: { zone: 0, region: 'Rivendell', progress: 0, corruption: 0, revealed: false, companions: 7, movesThisTurn: 0 },
      hunt: { allocated: 0, eyes: 0 }, huntDecision: null, huntRoll: null,
      pool: [], rolled: [], manual: [], used: 0, sugg: null, excluded: [],
      fronts: clone(D.fronts), hand: { char: 0, strat: 0 },
      settings: { manualRoll: false }, ui: { edit: false },
      battle: null, log: [],
    };
  }
  // Saved state from an older version: fill in new fields and skip removed phases.
  function upgrade(s) {
    if (!s) return null;
    s.settings = s.settings || { manualRoll: false };
    s.ui = s.ui || { edit: false };
    s.rolled = s.rolled || []; s.manual = s.manual || []; s.used = s.used || 0;
    if (['fellowship', 'hunt', 'roll'].includes(s.phase)) s.phase = 'start';
    // Names come from data.js (so a saved game picks up the current language).
    for (const k of Object.keys(s.nations)) if (D.nations[k]) s.nations[k].name = D.nations[k].name;
    for (const k of Object.keys(s.fpNations)) if (D.fpNations[k]) s.fpNations[k].name = D.fpNations[k].name;
    for (const f of s.fronts) {
      const d = D.fronts.find((x) => x.id === f.id);
      if (!d) continue;
      f.name = d.name; f.staging = d.staging;
      f.targets.forEach((t, i) => { if (d.targets[i]) t.name = d.targets[i].name; });
    }
    // Stale suggestions/advice hold old text: rebuild them.
    s.sugg = null; s.excluded = [];
    if (s.huntDecision) s.huntDecision = null;
    if (s.battle && s.battle.front) {
      const f = s.fronts.find((x) => x.id === s.battle.front);
      const t = f && f.targets[f.ti];
      if (t) s.battle.targetName = t.name;
    }
    return s;
  }
  function load() { try { const j = localStorage.getItem(KEY); return j ? upgrade(JSON.parse(j)) : null; } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
  let S = load() || newGame();
  let tab = 'turn';

  // The Shadow's Action Die: one of each face. Change here if your die looks different.
  const DIE_FACES = AI.ROLL_FACES;
  const rollDie = () => DIE_FACES[Math.floor(Math.random() * DIE_FACES.length)];
  const d6 = () => 1 + Math.floor(Math.random() * 6);
  const actionDice = () => Math.max(0, AI.diceTotal(S) - S.hunt.allocated);
  const dieChips = (faces) => faces.map((d) => `<span class="die">${L[d]}</span>`).join('');

  const log = (msg) => S.log.unshift({ turn: S.turn, msg });
  const getP = (p) => p.split('.').reduce((o, k) => o[k], S);
  function setP(p, v) { const ks = p.split('.'), last = ks.pop(); ks.reduce((o, k) => o[k], S)[last] = v; }
  const front = (id) => S.fronts.find((f) => f.id === id);

  function checkVictory() {
    if (S.over) return;
    if (S.vp.shadow >= 10) S.over = 'The Shadow wins a military victory (10 VP)!';
    else if (S.fellowship.corruption >= 12) S.over = 'The Ring-bearers are corrupted – the Shadow wins!';
    else if (S.vp.fp >= 4) S.over = 'The Free Peoples win a military victory (4 VP).';
    if (S.over) log('GAME OVER: ' + S.over);
  }

  // ---------- small UI building blocks ----------
  function stepper(path, min = 0, max = 99) {
    const v = getP(path);
    return `<span class="step"><button data-act="step" data-path="${path}" data-d="-1" data-min="${min}" data-max="${max}">−</button>` +
      `<span>${v}</span><button data-act="step" data-path="${path}" data-d="1" data-min="${min}" data-max="${max}">+</button></span>`;
  }
  const check = (path) => `<input type="checkbox" data-path="${path}" ${getP(path) ? 'checked' : ''}>`;
  const field = (label, ctrl) => `<div class="field"><span>${label}</span>${ctrl}</div>`;
  const btn = (act, label, cls = '', extra = '') => `<button class="btn ${cls}" data-act="${act}" ${extra}>${label}</button>`;
  function select(path, options, num = true) {
    const v = getP(path);
    return `<select data-path="${path}" ${num ? 'data-num="1"' : ''}>` +
      options.map(([val, lab]) => `<option value="${val}" ${val == v ? 'selected' : ''}>${esc(lab)}</option>`).join('') + '</select>';
  }
  // Grouped region list; picking a region also sets the AI stage (fellowship.zone).
  function zoneSelect() {
    const f = S.fellowship;
    const cur = f.region || D.zones[f.zone].regions[0];
    return '<select data-path="fellowship.region">' + D.zones.map((z) =>
      `<optgroup label="${esc(z.label)}">` + z.regions.map((r) =>
        `<option value="${esc(r)}" ${r === cur ? 'selected' : ''}>${esc(r)}</option>`).join('') + '</optgroup>').join('') +
      '</select>';
  }
  const stageOf = (region) => Math.max(0, D.zones.findIndex((z) => z.regions.includes(region)));

  function fellowshipFields() {
    return field('Where is the Fellowship?', zoneSelect()) +
      field('Progress (hidden)', stepper('fellowship.progress', 0, 12)) +
      field('Corruption', stepper('fellowship.corruption', 0, 12)) +
      field('Companions left', stepper('fellowship.companions', 0, 8)) +
      field('Revealed', check('fellowship.revealed'));
  }

  // ---------- status ----------
  function renderStatus() {
    const f = S.fellowship;
    document.getElementById('status').innerHTML =
      `<span>Turn <b>${S.turn}</b></span><span>Shadow VP <b>${S.vp.shadow}</b>/10</span>` +
      `<span>Free Peoples VP <b>${S.vp.fp}</b>/4</span><span>Corruption <b>${f.corruption}</b>/12</span>` +
      `<span>Hand <b>${AI.handSize(S)}</b></span>`;
  }

  // ---------- Turn tab ----------
  function renderTurn() {
    if (S.over) return `<div class="card win">${esc(S.over)}<br><br>${btn('newGame', 'New game', 'primary')}</div>`;

    if (S.phase === 'start') {
      return `<div class="card"><h2>Turn ${S.turn}</h2>
        <p class="muted">Check the setup in the <b>State</b> tab before the first turn. When the turn starts, the Shadow draws 2 cards,
        puts dice in the Hunt Box and rolls the rest – all in one step.</p>
        ${field("I roll the Shadow's dice physically", check('settings.manualRoll'))}
        <br>${btn('startTurn', 'Start turn', 'primary')}</div>`;
    }

    if (S.phase === 'manualRoll') {
      const need = actionDice();
      return `<div class="card"><h2>Turn ${S.turn} – enter the roll</h2>
        <p>The Shadow puts <span class="big">${S.hunt.allocated}</span> dice in the Hunt Box.</p>
        ${whyHunt()}
        <p class="muted">Roll <b>${need}</b> dice and click once per die. Eyes go to the Hunt Box automatically.</p>
        <div class="row">${AI.ROLL_FACES.map((f) => btn('addFace', L[f], '', `data-face="${f}"`)).join('')}</div>
        <p>${S.manual.map((f, i) => `<button class="die" data-act="removeFace" data-i="${i}" title="Remove">${L[f]} ✕</button>`).join('')}
          <span class="muted">${S.manual.length} / ${need}</span></p>
        ${field('Dice in the Hunt Box', stepper('hunt.allocated', 0, AI.diceTotal(S)))}
        <br>${btn('autoRollNow', 'Let the app roll instead')}</div>`;
    }

    return renderActions();
  }

  function whyHunt() {
    const d = S.huntDecision;
    if (!d) return '';
    return `<details><summary class="muted">Why ${d.n} in the Hunt?</summary><ul class="why">${d.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>`;
  }

  function overviewCard() {
    const huntDice = S.hunt.allocated + S.hunt.eyes;
    let out = `<div class="card"><div class="row spread"><h2>Turn ${S.turn}</h2>${btn('toggleEdit', S.ui.edit ? 'Close' : 'Edit', 'small')}</div>
      <p>Hunt Box: <b>${huntDice}</b> (${S.hunt.allocated} placed${S.hunt.eyes ? ` + ${S.hunt.eyes} Eye` : ''}).
        Left: ${S.pool.length ? dieChips(S.pool) : '<span class="muted">no dice</span>'}</p>
      ${whyHunt()}`;
    if (S.ui.edit) {
      out += S.used
        ? '<p class="muted">Dice have already been used – the Hunt and the roll cannot be changed this turn.</p>'
        : `${field('Dice in the Hunt Box (re-rolls)', stepper('hunt.allocated', 0, AI.diceTotal(S)))}
           ${field("I roll the Shadow's dice physically", check('settings.manualRoll'))}
           <div class="row" style="margin:8px 0">${btn('reroll', S.settings.manualRoll ? 'Enter the roll' : 'Re-roll', 'small')}</div>`;
      out += `<h3>The Fellowship</h3>${fellowshipFields()}`;
    }
    return out + '</div>';
  }

  function renderActions() {
    let out = '';
    if (AI.handSize(S) > 6) {
      out += `<div class="card ai"><div class="title">Hand limit</div><p>${AI.DISCARD_ADVICE}</p>
        <div class="row">${btn('discard', 'Discard a Character card', '', 'data-type="char"')}${btn('discard', 'Discard a Strategy card', '', 'data-type="strat"')}</div></div>`;
    }
    out += overviewCard();
    if (S.huntRoll) out += renderHuntRoll();

    if (S.pool.length) {
      if (!S.sugg) newSuggestions();
      const c = S.sugg[0];
      out += c
        ? `<div class="card ai"><p class="muted">Once the Free Peoples have made their move:</p>
            <div class="row"><span class="die hl">${L[c.die]}</span></div>
            <div class="title">${esc(c.title)}</div><p>${esc(c.text)}</p>
            <div class="row">${btn('done', 'Done', 'primary')}${btn('skip', 'Not possible')}</div></div>`
        : `<div class="card ai"><div class="title">No more suggestions</div>
            <p>Choose which die the Shadow uses and make any move with it.</p>
            <div class="row">${[...new Set(S.pool)].map((d) => btn('useDie', L[d], '', `data-die="${d}"`)).join('')}</div></div>`;
    } else {
      out += `<div class="card ai"><div class="title">The Shadow has no dice left</div>
        <p class="muted">Let the Free Peoples use their last dice, then the turn is over.</p>
        ${btn('endTurn', `End turn ${S.turn} → start turn ${S.turn + 1}`, 'primary')}</div>`;
    }

    out += `<div class="card"><h3 style="margin-top:0">During the Free Peoples' moves</h3><div class="row">
      ${btn('huntOpen', 'The Fellowship moved')}
      ${btn('defendOpen', 'The Free Peoples attack')}
      ${S.pool.length ? btn('endTurn', 'End turn', 'small') : ''}</div></div>`;
    return out;
  }

  const huntHits = (r) => r.first.concat(r.re).filter((v) => v + r.bonus >= 6).length;

  function renderHuntRoll() {
    const h = S.huntRoll;
    const close = btn('huntClose', '✕', 'small');
    const after = `${field('Corruption', stepper('fellowship.corruption', 0, 12))}
      ${field('Revealed', check('fellowship.revealed'))}
      ${field('Companions left', stepper('fellowship.companions', 0, 8))}`;
    if (h.mordor) {
      return `<div class="card ai"><div class="row spread"><div class="title">Hunt in Mordor</div>${close}</div>
        <p>No hunt roll. Draw a Hunt tile for the step and apply it.</p>${after}</div>`;
    }
    if (!h.result) {
      return `<div class="card"><div class="row spread"><span>The Fellowship moved – no dice in the Hunt Box, no hunt.</span>${close}</div></div>`;
    }
    const r = h.result, hits = huntHits(r);
    const die = (v) => `<span class="die ${v + r.bonus >= 6 ? 'hl' : ''}">${v}</span>`;
    const misses = r.first.filter((v) => v + r.bonus < 6).length;
    const reBtns = !r.re.length && misses
      ? `<p class="muted">Re-roll if a Shadow army, Nazgûl or Shadow stronghold is in the Fellowship's region:</p>
         <div class="row">${[1, 2, 3].filter((n) => n <= misses).map((n) => btn('huntReroll', `Re-roll ${n}`, 'small', `data-n="${n}"`)).join('')}</div>` : '';
    return `<div class="card ai"><div class="row spread"><div class="title">Hunt: ${hits ? `Hit! (${hits})` : 'Miss'}</div>${close}</div>
      <p>${r.first.map(die).join('')}${r.re.length ? ' re-roll: ' + r.re.map(die).join('') : ''}
        <span class="muted">hit on 6+${r.bonus ? ` (+${r.bonus} for earlier moves)` : ''}</span></p>
      ${hits ? `<p><b>Draw a Hunt tile.</b> Eye tiles = ${hits} damage.</p>${after}` : ''}${reBtns}</div>`;
  }

  // ---------- State tab ----------
  function renderState() {
    const nat = Object.keys(S.nations).map((k) =>
      field(`${esc(S.nations[k].name)} ${S.nations[k].war ? '<span class="pill war">at war</span>' : ''}`,
        `<span class="row">steps left ${stepper(`nations.${k}.step`, 0, 3)} war ${check(`nations.${k}.war`)}</span>`)).join('');
    const fpn = Object.keys(S.fpNations).map((k) => field(esc(S.fpNations[k].name) + ' at war', check(`fpNations.${k}.war`))).join('');
    const minions = Object.keys(S.minions).map((k) => field(AI.MINION_NAME[k] + ' in play', check(`minions.${k}`))).join('');

    const fronts = S.fronts.map((f, i) => {
      const t = AI.target(f);
      const tSel = select(`fronts.${i}.ti`, f.targets.map((x, j) => [j, x.name + (x.captured ? ' (captured)' : '')]).concat([[f.targets.length, '– no targets left –']]));
      const tDef = t ? `<h3>Defenders in ${esc(t.name)}</h3>
        ${field('Regular', stepper(`fronts.${i}.targets.${f.ti}.def.reg`, 0, 10))}
        ${field('Elite', stepper(`fronts.${i}.targets.${f.ti}.def.elite`, 0, 10))}
        ${field('Leaders', stepper(`fronts.${i}.targets.${f.ti}.def.leaders`, 0, 6))}` : '';
      const caps = f.targets.map((x, j) => field(`${esc(x.name)} captured (${x.vp} VP)`, check(`fronts.${i}.targets.${j}.captured`))).join('');
      return `<div class="card"><h2>${esc(f.name)} <span class="pill ${S.nations[f.nation].war ? 'war' : ''}">${esc(S.nations[f.nation].name)}</span></h2>
        <p class="muted">${esc(f.staging)}</p>
        ${field('Regular', stepper(`fronts.${i}.army.reg`, 0, 10))}
        ${field('Elite', stepper(`fronts.${i}.army.elite`, 0, 10))}
        ${field('Leaders (Nazgûl)', stepper(`fronts.${i}.army.leaders`, 0, 9))}
        ${field('Steps left to the target', stepper(`fronts.${i}.dist`, 0, 8))}
        ${field('Besieging the target', check(`fronts.${i}.siege`))}
        ${field('Current target', tSel)}${tDef}<h3>Targets</h3>${caps}</div>`;
    }).join('');

    return `<div class="card"><h2>Victory Points</h2>
        ${field('Shadow', stepper('vp.shadow', 0, 20))}${field('Free Peoples', stepper('vp.fp', 0, 10))}
        <br>${btn('ringDestroyed', 'The Ring was destroyed')}</div>
      <div class="card"><h2>The Fellowship</h2>${fellowshipFields()}</div>
      <div class="card"><h2>The Shadow</h2>
        <p class="muted">${AI.diceTotal(S)} Action Dice per turn.</p>${minions}
        ${field('Character cards in hand', stepper('hand.char', 0, 12))}${field('Strategy cards in hand', stepper('hand.strat', 0, 12))}
        <h3>Political Track</h3>${nat}<h3>Free Peoples nations</h3>${fpn}</div>
      ${fronts}
      <div class="card">${btn('newGame', 'New game (reset everything)')}</div>`;
  }

  // ---------- Battle tab ----------
  function sideFields(prefix, label) {
    return `<h3>${label}</h3>
      ${field('Regular', stepper(prefix + '.reg', 0, 10))}${field('Elite', stepper(prefix + '.elite', 0, 10))}
      ${field('Leaders', stepper(prefix + '.leaders', 0, 9))}`;
  }
  function renderBattle() {
    const b = S.battle;
    if (!b) {
      return `<div class="card"><h2>No battle in progress</h2>
        <p class="muted">Attacks normally start from an AI suggestion, but can also be started here.</p>
        <div class="row">${S.fronts.filter((f) => AI.target(f)).map((f) => btn('battleAttack', 'Attack from ' + esc(f.name), '', `data-front="${f.id}"`)).join('')}</div>
        <br>${btn('defendOpen', 'The Free Peoples attack the Shadow')}</div>`;
    }
    const adv = AI.battleAdvice(b);
    const terr = select('battle.terrain', [['field', 'Open field'], ['city', 'City'], ['fortification', 'Fortification'], ['stronghold', 'Stronghold (siege)']], false);
    const atk = b.mode === 'attack';
    const res = atk
      ? `${btn('battleWin', 'Target captured', 'primary')}${btn('battleSiege', 'Defender retreated into the stronghold')}${btn('battleStop', 'Attack ceased')}`
      : `${field('Update front afterwards', select('battle.front', [['', '– none –']].concat(S.fronts.map((f) => [f.id, f.name])), false))}
         ${btn('battleEnd', 'Battle is over', 'primary')}`;
    return `<div class="card"><h2>${atk ? 'The Shadow attacks ' + esc(b.targetName || '') : 'The Free Peoples attack'}</h2>
        ${field('Terrain', terr)}
        ${!atk ? field('The Shadow can retreat into a stronghold', check('battle.retreatToStronghold')) : ''}
        ${sideFields('battle.att', atk ? 'Shadow (attacker)' : 'Free Peoples (attacker)')}
        ${sideFields('battle.def', atk ? 'Free Peoples (defender)' : 'Shadow (defender)')}</div>
      <div class="card ai"><div class="title">AI battle decision</div>
        ${adv.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
        <p class="muted">Update the units after each round and the advice is recalculated.</p></div>
      <div class="card"><div class="row">${res}${btn('battleCancel', 'Cancel')}</div></div>`;
  }

  function renderLog() {
    if (!S.log.length) return '<div class="card muted">Nothing has happened yet.</div>';
    return `<div class="card log">${S.log.map((l) => `<div><span class="t">T${l.turn}</span>${esc(l.msg)}</div>`).join('')}</div>`;
  }

  // ---------- rendering ----------
  function render() {
    renderStatus();
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const html = { turn: renderTurn, state: renderState, battle: renderBattle, log: renderLog }[tab]();
    document.getElementById('app').innerHTML = html;
    save();
  }

  // ---------- actions ----------
  function newSuggestions() { S.sugg = AI.suggest(S, S.pool, S.excluded); }

  // The roll is done: Eyes go to the Hunt Box, the rest become the Shadow's dice.
  function setRoll(faces) {
    S.rolled = faces.slice();
    S.pool = faces.filter((f) => f !== 'eye');
    S.hunt.eyes = faces.length - S.pool.length;
    S.sugg = null; S.excluded = [];
    const counts = AI.ROLL_FACES.filter((f) => faces.includes(f)).map((f) => `${faces.filter((x) => x === f).length}× ${L[f]}`);
    log(`Roll: ${counts.join(', ') || 'no dice'}.`);
    S.phase = 'actions';
  }
  function beginRoll() {
    S.pool = []; S.sugg = null; S.excluded = []; S.hunt.eyes = 0;
    if (S.settings.manualRoll) { S.manual = []; S.phase = 'manualRoll'; finishManual(); }
    else setRoll(Array.from({ length: actionDice() }, rollDie));
  }
  function finishManual() { if (S.manual.length >= actionDice()) setRoll(S.manual.slice(0, actionDice())); }

  function startBattle(f) {
    const t = AI.target(f);
    S.battle = {
      mode: 'attack', front: f.id, targetName: t.name,
      att: clone(f.army), def: clone(t.def),
      terrain: f.siege ? 'stronghold' : (t.type === 'stronghold' ? 'field' : t.type),
    };
    tab = 'battle';
  }
  function closeBattle() { S.battle = null; tab = 'turn'; }

  const actions = {
    step(el) {
      const p = el.dataset.path, d = +el.dataset.d;
      const v = Math.min(+el.dataset.max, Math.max(+el.dataset.min, getP(p) + d));
      setP(p, v);
      onStateEdit(p);
    },
    newGame() {
      if (!confirm('Reset and start a new game?')) return;
      const settings = S.settings; S = newGame(); S.settings = settings; tab = 'turn';
    },
    startTurn() {
      S.hand.char++; S.hand.strat++;
      S.fellowship.movesThisTurn = 0;
      S.huntRoll = null; S.used = 0; S.ui.edit = false;
      S.huntDecision = AI.decideHunt(S);
      S.hunt = { allocated: S.huntDecision.n, eyes: 0 };
      log(`Turn ${S.turn} starts. The Shadow draws 2 cards (hand ${AI.handSize(S)}) and puts ${S.hunt.allocated} dice in the Hunt Box.`);
      beginRoll();
    },
    discard(el) { const t = el.dataset.type; if (S.hand[t] > 0) { S.hand[t]--; log('The Shadow discards a ' + (t === 'char' ? 'Character card' : 'Strategy card') + '.'); } },
    toggleEdit() { S.ui.edit = !S.ui.edit; },
    reroll() { beginRoll(); },
    autoRollNow() { S.settings.manualRoll = false; beginRoll(); },
    addFace(el) { S.manual.push(el.dataset.face); finishManual(); },
    removeFace(el) { S.manual.splice(+el.dataset.i, 1); },
    done() {
      const c = S.sugg[0];
      AI.applyEffect(S, c.effect);
      S.pool.splice(S.pool.indexOf(c.die), 1);
      S.used++;
      log(`${L[c.die]}: ${c.title}.`);
      S.sugg = null; S.excluded = []; S.huntRoll = null;
      if (c.effect.type === 'battle') startBattle(front(c.effect.front));
      checkVictory();
    },
    skip() { S.excluded.push(S.sugg[0].id); newSuggestions(); },
    useDie(el) {
      const d = el.dataset.die;
      S.pool.splice(S.pool.indexOf(d), 1);
      S.used++;
      log(`${L[d]}: free move.`);
      S.sugg = null; S.excluded = [];
    },
    // The Fellowship moved: advance and roll the hunt right away.
    huntOpen() {
      const mordor = AI.inMordor(S);
      const bonus = S.fellowship.movesThisTurn;
      if (!mordor && !S.fellowship.revealed) S.fellowship.progress++;
      S.fellowship.movesThisTurn++;
      const dice = Math.min(5, S.hunt.allocated + S.hunt.eyes);
      const result = !mordor && dice ? { first: Array.from({ length: dice }, d6), re: [], bonus } : null;
      S.huntRoll = { mordor, result };
      if (mordor) log('The Fellowship moves in Mordor – draw a Hunt tile.');
      else if (!result) log('The Fellowship moved. No hunt (no dice).');
      else log(`The Fellowship moved. Hunt: ${huntHits(result) ? huntHits(result) + ' hit(s)' : 'miss'}.`);
      S.sugg = null; S.excluded = [];
    },
    huntReroll(el) {
      const r = S.huntRoll.result;
      const misses = r.first.filter((v) => v + r.bonus < 6).length;
      r.re = Array.from({ length: Math.min(misses, +el.dataset.n) }, d6);
      log(`Hunt after re-roll: ${huntHits(r) ? huntHits(r) + ' hit(s)' : 'miss'}.`);
    },
    huntClose() { S.huntRoll = null; },
    defendOpen() {
      S.battle = { mode: 'defend', front: '', att: { reg: 3, elite: 0, leaders: 1 }, def: { reg: 3, elite: 0, leaders: 0 }, terrain: 'field', retreatToStronghold: false };
      tab = 'battle';
    },
    battleAttack(el) { startBattle(front(el.dataset.front)); },
    battleWin() {
      const b = S.battle, f = front(b.front), t = AI.target(f);
      f.army = clone(b.att);
      t.captured = true; t.def = { reg: 0, elite: 0, leaders: 0 };
      S.vp.shadow += t.vp;
      f.ti++; f.siege = false; f.dist = AI.target(f) ? 2 : 0;
      log(`The Shadow captures ${t.name} (+${t.vp} VP, ${S.vp.shadow} total).`);
      closeBattle(); checkVictory();
    },
    battleSiege() {
      const b = S.battle, f = front(b.front), t = AI.target(f);
      f.army = clone(b.att); t.def = clone(b.def); f.siege = true; f.dist = 0;
      log(`The Shadow besieges ${t.name}.`);
      closeBattle();
    },
    battleStop() {
      const b = S.battle, f = front(b.front), t = AI.target(f);
      f.army = clone(b.att); t.def = clone(b.def);
      log(`The attack on ${t.name} ceased.`);
      closeBattle();
    },
    battleEnd() {
      const b = S.battle;
      if (b.front) front(b.front).army = clone(b.def);
      log('The Free Peoples attacked a Shadow army.');
      closeBattle();
    },
    battleCancel() { closeBattle(); },
    endTurn() {
      if (S.pool.length && !confirm('The Shadow has dice left. End the turn anyway?')) return;
      checkVictory();
      log(`Turn ${S.turn} over.`);
      S.turn++; S.phase = 'start'; S.pool = []; S.sugg = null; S.huntRoll = null;
      if (!S.over) actions.startTurn();
    },
    ringDestroyed() { if (confirm('Was the Ring destroyed?')) { S.ring = true; S.over = 'The Ring is destroyed – the Free Peoples win.'; log(S.over); tab = 'turn'; } },
  };

  // The state was edited by hand: old suggestions may be stale.
  function onStateEdit(path) {
    if (path === 'hunt.allocated') {
      if (S.phase === 'manualRoll') { S.manual = S.manual.slice(0, actionDice()); finishManual(); }
      else if (S.phase === 'actions' && !S.used) beginRoll();
      return;
    }
    if (path === 'fellowship.region') S.fellowship.zone = stageOf(S.fellowship.region);
    if (!/^(battle|hunt|settings|ui)/.test(path)) { S.sugg = null; S.excluded = []; }
    if (/^fronts\.\d+\.ti$/.test(path)) { const f = S.fronts[+path.split('.')[1]]; f.siege = false; }
    if (/^(vp|fellowship\.corruption)/.test(path)) { if (!S.ring) S.over = null; checkVictory(); }
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; render(); return; }
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled && actions[a.dataset.act]) { actions[a.dataset.act](a); render(); }
  });
  document.addEventListener('change', (e) => {
    const el = e.target, p = el.dataset.path;
    if (!p) return;
    setP(p, el.type === 'checkbox' ? el.checked : el.dataset.num ? Number(el.value) : el.value);
    onStateEdit(p);
    render();
  });

  render();
})();

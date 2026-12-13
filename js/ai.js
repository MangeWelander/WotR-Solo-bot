// Shadow AI – pure decision logic without UI. Works in the browser and in Node (for tests).
(function (root, factory) {
  const AI = factory();
  if (typeof module === 'object' && module.exports) module.exports = AI;
  else root.ShadowAI = AI;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let rng = Math.random;
  const d6 = () => 1 + Math.floor(rng() * 6);

  const FACE_LABEL = {
    character: 'Character', army: 'Army', muster: 'Muster',
    muster_army: 'Muster/Army', event: 'Event', eye: 'Eye',
  };
  const ROLL_FACES = ['character', 'army', 'muster', 'muster_army', 'event', 'eye'];
  const MINION_NAME = { saruman: 'Saruman', witchking: 'The Witch-king', mouth: 'The Mouth of Sauron' };
  const TYPE_NAME = { stronghold: 'stronghold', city: 'city', fortification: 'fortification', field: 'open field' };

  // ---------- helpers ----------
  const units = (a) => a.reg + a.elite;
  const handSize = (s) => s.hand.char + s.hand.strat;
  const target = (f) => f.targets[f.ti] || null;
  const diceTotal = (s) => Math.min(10, 7 + Object.values(s.minions).filter(Boolean).length);
  const huntMax = (s) => Math.max(1, s.fellowship.companions);
  const anyFpAtWar = (s) => Object.values(s.fpNations).some((n) => n.war);
  const capturedStronghold = (s) =>
    s.fronts.some((f) => f.targets.some((t) => t.captured && t.type === 'stronghold'));
  const inMordor = (s) => s.fellowship.zone >= 4;
  const pct = (p) => Math.round(p * 100) + '%';

  // ---------- battle simulation (Monte Carlo) ----------
  function rollHits(dice, need, rerolls) {
    let hits = 0, miss = 0;
    for (let i = 0; i < dice; i++) (d6() >= need ? hits++ : miss++);
    const r = Math.min(rerolls, miss);
    for (let i = 0; i < r; i++) if (d6() >= need) hits++;
    return hits;
  }
  // Casualties: regulars first, elites downgraded last (elite = 2 hits).
  function applyHits(side, hits) {
    while (hits > 0 && units(side) > 0) {
      if (side.reg > 0) side.reg--;
      else { side.elite--; side.reg++; }
      hits--;
    }
  }
  /** Probability that the attacker wipes out the defender within `rounds` rounds. */
  function simulate(att, def, terrain, opts = {}) {
    const n = opts.n || 500, rounds = opts.rounds || 6;
    if (units(att) === 0) return 0;
    if (units(def) === 0) return 1;
    let wins = 0;
    for (let k = 0; k < n; k++) {
      const a = { ...att }, d = { ...def };
      for (let r = 0; r < rounds && units(a) && units(d); r++) {
        const aNeed = terrain === 'stronghold' || ((terrain === 'city' || terrain === 'fortification') && r === 0) ? 6 : 5;
        const ah = rollHits(Math.min(5, units(a)), aNeed, Math.min(5, a.leaders));
        const dh = rollHits(Math.min(5, units(d)), 5, Math.min(5, d.leaders));
        applyHits(d, ah);
        applyHits(a, dh);
      }
      if (units(d) === 0 && units(a) > 0) wins++;
    }
    return wins / n;
  }

  // ---------- hunt allocation ----------
  function decideHunt(s) {
    const f = s.fellowship, total = diceTotal(s), max = huntMax(s);
    let n = 1;
    const why = ['Base: one die in the Hunt Box.'];
    if (f.zone >= 2) { n++; why.push('The Fellowship has made some headway.'); }
    if (f.zone >= 3) { n++; why.push('The Fellowship is closing in on Mordor.'); }
    if (f.progress >= 3 && !inMordor(s)) { n++; why.push(`Hidden progress is ${f.progress} – risk of a long jump.`); }
    if (f.corruption >= 8) { n++; why.push(`Corruption is ${f.corruption} – time to push.`); }
    if (s.turn === 1) { n = Math.min(n, 1); why.push('Turn 1: save dice for mustering.'); }
    const capped = Math.max(1, Math.min(n, max, total - 3));
    if (capped < n) why.push(`Capped at ${capped} (max = number of companions, at least 3 dice left for actions).`);
    return { n: capped, why };
  }

  // ---------- candidate actions ----------
  function pickDie(pool, allowed) {
    for (const face of allowed) if (face !== 'muster_army' && pool.includes(face)) return face;
    if (allowed.includes('muster_army') && pool.includes('muster_army')) return 'muster_army';
    return null;
  }

  function frontInfo(s, f) {
    const t = target(f);
    const war = !!s.nations[f.nation]?.war;
    const p = t ? simulate(f.army, t.def, f.siege ? 'stronghold' : (t.type === 'stronghold' ? 'field' : t.type)) : 0;
    // Outside a siege the defender can retreat into the stronghold – value the siege too.
    const pSiege = t && t.type === 'stronghold' ? simulate(f.army, t.def, 'stronghold', { rounds: 8 }) : p;
    return { t, war, p, pEff: t && t.type === 'stronghold' ? (p + pSiege) / 2 : p };
  }

  function candidates(s) {
    const out = [];
    const hand = handSize(s);
    const fs = s.fellowship;

    for (const f of s.fronts) {
      const { t, war, pEff } = frontInfo(s, f);
      if (!t || !war) continue;
      const u = units(f.army);
      const armyDice = ['army', 'muster_army'].concat(f.army.leaders > 0 ? ['character'] : []);
      const winsGame = s.vp.shadow + t.vp >= 10;

      // Attack
      if (u > 0 && f.dist <= 1) {
        const need = winsGame ? 0.3 : f.siege ? 0.4 : 0.55;
        if (pEff >= need) {
          out.push({
            id: 'attack:' + f.id, kind: 'attack', front: f.id, allowed: armyDice,
            score: 70 + t.vp * 8 + pEff * 20 + (winsGame ? 100 : 0) + (f.siege ? 10 : 0),
            title: `${f.siege ? 'Continue the siege of' : 'Attack'} ${t.name}`,
            text: `Attack ${t.name} (${TYPE_NAME[t.type]}, ${t.vp} VP) with the army on the ${f.name} front. ` +
              `Estimated chance of winning ≈ ${pct(pEff)}.` +
              (units(t.def) === 0 ? ` ${t.name} is empty – move in and capture it.` : ' Open the Battle tab for decisions during the battle.') +
              (winsGame ? ' Capturing it wins the game for the Shadow!' : ''),
            effect: { type: 'battle', front: f.id },
          });
        }
      }

      // Move toward the target
      if (u > 0 && f.dist > 1) {
        const strong = pEff >= 0.45;
        out.push({
          id: 'move:' + f.id, kind: 'move', front: f.id, allowed: armyDice,
          score: 40 + pEff * 35 + (strong ? 5 : -20) + Math.min(u, 8),
          title: `March toward ${t.name}`,
          text: `Move the army on the ${f.name} front (${f.staging}) one step toward ${t.name} along the shortest path. ` +
            `Leave at least one unit in your own strongholds.`,
          effect: { type: 'move', fronts: [f.id] },
        });
      }

      // Muster
      const deficit = Math.max(0, 0.7 - pEff);
      if (u < 10) {
        let what, eff;
        if (f.nation === 'sauron' && f.army.leaders === 0) { what = '2 Nazgûl'; eff = { leaders: 2 }; }
        else if (u >= 6) { what = '1 elite unit'; eff = { elite: 1 }; }
        else { what = '2 regular units (in two different settlements)'; eff = { reg: 2 }; }
        out.push({
          id: 'recruit:' + f.id, kind: 'recruit', front: f.id, allowed: ['muster', 'muster_army'],
          score: 30 + deficit * 60 + (u < 4 ? 10 : 0),
          title: `Muster for ${f.name}`,
          text: `Recruit ${what} for ${s.nations[f.nation].name} as close to ${f.staging} as possible.`,
          effect: { type: 'recruit', front: f.id, add: eff },
        });
      }

      // Nazgûl to a leaderless army
      if (f.army.leaders === 0 && u >= 3) {
        out.push({
          id: 'nazgulfront:' + f.id, kind: 'nazgulfront', front: f.id, allowed: ['character'],
          score: 42 + (f.dist <= 2 ? 8 : 0),
          title: `Nazgûl to ${f.name}`,
          text: `Move a Nazgûl to the army on the ${f.name} front so it gains leadership. ` +
            `Any other Nazgûl that may move: toward the Fellowship.`,
          effect: { type: 'leader', front: f.id },
        });
      }
    }

    // Politics
    for (const [key, n] of Object.entries(s.nations)) {
      if (n.war) continue;
      const willWar = n.step <= 1;
      out.push({
        id: 'politics:' + key, kind: 'politics', allowed: ['muster', 'muster_army'],
        score: 58 + (s.turn <= 4 ? 10 : 0) + (willWar ? 6 : 0) + (key === 'isengard' ? 4 : 0),
        title: `Politics: ${n.name}`,
        text: `Move ${n.name} one step on the Political Track` + (willWar ? ' – the nation goes to war!' : '.'),
        effect: { type: 'politics', nation: key },
      });
    }

    // Minions
    const m = s.minions;
    if (!m.saruman && s.nations.isengard.war)
      out.push({
        id: 'minion:saruman', kind: 'minion', allowed: ['muster', 'muster_army'], score: 92,
        title: 'Bring in Saruman', text: 'Bring Saruman into Orthanc (requires Isengard to be at war and Orthanc not to be occupied). Gives an extra Action Die from next turn.',
        effect: { type: 'minion', minion: 'saruman' },
      });
    if (!m.witchking && s.nations.sauron.war && anyFpAtWar(s))
      out.push({
        id: 'minion:witchking', kind: 'minion', allowed: ['muster', 'muster_army'], score: 88,
        title: 'Bring in the Witch-king', text: 'Bring the Witch-king in with the strongest Sauron army (or in a Sauron stronghold). Gives an extra Action Die from next turn. Check the conditions on the character card.',
        effect: { type: 'minion', minion: 'witchking' },
      });
    if (!m.mouth && s.nations.sauron.war && (inMordor(s) || capturedStronghold(s)))
      out.push({
        id: 'minion:mouth', kind: 'minion', allowed: ['muster', 'muster_army'], score: 85,
        title: 'Bring in the Mouth of Sauron', text: 'Bring the Mouth of Sauron into a Sauron stronghold. Gives an extra Action Die from next turn. Check the conditions on the character card.',
        effect: { type: 'minion', minion: 'mouth' },
      });

    // Hunting with the Nazgûl
    if (!inMordor(s))
      out.push({
        id: 'nazgulhunt', kind: 'nazgulhunt', allowed: ['character'],
        score: 28 + fs.zone * 6 + (fs.revealed ? 12 : 0) + (fs.progress >= 2 ? 6 : 0),
        title: 'Nazgûl hunt the Fellowship',
        text: "Move the Nazgûl: at least one to the Fellowship's region (gives re-rolls on hunt rolls), the rest to armies without leaders. " +
          'Minions may move too.',
        effect: { type: 'none' },
      });

    // Events
    if (hand > 0) {
      out.push({
        id: 'event:play', kind: 'card', allowed: ['event'],
        score: 30 + hand * 6 + (fs.corruption >= 8 || inMordor(s) ? 10 : 0),
        title: 'Play an Event card',
        text: "Play a card from the Shadow's hand. Priority: 1) wins the game or captures a stronghold, " +
          '2) hurts the Fellowship (corruption, revealing, companions), 3) gives units or moves armies on an active front, ' +
          '4) anything else playable. On a tie: pick at random. Nothing playable? Press "Not possible".',
        effect: { type: 'play' },
      });
      out.push({
        id: 'card:typed', kind: 'card', allowed: ['character', 'army', 'muster', 'muster_army'],
        score: 22 + hand * 4,
        title: "Play a card matching the die's symbol",
        text: "Play a card whose symbol matches the die (Character → Character card, Army/Muster → Strategy card with that symbol). " +
          'Same priority as for Event cards.',
        effect: { type: 'play' },
      });
    }
    if (hand < 6) {
      const type = fs.zone >= 3 ? 'char' : 'strat';
      out.push({
        id: 'event:draw', kind: 'draw', allowed: ['event'],
        score: 62 - hand * 8,
        title: `Draw a ${type === 'char' ? 'Character card' : 'Strategy card'}`,
        text: `Draw a ${type === 'char' ? 'Character card' : 'Strategy card'} into the Shadow's hand.`,
        effect: { type: 'draw', card: type },
      });
    }

    // Fallback options – always possible in some way
    const fb = [
      ['character', 'Move Nazgûl and Minions closer to the Fellowship or to armies without leaders.'],
      ['army', 'Move the army closest to a Free Peoples stronghold or city one step toward it.'],
      ['muster', 'Recruit for a nation at war, otherwise move a nation on the Political Track.'],
      ['muster_army', 'Recruit for a nation at war, otherwise move the nearest army toward a target.'],
      ['event', 'Draw a card (a Strategy card if the hand has no Strategy cards, otherwise a Character card).'],
    ];
    for (const [face, text] of fb)
      out.push({ id: 'fb:' + face, kind: 'fallback', allowed: [face], score: 1, title: 'Fallback move', text, effect: { type: 'none' } });

    return out;
  }

  /** Ranked suggestions for the dice in `pool`, minus excluded ids. */
  function suggest(s, pool, excluded = []) {
    const all = candidates(s);
    const list = [];
    for (const c of all) {
      if (excluded.includes(c.id)) continue;
      const die = pickDie(pool, c.allowed);
      if (!die) continue;
      let score = c.score + rng() * 6;
      if (die === 'muster_army') score -= 3;
      if (die === 'character' && c.kind !== 'nazgulhunt' && c.kind !== 'nazgulfront') score -= 4;
      list.push({ ...c, die, score });
    }
    list.sort((a, b) => b.score - a.score);
    // An Army die moves two armies – add a second move.
    const moves = list.filter((c) => c.kind === 'move');
    for (const c of list) {
      if (c.kind !== 'move' || (c.die !== 'army' && c.die !== 'muster_army')) continue;
      const second = moves.find((m) => m.front !== c.front);
      if (second) {
        const f2 = s.fronts.find((f) => f.id === second.front);
        c.text += ` Also move the army on the ${f2.name} front one step toward ${target(f2).name}.`;
        c.effect = { type: 'move', fronts: [c.front, second.front] };
      }
    }
    return list;
  }

  // ---------- effects on the state ----------
  function applyEffect(s, eff) {
    const front = (id) => s.fronts.find((f) => f.id === id);
    switch (eff.type) {
      case 'move':
        for (const id of eff.fronts) { const f = front(id); f.dist = Math.max(1, f.dist - 1); }
        break;
      case 'recruit': {
        const a = front(eff.front).army;
        for (const k of Object.keys(eff.add)) a[k] += eff.add[k];
        break;
      }
      case 'leader': front(eff.front).army.leaders += 1; break;
      case 'politics': {
        const n = s.nations[eff.nation];
        n.step = Math.max(0, n.step - 1);
        if (n.step === 0) n.war = true;
        break;
      }
      case 'minion': s.minions[eff.minion] = true; break;
      case 'draw': s.hand[eff.card] += 1; break;
      case 'play':
        if (s.hand.strat >= s.hand.char && s.hand.strat > 0) s.hand.strat--;
        else if (s.hand.char > 0) s.hand.char--;
        break;
      default: break;
    }
  }

  // ---------- battle advice ----------
  function battleAdvice(b) {
    const terrain = b.terrain;
    if (b.mode === 'attack') {
      const p = simulate(b.att, b.def, terrain, { rounds: terrain === 'stronghold' ? 8 : 5 });
      const cont = p >= 0.45 || units(b.att) >= 2 * Math.max(1, units(b.def));
      return {
        p,
        lines: [
          `Shadow's chance of winning ≈ ${pct(p)}.`,
          'Combat cards: play a Combat card from the hand if its condition is met (the one with the biggest effect, pick at random on a tie).',
          'Casualties: remove regulars first, downgrade elites last. Nazgûl are only removed when no units remain.',
          cont ? '➜ CONTINUE the attack next round.' : '➜ CEASE the attack after this round.',
        ],
      };
    }
    const p = simulate(b.att, b.def, terrain, { rounds: 5 });
    const canRetreat = b.retreatToStronghold;
    const retreat = canRetreat && p >= 0.5;
    return {
      p,
      lines: [
        `Free Peoples' chance of wiping out the Shadow army ≈ ${pct(p)}.`,
        'Combat cards: play a Combat card from the hand if its condition is met.',
        'Casualties: remove regulars first, downgrade elites last.',
        retreat ? '➜ RETREAT into the stronghold (siege).' : '➜ STAND and fight.',
      ],
    };
  }

  // ---------- hand limit ----------
  const DISCARD_ADVICE =
    'The Shadow has more than 6 cards. Discard first the cards whose conditions are furthest from being met ' +
    '(requires a nation at war that is not, a Minion not in play, or a region far from the front). ' +
    'Keep cards that hurt the Fellowship and Combat cards.';

  return {
    FACE_LABEL, ROLL_FACES, MINION_NAME, TYPE_NAME, DISCARD_ADVICE,
    units, handSize, target, diceTotal, huntMax, inMordor,
    simulate, decideHunt, candidates, suggest, applyEffect, battleAdvice,
    setRng(fn) { rng = fn; },
  };
});

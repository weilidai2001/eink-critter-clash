// The battle, replayed from the public move log. Both devices run the same replay, so they agree
// on every heart and star without ever seeing each other's deck or hand.
//
// A turn: draw a card, then put creatures on your team, grow them and use items as you like, and
// end the turn by attacking with your front creature or by switching it with one behind it.
// Your front creature gains one energy at the start of each of your turns; big moves spend it.
// A move does double damage when its type beats the target's. Knock out enough creatures to win.

import { BEATS, DECK_SIZE, HAND_START, card, isBasic } from './cards.js';

export const TEAM_SIZE = 3; // one in front, two behind
export const MAX_ENERGY = 3;
export const HEAL = 3;
export const LENGTHS = [
  [2, 'Quick', '2 knockouts to win'],
  [3, 'Normal', '3 knockouts to win'],
  [4, 'Long', '4 knockouts to win'],
];
export const DEFAULT_RULES = { stars: 3 };

export function normalizeRules(r) {
  const stars = r && (r.stars === 2 || r.stars === 3 || r.stars === 4) ? r.stars : DEFAULT_RULES.stars;
  return { stars };
}

export function sameRules(a, b) {
  return a.stars === b.stars;
}

export function other(p) {
  return p === 'h' ? 'g' : 'h';
}

export function top(m) {
  return card(m.stack[m.stack.length - 1]);
}

export function hpLeft(m) {
  return Math.max(0, top(m).hp - m.dmg);
}

export function strongVs(c, foe) {
  return Boolean(c && foe && c.kind === 'mon' && foe.kind === 'mon' && BEATS[c.type] === foe.type);
}

export function damage(c, move, foe) {
  return move.dmg * (strongVs(c, foe) ? 2 : 1);
}

export function handCount(side) {
  return side.drawn - Object.keys(side.played).length;
}

export function deckLeft(side) {
  return DECK_SIZE - side.drawn;
}

function newSide() {
  return { team: [null, null, null], stars: 0, played: {}, drawn: HAND_START };
}

function newMon(c, i) {
  return { stack: [c], dmg: 0, energy: 0, uid: i };
}

// opens: { h: [{ i, c }...], g: [...] }, each player's starting team, front first.
export function derive(rules, first, opens, log) {
  const s = {
    sides: { h: newSide(), g: newSide() },
    turn: null,
    turnNo: 0,
    winner: null,
    ok: 0, // how many log entries were valid
    events: [],
    charged: false,
    grew: {},
  };
  if (!opens || !opens.h || !opens.g || !first) return s;
  ['h', 'g'].forEach((p) => {
    opens[p].forEach((o, k) => {
      s.sides[p].team[k] = newMon(o.c, o.i);
      s.sides[p].played[o.i] = true;
    });
  });
  s.turn = first;
  startTurn(s);
  for (let n = 0; n < log.length; n++) {
    if (s.winner || !step(s, rules, log[n])) break;
    s.ok = n + 1;
  }
  return s;
}

function startTurn(s) {
  s.turnNo++;
  s.grew = {};
  s.charged = false;
  const side = s.sides[s.turn];
  if (side.drawn < DECK_SIZE) side.drawn++;
  charge(s);
}

// The front creature gains its energy once a turn, as soon as there is one.
function charge(s) {
  const front = s.sides[s.turn].team[0];
  if (front && !s.charged) {
    front.energy = Math.min(MAX_ENERGY, front.energy + 1);
    s.charged = true;
  }
}

function endTurn(s) {
  s.turn = other(s.turn);
  startTurn(s);
}

function fromHand(side, e) {
  return Number.isInteger(e.i) && e.i >= 0 && e.i < side.drawn && !side.played[e.i] && Boolean(card(e.c));
}

function backSlot(team, slot) {
  return (slot === 1 || slot === 2) && Boolean(team[slot]);
}

function step(s, rules, e) {
  if (!e || e.by !== s.turn) return false;
  const me = s.sides[e.by];
  const foe = s.sides[other(e.by)];
  const front = me.team[0];
  const note = (k, extra) => s.events.push(Object.assign({ n: s.turnNo, by: e.by, k }, extra));
  // With nobody in front, the only thing to do is to put someone there.
  if (!front && e.a !== 'play' && e.a !== 'up' && e.a !== 'out') return false;

  if (e.a === 'play') {
    if (!fromHand(me, e) || !isBasic(e.c)) return false;
    const slot = me.team.indexOf(null);
    if (slot < 0) return false;
    me.team[slot] = newMon(e.c, e.i);
    me.played[e.i] = true;
    if (slot === 0) charge(s);
    note('play', { a: e.c, front: slot === 0 });
    return true;
  }

  if (e.a === 'up') {
    if (front || !backSlot(me.team, e.slot)) return false;
    me.team[0] = me.team[e.slot];
    me.team[e.slot] = null;
    if (!me.team[1] && me.team[2]) {
      me.team[1] = me.team[2];
      me.team[2] = null;
    }
    charge(s);
    note('up', { a: top(me.team[0]).id });
    return true;
  }

  if (e.a === 'grow') {
    const c = card(e.c);
    const m = Number.isInteger(e.slot) ? me.team[e.slot] : null;
    if (!fromHand(me, e) || c.kind !== 'mon' || !c.from || !m || top(m).id !== c.from || s.grew[m.uid]) return false;
    const was = top(m).id;
    m.stack.push(e.c);
    me.played[e.i] = true;
    s.grew[m.uid] = true;
    note('grow', { a: was, b: e.c });
    return true;
  }

  if (e.a === 'item') {
    const c = card(e.c);
    if (!fromHand(me, e) || c.kind !== 'item') return false;
    me.played[e.i] = true;
    let amount;
    if (c.id === 'berry') {
      amount = Math.min(HEAL, front.dmg);
      front.dmg -= amount;
    } else {
      amount = Math.min(MAX_ENERGY, front.energy + 1) - front.energy;
      front.energy += amount;
    }
    note('item', { a: c.id, b: top(front).id, amount });
    return true;
  }

  if (e.a === 'attack') {
    const c = top(front);
    const move = c.moves[e.m];
    const target = foe.team[0];
    if (!move || front.energy < move.cost || !target) return false;
    front.energy -= move.cost;
    const foeCard = top(target);
    const dmg = damage(c, move, foeCard);
    target.dmg += dmg;
    note('attack', { a: c.id, b: foeCard.id, move: move.name, dmg, strong: strongVs(c, foeCard) });
    if (target.dmg >= foeCard.hp) {
      foe.team[0] = null;
      me.stars++;
      note('ko', { a: foeCard.id });
      if (me.stars >= rules.stars) {
        s.winner = e.by;
        return true;
      }
    }
    endTurn(s);
    return true;
  }

  if (e.a === 'switch') {
    if (!backSlot(me.team, e.slot)) return false;
    me.team[0] = me.team[e.slot];
    me.team[e.slot] = front;
    note('switch', { a: top(front).id, b: top(me.team[0]).id });
    endTurn(s);
    return true;
  }

  if (e.a === 'out') {
    // Only the player knows their hand: they say so when no creature is left to send in.
    if (me.team.some(Boolean)) return false;
    note('out', {});
    s.winner = other(e.by);
    return true;
  }
  return false;
}

// Everything `me` can do right now, given the cards in their hand ([{ i, c }]).
export function choices(s, me, hand) {
  const out = [];
  if (s.winner || s.turn !== me) return out;
  const side = s.sides[me];
  const front = side.team[0];
  const room = side.team.indexOf(null) >= 0;
  hand.forEach((h) => {
    const c = card(h.c);
    if (!c) return;
    if (isBasic(h.c)) {
      if (room) out.push({ a: 'play', i: h.i, c: h.c });
    } else if (front && c.kind === 'mon') {
      side.team.forEach((m, slot) => {
        if (m && top(m).id === c.from && !s.grew[m.uid]) out.push({ a: 'grow', i: h.i, c: h.c, slot });
      });
    } else if (front && c.kind === 'item') {
      // Only offer an item that would do something.
      if (c.id === 'berry' ? front.dmg > 0 : front.energy < MAX_ENERGY) out.push({ a: 'item', i: h.i, c: h.c });
    }
  });
  if (!front) {
    [1, 2].forEach((slot) => {
      if (side.team[slot]) out.push({ a: 'up', slot });
    });
    if (!out.length) out.push({ a: 'out' });
    return out;
  }
  top(front).moves.forEach((mv, m) => {
    if (front.energy >= mv.cost) out.push({ a: 'attack', m });
  });
  [1, 2].forEach((slot) => {
    if (side.team[slot]) out.push({ a: 'switch', slot });
  });
  return out;
}

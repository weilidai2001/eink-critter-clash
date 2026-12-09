// One game between host ('h') and guest ('g'), as plain data that can be saved and sent.
//
// Each device keeps its own deck (and so its hand) private. The only things sent are the starting
// team, which stays hidden until both players are ready, and the move log, where a card becomes
// public when it is played. Only the player whose turn it is adds to the log, so the two logs
// never disagree: the shorter one just catches up. The host decides the game number, the rules
// and who goes first; the guest follows.

import { DECK_SIZE, HAND_START, PARTNERS, buildDeck, card, isBasic } from './cards.js';
import { TEAM_SIZE, choices, derive, normalizeRules, other, sameRules } from './rules.js';

const ACTS = ['play', 'up', 'grow', 'item', 'attack', 'switch', 'out'];

export function firstFor(gid, seed) {
  return (gid + seed) % 2 === 0 ? 'h' : 'g';
}

export function newGame(gid, rules, first) {
  return {
    gid,
    rules: normalizeRules(rules),
    first,
    partner: null,
    deck: null, // private: card ids in draw order
    team: [], // private until both are ready: deck positions of the starting team, front first
    ready: false,
    log: [],
    resign: null,
    again: false,
    peer: { ready: false, open: null, again: false },
  };
}

function myOpen(g) {
  return g.deck && g.ready ? g.team.map((i) => ({ i, c: g.deck[i] })) : null;
}

export function state(g, me) {
  const opens = {};
  opens[me] = myOpen(g);
  opens[other(me)] = g.peer.open;
  return derive(g.rules, g.first, opens, g.log);
}

// The cards in my hand, in the order they were drawn.
export function hand(g, s, me) {
  if (!g.deck) return [];
  const out = [];
  if (!s.turn) {
    for (let i = 0; i < HAND_START; i++) if (g.team.indexOf(i) < 0) out.push({ i, c: g.deck[i] });
    return out;
  }
  const side = s.sides[me];
  for (let i = 0; i < side.drawn; i++) if (!side.played[i]) out.push({ i, c: g.deck[i] });
  return out;
}

export function info(g, me) {
  const s = state(g, me);
  s.winner = s.winner || (g.resign ? other(g.resign) : null);
  if (!g.gid) s.phase = 'join';
  else if (s.winner) s.phase = 'over';
  else if (!g.deck) s.phase = 'pick';
  else if (!g.ready) s.phase = 'setup';
  else if (!g.peer.open) s.phase = 'wait';
  else s.phase = 'battle';
  s.hand = hand(g, s, me);
  s.choices = s.phase === 'battle' ? choices(s, me, s.hand) : [];
  return s;
}

// ---- before the battle (private, nothing is sent) ---------------------------------

export function pickPartner(g, partner, rand) {
  if (g.ready || PARTNERS.indexOf(partner) < 0) return false;
  g.partner = partner;
  g.deck = buildDeck(partner, rand);
  g.team = [];
  return true;
}

export function unpick(g) {
  if (g.ready || !g.deck) return false;
  g.partner = null;
  g.deck = null;
  g.team = [];
  return true;
}

// Tap a creature in the opening hand to add it to the team, tap it again to take it off.
export function toggleTeam(g, i) {
  if (g.ready || !g.deck) return false;
  const k = g.team.indexOf(i);
  if (k >= 0) {
    g.team.splice(k, 1);
    return true;
  }
  if (!Number.isInteger(i) || i < 0 || i >= HAND_START || g.team.length >= TEAM_SIZE || !isBasic(g.deck[i])) return false;
  g.team.push(i);
  return true;
}

export function readyToLock(g) {
  return Boolean(g.deck && g.team.length && isBasic(g.deck[g.team[0]]));
}

// ---- the battle --------------------------------------------------------------------

function clean(e) {
  if (!e || typeof e !== 'object' || (e.by !== 'h' && e.by !== 'g') || ACTS.indexOf(e.a) < 0) return null;
  const out = { by: e.by, a: e.a };
  if (e.i !== undefined) {
    if (!Number.isInteger(e.i) || e.i < 0 || e.i >= DECK_SIZE || !card(e.c)) return null;
    out.i = e.i;
    out.c = e.c;
  }
  if (e.slot !== undefined) {
    if (!Number.isInteger(e.slot) || e.slot < 0 || e.slot > 2) return null;
    out.slot = e.slot;
  }
  if (e.m !== undefined) {
    if (e.m !== 0 && e.m !== 1) return null;
    out.m = e.m;
  }
  return out;
}

function same(a, b) {
  return a.by === b.by && a.a === b.a && a.i === b.i && a.c === b.c && a.slot === b.slot && a.m === b.m;
}

// Play one move: { a, i, c, slot, m }. Returns false if it isn't allowed.
export function act(g, me, move) {
  const e = clean(Object.assign({}, move, { by: me }));
  if (!e || g.resign || !g.peer.open) return false;
  if (e.i !== undefined && g.deck[e.i] !== e.c) return false;
  const opens = {};
  opens[me] = myOpen(g);
  opens[other(me)] = g.peer.open;
  const next = g.log.concat([e]);
  if (derive(g.rules, g.first, opens, next).ok !== next.length) return false;
  g.log.push(e);
  return true;
}

// ---- keeping two devices in step -----------------------------------------------------

// What this player tells the other. The deck never leaves the device.
export function publicState(g, me) {
  const out = {
    gid: g.gid,
    ready: g.ready,
    open: g.ready && g.peer.ready ? myOpen(g) : null,
    log: g.log,
    resign: g.resign === me ? me : null,
    again: g.again,
  };
  if (me === 'h') {
    out.rules = g.rules;
    out.first = g.first;
  }
  return out;
}

function cleanOpen(open) {
  if (!Array.isArray(open) || open.length < 1 || open.length > TEAM_SIZE) return null;
  const seen = {};
  const out = [];
  for (const o of open) {
    if (!o || !Number.isInteger(o.i) || o.i < 0 || o.i >= HAND_START || seen[o.i] || !isBasic(o.c)) return null;
    seen[o.i] = true;
    out.push({ i: o.i, c: o.c });
  }
  return out;
}

// Merge the other player's state into ours. Returns { game, changed, reset }.
export function applyPeer(game, me, msg) {
  let g = game;
  let changed = false;
  let reset = false;

  if (me === 'g') {
    const rules = normalizeRules(msg.rules);
    const first = msg.first === 'h' || msg.first === 'g' ? msg.first : null;
    if (!Number.isInteger(msg.gid) || !first) return { game: g, changed, reset };
    if (msg.gid !== g.gid || !sameRules(rules, g.rules) || first !== g.first) {
      g = newGame(msg.gid, rules, first);
      changed = true;
      reset = true;
    }
  }
  if (msg.gid !== g.gid) return { game: g, changed, reset };

  const set = (obj, key, value) => {
    if (obj[key] !== value) {
      obj[key] = value;
      changed = true;
    }
  };
  set(g.peer, 'ready', Boolean(msg.ready));
  set(g.peer, 'again', Boolean(msg.again));
  if (msg.resign === other(me) && !g.resign) set(g, 'resign', msg.resign);
  if (!g.peer.open && g.peer.ready) {
    const open = cleanOpen(msg.open);
    if (open) {
      g.peer.open = open;
      changed = true;
    }
  }

  // The log: take the moves we don't have yet, as long as ours is the start of theirs.
  const theirs = Array.isArray(msg.log) ? msg.log : [];
  if (theirs.length > g.log.length && g.peer.open && myOpen(g)) {
    let k = 0;
    while (k < g.log.length) {
      const b = clean(theirs[k]);
      if (!b || !same(b, g.log[k])) break;
      k++;
    }
    if (k === g.log.length) {
      const next = g.log.slice();
      for (let j = k; j < theirs.length; j++) {
        const b = clean(theirs[j]);
        if (!b || (b.by === me && b.i !== undefined && g.deck[b.i] !== b.c)) break;
        next.push(b);
      }
      const opens = {};
      opens[me] = myOpen(g);
      opens[other(me)] = g.peer.open;
      const ok = derive(g.rules, g.first, opens, next).ok;
      if (ok > g.log.length) {
        g.log = next.slice(0, ok);
        changed = true;
      }
    }
  }
  return { game: g, changed, reset };
}

// Host only: start the next game once both players asked for a rematch.
export function hostAdvance(g, seed) {
  if (info(g, 'h').phase === 'over' && g.again && g.peer.again) {
    return newGame(g.gid + 1, g.rules, firstFor(g.gid + 1, seed));
  }
  return g;
}

// Has anything happened that would be lost by starting over?
export function inProgress(g) {
  return g.ready || g.peer.ready || g.log.length > 0;
}

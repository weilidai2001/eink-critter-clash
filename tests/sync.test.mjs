// Two sessions playing whole games over a simulated relay that drops, repeats and reorders
// messages. Both sides must end with the same log and the same winner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTNERS, isBasic } from '../js/cards.js';
import { normalizeRules } from '../js/rules.js';
import { act, firstFor, info, newGame, pickPartner, readyToLock, toggleTeam } from '../js/match.js';
import { Session } from '../js/session.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function world(seed, rules, opts) {
  const o = Object.assign({ drop: 0.25, dup: 0.2, delay: 400 }, opts);
  const rand = rng(seed);
  let now = 0;
  const queue = [];
  const players = {};
  const clock = () => now;
  const sendFrom = (from) => (msg) => {
    const to = from === 'h' ? 'g' : 'h';
    const copies = rand() < o.dup ? 2 : 1;
    for (let k = 0; k < copies; k++) {
      if (rand() < o.drop) continue;
      queue.push({ at: now + Math.floor(rand() * o.delay), to, msg: JSON.parse(JSON.stringify(msg)) });
    }
  };
  const hostSeed = seed % 2;
  players.h = new Session({ role: 'h', seed: hostSeed, game: newGame(1, rules, firstFor(1, hostSeed)), send: sendFrom('h'), now: clock });
  players.g = new Session({ role: 'g', game: newGame(0, normalizeRules({}), null), send: sendFrom('g'), now: clock });

  function step(ms) {
    now += ms;
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0].at <= now) {
      const m = queue.shift();
      if (players[m.to]) players[m.to].handle(m.msg);
    }
    if (now % 3000 < ms) {
      players.h.tick();
      players.g.tick();
    }
  }

  return { players, step, rand, set: (role, s) => { players[role] = s; }, sendFrom, clock };
}

// Each side: pick a partner, put a random team together, then make random legal moves.
function play(w, role) {
  const s = w.players[role];
  const g = s.game;
  if (!g.gid) return;
  const d = info(g, role);
  if (d.phase === 'pick') {
    s.update((gg) => pickPartner(gg, PARTNERS[Math.floor(w.rand() * 3)], w.rand), true);
  } else if (d.phase === 'setup') {
    d.hand.forEach((h) => s.update((gg) => toggleTeam(gg, h.i), true));
    if (readyToLock(s.game)) {
      s.update((gg) => {
        gg.ready = true;
      });
    }
  } else if (d.phase === 'battle' && d.turn === role && d.choices.length) {
    // Prefer attacking now and then, so games end.
    const pool = w.rand() < 0.4 ? d.choices.filter((c) => c.a === 'attack') : d.choices;
    const list = pool.length ? pool : d.choices;
    const move = list[Math.floor(w.rand() * list.length)];
    s.update((gg) => act(gg, role, move));
  }
}

function runGame(w, maxMs) {
  for (let t = 0; t < maxMs; t += 50) {
    w.step(50);
    play(w, 'h');
    play(w, 'g');
    const a = info(w.players.h.game, 'h');
    const b = info(w.players.g.game, 'g');
    if (a.phase === 'over' && b.phase === 'over' && JSON.stringify(w.players.h.game.log) === JSON.stringify(w.players.g.game.log)) {
      return true;
    }
  }
  return false;
}

function checkOutcome(w) {
  const h = w.players.h.game;
  const g = w.players.g.game;
  assert.equal(h.gid, g.gid);
  assert.deepEqual(h.log, g.log);
  const a = info(h, 'h');
  const b = info(g, 'g');
  assert.equal(a.winner, b.winner);
  assert.ok(a.winner === 'h' || a.winner === 'g');
  // Both replays agree on every creature, heart and star.
  assert.deepEqual(a.sides, b.sides);
  // Every card each player played really came from their own deck.
  for (const e of h.log) {
    if (e.i === undefined) continue;
    const deck = e.by === 'h' ? h.deck : g.deck;
    assert.equal(deck[e.i], e.c);
  }
}

for (const stars of [2, 3, 4]) {
  test(`a full game converges over a lossy relay: ${stars} knockouts`, () => {
    for (let seed = 1; seed <= 8; seed++) {
      const rules = normalizeRules({ stars });
      const w = world(seed * 31 + stars, rules);
      assert.ok(runGame(w, 30 * 60 * 1000), 'game finished, seed ' + seed);
      checkOutcome(w);
      assert.deepEqual(w.players.g.game.rules, rules);
    }
  });
}

test('the starting teams stay hidden until both players are ready', () => {
  const w = world(5, normalizeRules({}), { drop: 0, dup: 0 });
  for (let k = 0; k < 100; k++) w.step(50);
  const h = w.players.h;
  h.update((gg) => pickPartner(gg, 'spout', w.rand), true);
  h.update((gg) => toggleTeam(gg, info(gg, 'h').hand.find((x) => isBasic(x.c)).i), true);
  h.update((gg) => {
    gg.ready = true;
  });
  for (let k = 0; k < 100; k++) w.step(50);
  assert.equal(w.players.g.game.peer.ready, true);
  assert.equal(w.players.g.game.peer.open, null);
  // The guest gets ready: now both teams are shown and the battle starts.
  play(w, 'g');
  play(w, 'g');
  for (let k = 0; k < 100; k++) w.step(50);
  assert.equal(info(w.players.h.game, 'h').phase, 'battle');
  assert.equal(info(w.players.g.game, 'g').phase, 'battle');
  assert.deepEqual(w.players.g.game.peer.open, h.game.team.map((i) => ({ i, c: h.game.deck[i] })));
});

test('rematch: both ask, the host starts game 2 and the first player alternates', () => {
  const w = world(42, normalizeRules({}));
  assert.ok(runGame(w, 30 * 60 * 1000));
  const first1 = w.players.h.game.first;
  w.players.h.update((g) => {
    g.again = true;
  });
  w.players.g.update((g) => {
    g.again = true;
  });
  for (let k = 0; k < 400 && w.players.g.game.gid !== 2; k++) w.step(50);
  assert.equal(w.players.h.game.gid, 2);
  assert.equal(w.players.g.game.gid, 2);
  assert.notEqual(w.players.h.game.first, first1);
  assert.equal(info(w.players.g.game, 'g').phase, 'pick');
  assert.ok(runGame(w, 30 * 60 * 1000));
  checkOutcome(w);
});

test('a page reload mid-game resumes from saved state', () => {
  const w = world(7, normalizeRules({ stars: 4 }));
  for (let t = 0; t < 10 * 60 * 1000 && w.players.h.game.log.length < 15; t += 50) {
    w.step(50);
    play(w, 'h');
    play(w, 'g');
  }
  assert.ok(w.players.h.game.log.length >= 15);
  const saved = JSON.parse(JSON.stringify({ game: w.players.g.game, rev: w.players.g.rev }));
  w.set('g', new Session({ role: 'g', game: saved.game, rev: saved.rev, send: w.sendFrom('g'), now: w.clock }));
  assert.ok(runGame(w, 30 * 60 * 1000));
  checkOutcome(w);
});

test('giving up ends the game for both', () => {
  const w = world(9, normalizeRules({}));
  for (let t = 0; t < 60000 && info(w.players.h.game, 'h').phase !== 'battle'; t += 50) {
    w.step(50);
    play(w, 'h');
    play(w, 'g');
  }
  w.players.g.update((g) => {
    g.resign = 'g';
  });
  for (let k = 0; k < 400 && info(w.players.h.game, 'h').phase !== 'over'; k++) w.step(50);
  assert.equal(info(w.players.h.game, 'h').winner, 'h');
  assert.equal(info(w.players.g.game, 'g').winner, 'h');
});

test('the guest follows when the host changes the game length', () => {
  const w = world(11, normalizeRules({}));
  for (let k = 0; k < 200; k++) w.step(50);
  assert.equal(w.players.g.game.gid, 1);
  const quick = normalizeRules({ stars: 2 });
  w.players.h.update((g) => newGame(g.gid + 1, quick, firstFor(g.gid + 1, 0)));
  for (let k = 0; k < 400 && w.players.g.game.gid !== 2; k++) w.step(50);
  assert.equal(w.players.g.game.gid, 2);
  assert.deepEqual(w.players.g.game.rules, quick);
});

test('a forged move out of turn is ignored', () => {
  const w = world(13, normalizeRules({}), { drop: 0, dup: 0 });
  for (let t = 0; t < 60000; t += 50) {
    w.step(50);
    if (info(w.players.h.game, 'h').phase === 'battle' && info(w.players.g.game, 'g').phase === 'battle') break;
    play(w, 'h');
    play(w, 'g');
  }
  for (let k = 0; k < 100; k++) w.step(50);
  const d = info(w.players.h.game, 'h');
  const cheater = d.turn === 'h' ? 'g' : 'h';
  const victim = w.players[cheater === 'h' ? 'g' : 'h'];
  const g = victim.game;
  const before = g.log.length;
  victim.handle({
    t: 'st', inst: 'evil', rev: 999, seen: 0, gid: g.gid, rules: g.rules, first: g.first, ready: true,
    open: null, log: g.log.concat([{ by: cheater, a: 'attack', m: 0 }]),
  });
  assert.equal(victim.game.log.length, before);
  assert.equal(victim.game.gid, g.gid);
});

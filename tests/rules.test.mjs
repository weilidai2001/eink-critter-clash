import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, CARD_IDS, DECK_SIZE, HAND_START, PARTNERS, SETS, buildDeck, card, isBasic } from '../js/cards.js';
import { choices, damage, derive, handCount, hpLeft, normalizeRules } from '../js/rules.js';

const RULES = normalizeRules({});

// A battle with chosen starting teams; deck positions 0..4 are the opening hand.
function run(hTeam, gTeam, log, rules) {
  const opens = {
    h: hTeam.map((c, i) => ({ i, c })),
    g: gTeam.map((c, i) => ({ i, c })),
  };
  return derive(rules || RULES, 'h', opens, log);
}

test('the catalogue: every creature that grows names one of its own type and the stage below', () => {
  for (const id of CARD_IDS) {
    const c = CARDS[id];
    if (c.kind !== 'mon') continue;
    assert.equal(c.moves.length, 2);
    assert.equal(c.moves[0].cost, 0);
    if (c.stage > 1) {
      const from = card(c.from);
      assert.ok(from, id + ' grows from a real card');
      assert.equal(from.type, c.type);
      assert.equal(from.stage, c.stage - 1);
    } else {
      assert.equal(c.from, null);
    }
  }
  assert.equal(card('constructor'), null);
  assert.equal(card('toString'), null);
});

test('a deck has 20 cards, the whole partner family, and a creature in the opening hand', () => {
  for (const partner of PARTNERS) {
    for (let k = 0; k < 50; k++) {
      const deck = buildDeck(partner);
      assert.equal(deck.length, DECK_SIZE);
      assert.ok(deck.slice(0, HAND_START).some(isBasic));
      const type = CARDS[partner].type;
      for (const id of SETS[type].starter) assert.ok(deck.indexOf(id) >= 0);
    }
  }
});

test('type advantage doubles the damage', () => {
  const fire = CARDS.emberpup;
  assert.equal(damage(fire, fire.moves[1], CARDS.sproutcub), 4);
  assert.equal(damage(fire, fire.moves[1], CARDS.spout), 2);
  assert.equal(damage(fire, fire.moves[1], CARDS.emberpup), 2);
  assert.equal(damage(CARDS.spout, CARDS.spout.moves[0], CARDS.emberpup), 2);
  assert.equal(damage(CARDS.sproutcub, CARDS.sproutcub.moves[0], CARDS.spout), 2);
});

test('the front creature gains energy each turn; the big move spends it', () => {
  // h: Matchbug vs g: Bubblefish. Turn 1 h has 1 energy: the big move (cost 2) is not allowed.
  let s = run(['matchbug'], ['bubblefish'], [{ by: 'h', a: 'attack', m: 1 }]);
  assert.equal(s.ok, 0);
  s = run(['matchbug'], ['bubblefish'], [
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 1 },
  ]);
  assert.equal(s.ok, 3);
  assert.equal(s.sides.h.team[0].energy, 0);
  assert.equal(s.sides.g.team[0].dmg, 3);
  assert.equal(s.sides.h.team[0].dmg, 2); // water beats fire: 1 x 2
  assert.equal(s.turn, 'g');
});

test('a knockout scores a star, and the player sends in someone else on their turn', () => {
  // Emberpup's Nibble on Sproutcub does 2; Sproutcub has 4 hearts.
  const s = run(['emberpup'], ['sproutcub', 'mushbun'], [
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 0 },
  ]);
  assert.equal(s.ok, 3);
  assert.equal(s.sides.h.stars, 1);
  assert.equal(s.sides.g.team[0], null);
  assert.equal(s.turn, 'g');
  // g must put someone in front before doing anything else
  const ch = choices(s, 'g', []);
  assert.deepEqual(ch, [{ a: 'up', slot: 1 }]);
  const s2 = run(['emberpup'], ['sproutcub', 'mushbun'], [
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 },
  ]);
  assert.equal(s2.ok, 3);
  const s3 = run(['emberpup'], ['sproutcub', 'mushbun'], [
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'up', slot: 1 },
    { by: 'g', a: 'attack', m: 0 },
  ]);
  assert.equal(s3.ok, 5);
  assert.equal(s3.sides.g.team[0].energy, 1);
});

test('reaching the stars to win ends the game', () => {
  const quick = normalizeRules({ stars: 2 });
  const log = [
    { by: 'h', a: 'attack', m: 0 }, // Emberpup nibbles Sproutcub: 2
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 0 }, // Sproutcub out: star 1
    { by: 'g', a: 'up', slot: 1 },
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 0 }, // Munchling: 2 of 4
    { by: 'g', a: 'attack', m: 0 },
    { by: 'h', a: 'attack', m: 0 }, // Munchling out: star 2, h wins
    { by: 'g', a: 'out' },
  ];
  const s = run(['emberpup'], ['sproutcub', 'munchling'], log, quick);
  assert.equal(s.winner, 'h');
  assert.equal(s.ok, 8);
});

test('growing keeps the damage, raises the hearts and is once a turn', () => {
  // h's hand after the opening: positions 1..4 plus one draw. Put Flamehound at position 1.
  const opens = { h: [{ i: 0, c: 'emberpup' }], g: [{ i: 0, c: 'spout' }] };
  const log = [
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 }, // Spout pats Emberpup for 2 (water beats fire)
    { by: 'h', a: 'grow', i: 1, c: 'flamehound', slot: 0 },
  ];
  const s = derive(RULES, 'h', opens, log);
  assert.equal(s.ok, 3);
  const m = s.sides.h.team[0];
  assert.equal(m.stack.join(), 'emberpup,flamehound');
  assert.equal(m.dmg, 2);
  assert.equal(hpLeft(m), 5);
  // A second grow in the same turn is refused.
  const s2 = derive(RULES, 'h', opens, log.concat([{ by: 'h', a: 'grow', i: 2, c: 'blazewolf', slot: 0 }]));
  assert.equal(s2.ok, 3);
  // A card can't grow from the wrong creature.
  const s3 = derive(RULES, 'h', opens, log.slice(0, 2).concat([{ by: 'h', a: 'grow', i: 1, c: 'wavewhale', slot: 0 }]));
  assert.equal(s3.ok, 2);
});

test('a berry heals up to 3 hearts and zap adds energy; both are used up', () => {
  const opens = { h: [{ i: 0, c: 'magmole' }], g: [{ i: 0, c: 'spout' }] };
  const log = [
    { by: 'h', a: 'attack', m: 0 },
    { by: 'g', a: 'attack', m: 0 }, // 2 damage on Magmole
    { by: 'h', a: 'item', i: 1, c: 'berry' },
    { by: 'h', a: 'item', i: 2, c: 'zap' },
  ];
  const s = derive(RULES, 'h', opens, log);
  assert.equal(s.ok, 4);
  assert.equal(s.sides.h.team[0].dmg, 0);
  assert.equal(s.sides.h.team[0].energy, 3);
  assert.equal(s.events[2].amount, 2);
  // The same card can't be played twice.
  const s2 = derive(RULES, 'h', opens, log.concat([{ by: 'h', a: 'item', i: 1, c: 'berry' }]));
  assert.equal(s2.ok, 4);
});

test('switching ends the turn; the hand grows by one card a turn', () => {
  const s = run(['spout', 'bubblefish'], ['emberpup'], [{ by: 'h', a: 'switch', slot: 1 }]);
  assert.equal(s.ok, 1);
  assert.equal(s.sides.h.team[0].stack[0], 'bubblefish');
  assert.equal(s.sides.h.team[1].stack[0], 'spout');
  assert.equal(s.turn, 'g');
  assert.equal(handCount(s.sides.h), HAND_START + 1 - 2);
  assert.equal(handCount(s.sides.g), HAND_START + 1 - 1);
});

test('moves out of turn, unknown cards and a full team are refused', () => {
  assert.equal(run(['spout'], ['emberpup'], [{ by: 'g', a: 'attack', m: 0 }]).ok, 0);
  assert.equal(run(['spout'], ['emberpup'], [{ by: 'h', a: 'play', i: 1, c: 'constructor' }]).ok, 0);
  assert.equal(run(['spout', 'snailor', 'bubblefish'], ['emberpup'], [{ by: 'h', a: 'play', i: 3, c: 'octosplash' }]).ok, 0);
  assert.equal(run(['spout'], ['emberpup'], [{ by: 'h', a: 'play', i: 0, c: 'spout' }]).ok, 0);
  assert.equal(run(['spout'], ['emberpup'], [{ by: 'h', a: 'out' }]).ok, 0);
});

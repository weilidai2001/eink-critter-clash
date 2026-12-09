// Every card in the game, and how a player's deck is built from their partner.
//
// Three types, each beating the next: fire burns leaf, leaf drinks water, water puts out fire.
// A creature has hearts (hp) and two moves: a small one it can always use, and a big one that
// costs energy (a creature in front gains one energy a turn). Stage 2 and 3 creatures grow from
// the creature named in `from`.

export const TYPES = ['fire', 'water', 'leaf'];
export const TYPE_NAME = { fire: 'Fire', water: 'Water', leaf: 'Leaf' };
export const BEATS = { fire: 'leaf', leaf: 'water', water: 'fire' };

export const DECK_SIZE = 20;
export const HAND_START = 5;

function mon(id, name, type, stage, from, hp, small, big) {
  return {
    id,
    kind: 'mon',
    name,
    type,
    stage,
    from,
    hp,
    moves: [
      { name: small[0], dmg: small[1], cost: 0 },
      { name: big[0], dmg: big[1], cost: big[2] },
    ],
  };
}

const LIST = [
  // fire
  mon('emberpup', 'Emberpup', 'fire', 1, null, 4, ['Nibble', 1], ['Spark Bark', 2, 2]),
  mon('flamehound', 'Flamehound', 'fire', 2, 'emberpup', 7, ['Chomp', 1], ['Flame Howl', 3, 2]),
  mon('blazewolf', 'Blazewolf', 'fire', 3, 'flamehound', 10, ['Big Chomp', 2], ['Volcano Roar', 4, 3]),
  mon('matchbug', 'Matchbug', 'fire', 1, null, 4, ['Bump', 1], ['Hot Head', 2, 2]),
  mon('torchbeetle', 'Torchbeetle', 'fire', 2, 'matchbug', 8, ['Horn Jab', 2], ['Torch Blast', 3, 2]),
  mon('chilipep', 'Chilipep', 'fire', 1, null, 4, ['Spicy Kick', 1], ['Hot Hot Hot', 3, 2]),
  mon('magmole', 'Magmole', 'fire', 1, null, 6, ['Dig', 1], ['Lava Rock', 2, 2]),
  // water
  mon('spout', 'Spout', 'water', 1, null, 4, ['Flipper Pat', 1], ['Bubble Spout', 2, 2]),
  mon('wavewhale', 'Wavewhale', 'water', 2, 'spout', 7, ['Tail Slap', 1], ['Big Wave', 3, 2]),
  mon('stormwhale', 'Stormwhale', 'water', 3, 'wavewhale', 10, ['Belly Flop', 2], ['Tsunami', 4, 3]),
  mon('bubblefish', 'Bubblefish', 'water', 1, null, 4, ['Blub', 1], ['Bubble Pop', 2, 2]),
  mon('bubbleshark', 'Bubbleshark', 'water', 2, 'bubblefish', 8, ['Fin Bump', 2], ['Shark Splash', 3, 2]),
  mon('octosplash', 'Octosplash', 'water', 1, null, 4, ['Tickle', 1], ['Ink Jet', 3, 2]),
  mon('snailor', 'Snailor', 'water', 1, null, 6, ['Slime', 1], ['Rain Shell', 2, 2]),
  // leaf
  mon('sproutcub', 'Sproutcub', 'leaf', 1, null, 4, ['Paw Pat', 1], ['Seed Toss', 2, 2]),
  mon('mossbear', 'Mossbear', 'leaf', 2, 'sproutcub', 7, ['Swipe', 1], ['Thorn Hug', 3, 2]),
  mon('oakbear', 'Oakbear', 'leaf', 3, 'mossbear', 10, ['Bear Hug', 2], ['Tree Slam', 4, 3]),
  mon('munchling', 'Munchling', 'leaf', 1, null, 4, ['Munch', 1], ['Leaf Spit', 2, 2]),
  mon('petalwing', 'Petalwing', 'leaf', 2, 'munchling', 8, ['Flutter', 2], ['Petal Wind', 3, 2]),
  mon('pricklet', 'Pricklet', 'leaf', 1, null, 4, ['Poke', 1], ['Needle Rain', 3, 2]),
  mon('mushbun', 'Mushbun', 'leaf', 1, null, 6, ['Hop', 1], ['Spore Puff', 2, 2]),
  // items
  { id: 'berry', kind: 'item', name: 'Berry', text: 'heal' },
  { id: 'zap', kind: 'item', name: 'Zap', text: 'energy' },
];

export const CARDS = {};
LIST.forEach((c) => {
  CARDS[c.id] = c;
});
export const CARD_IDS = LIST.map((c) => c.id);

// Each type: a three-stage starter line, a two-stage line, and two creatures that don't grow.
export const SETS = {
  fire: { starter: ['emberpup', 'flamehound', 'blazewolf'], line: ['matchbug', 'torchbeetle'], singles: ['chilipep', 'magmole'] },
  water: { starter: ['spout', 'wavewhale', 'stormwhale'], line: ['bubblefish', 'bubbleshark'], singles: ['octosplash', 'snailor'] },
  leaf: { starter: ['sproutcub', 'mossbear', 'oakbear'], line: ['munchling', 'petalwing'], singles: ['pricklet', 'mushbun'] },
};
export const PARTNERS = ['emberpup', 'spout', 'sproutcub'];

// A card from outside (a message, a save) is looked up safely: never a prototype key.
export function card(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(CARDS, id) ? CARDS[id] : null;
}

export function isBasic(id) {
  const c = card(id);
  return Boolean(c && c.kind === 'mon' && c.stage === 1);
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = list[i];
    list[i] = list[j];
    list[j] = t;
  }
  return list;
}

// 20 cards: the partner's whole family and its type's other creatures, a few creatures of the
// other two types so a bad match-up can be answered, and five items. Shuffled so the opening hand
// always has a creature to start with.
export function buildDeck(partner, rand) {
  const r = rand || Math.random;
  const type = card(partner).type;
  const own = SETS[type];
  const cards = [
    own.starter[0], own.starter[0], own.starter[1], own.starter[1], own.starter[2],
    own.line[0], own.line[1],
    own.singles[0], own.singles[1],
  ];
  TYPES.forEach((t) => {
    if (t === type) return;
    const s = SETS[t];
    cards.push(s.line[0], s.line[1], s.singles[r() < 0.5 ? 0 : 1]);
  });
  cards.push('berry', 'berry', 'berry', 'zap', 'zap');
  let deck;
  do {
    deck = shuffle(cards.slice(), r);
  } while (!deck.slice(0, HAND_START).some(isBasic));
  return deck;
}

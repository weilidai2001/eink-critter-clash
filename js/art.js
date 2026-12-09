// Black-and-white line art for every card, drawn in a 100 x 100 box, plus the small icons.
// Thick outlines and solid black shapes read well on e-ink; nothing relies on grey or colour.

const K = ' stroke="#000" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
const W = '#fff';
const B = '#000';

function fmt(n) {
  return String(Math.round(n * 10) / 10);
}

// Move, scale and turn a path written in unit coordinates (pairs of numbers only).
function tf(d, x, y, s, deg) {
  const r = ((deg || 0) * Math.PI) / 180;
  const cs = Math.cos(r);
  const sn = Math.sin(r);
  return d.replace(/(-?\d*\.?\d+)[ ,]+(-?\d*\.?\d+)/g, (m, a, b) => {
    const px = Number(a);
    const py = Number(b);
    return fmt(x + s * (px * cs - py * sn)) + ' ' + fmt(y + s * (px * sn + py * cs));
  });
}

function p(d, fill) {
  return '<path d="' + d + '" fill="' + (fill || W) + '"' + K + '/>';
}

function ln(d, w, color) {
  return (
    '<path d="' + d + '" fill="none" stroke="' + (color || B) + '" stroke-width="' + (w || 3) +
    '" stroke-linecap="round" stroke-linejoin="round"/>'
  );
}

function el(cx, cy, rx, ry, fill) {
  return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + (fill || W) + '"' + K + '/>';
}

function ci(cx, cy, r, fill) {
  return el(cx, cy, r, r, fill);
}

function dot(cx, cy, r, fill) {
  return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + (fill || B) + '"/>';
}

function eye(x, y, r) {
  return dot(x, y, r) + dot(fmt(x + r * 0.32), fmt(y - r * 0.36), fmt(r * 0.38), W);
}

// A thick limb or tail: a black stroke with a white one inside, so it looks outlined.
function limb(d, w) {
  return ln(d, w + 6) + ln(d, w, W);
}

const FLAME = 'M0 0 C-0.38 0 -0.56 -0.3 -0.46 -0.62 L-0.27 -0.44 C-0.3 -0.7 -0.14 -0.88 0.04 -1.06 C0.08 -0.86 0.2 -0.74 0.24 -0.6 L0.42 -0.76 C0.58 -0.42 0.46 0 0 0 Z';
const FLAME_IN = 'M0 -0.12 C-0.18 -0.12 -0.22 -0.3 -0.04 -0.5 C0.2 -0.32 0.18 -0.12 0 -0.12 Z';
const DROP = 'M0 -1 C0.16 -0.68 0.42 -0.48 0.42 -0.24 C0.42 -0.02 0.22 0.08 0 0.08 C-0.22 0.08 -0.42 -0.02 -0.42 -0.24 C-0.42 -0.48 -0.16 -0.68 0 -1 Z';
const DROP_SHINE = 'M-0.22 -0.28 C-0.22 -0.4 -0.15 -0.5 -0.08 -0.56';
const LEAF = 'M0 0 C-0.42 -0.22 -0.38 -0.74 0 -1 C0.38 -0.74 0.42 -0.22 0 0 Z';
const LEAF_RIB = 'M0 -0.1 L0 -0.8';

// Base at (x, y), pointing up, turned by deg.
function flame(x, y, s, deg, dark) {
  return p(tf(FLAME, x, y, s, deg), dark ? B : W) + '<path d="' + tf(FLAME_IN, x, y, s, deg) + '" fill="' + (dark ? W : B) + '"/>';
}

function drop(x, y, s, deg, dark) {
  return p(tf(DROP, x, y, s, deg), dark ? B : W) + ln(tf(DROP_SHINE, x, y, s, deg), 2, dark ? W : B);
}

function leaf(x, y, s, deg, dark) {
  return p(tf(LEAF, x, y, s, deg), dark ? B : W) + ln(tf(LEAF_RIB, x, y, s, deg), 2, dark ? W : B);
}

function smile(x, y, w) {
  return ln('M' + (x - w) + ' ' + y + ' Q' + x + ' ' + (y + w * 0.8) + ' ' + (x + w) + ' ' + y, 2.5);
}

function flower(x, y, r) {
  let out = '';
  for (let k = 0; k < 5; k++) {
    const a = (k * 72 - 90) * (Math.PI / 180);
    out += ci(fmt(x + Math.cos(a) * r), fmt(y + Math.sin(a) * r), fmt(r * 0.75));
  }
  return out + dot(x, y, fmt(r * 0.6));
}

const ART = {
  // ---- fire ----
  emberpup: () =>
    limb('M32 74 Q14 72 15 55', 5) +
    flame(15, 57, 18, -10) +
    el(50, 72, 21, 15) +
    limb('M43 78 L43 89', 7) +
    limb('M59 78 L59 89', 7) +
    flame(52, 31, 15, 0) +
    ci(52, 46, 19) +
    p('M37 36 Q24 42 29 59 Q38 56 40 43 Z', B) +
    p('M67 36 Q80 42 75 59 Q66 56 64 43 Z', B) +
    eye(45, 46, 3.6) +
    eye(59, 46, 3.6) +
    el(52, 53, 3.4, 2.4, B) +
    smile(52, 57, 4),

  flamehound: () =>
    limb('M26 62 Q12 56 12 42', 6) +
    flame(12, 44, 22, -12) +
    limb('M28 66 L27 89', 8) +
    limb('M40 68 L40 89', 8) +
    limb('M56 68 L56 89', 8) +
    limb('M66 64 L68 89', 8) +
    el(46, 60, 26, 14) +
    flame(58, 50, 16, -40) +
    flame(64, 42, 18, -12) +
    flame(74, 40, 15, 20) +
    ci(73, 48, 13) +
    el(85, 53, 9, 6.5) +
    el(91.5, 50.5, 3, 2.3, B) +
    p('M66 40 L67 26 L77 37 Z', B) +
    eye(76, 46, 3.2) +
    ln('M83 58 Q87 60 91 57', 2.5),

  blazewolf: () => {
    let out = '';
    [-78, -50, -22, 22, 50, 78].forEach((a) => {
      const r = (a * Math.PI) / 180;
      out += flame(fmt(50 + Math.sin(r) * 20), fmt(42 - Math.cos(r) * 20), 22, a);
    });
    out += flame(50, 20, 24, 0);
    return (
      out +
      p('M24 96 Q20 64 50 60 Q80 64 76 96 Z') +
      flame(50, 92, 20, 0, true) +
      el(36, 92, 8, 4.5) +
      el(64, 92, 8, 4.5) +
      p('M31 34 L35 13 L45 27 Q50 25 55 27 L65 13 L69 34 Q73 48 62 58 Q56 64 50 64 Q44 64 38 58 Q27 48 31 34 Z') +
      p('M36 21 L38 30 L42 27 Z', B) +
      p('M64 21 L62 30 L58 27 Z', B) +
      p('M36 39 L46 43 Q44 48 40 47 Q36 45 36 39 Z', B) +
      p('M64 39 L54 43 Q56 48 60 47 Q64 45 64 39 Z', B) +
      dot(41.5, 44, 1.3, W) +
      dot(58.5, 44, 1.3, W) +
      el(50, 54, 8, 6) +
      el(50, 50.5, 3.6, 2.5, B) +
      ln('M46 57 Q50 60 54 57', 2.5)
    );
  },

  matchbug: () =>
    ln('M30 56 L16 50', 3) +
    ln('M28 66 L14 68', 3) +
    ln('M32 76 L20 84', 3) +
    ln('M70 56 L84 50', 3) +
    ln('M72 66 L86 68', 3) +
    ln('M68 76 L80 84', 3) +
    ln('M50 31 L50 21', 3) +
    flame(50, 15, 14, 0) +
    el(50, 17, 3.6, 4.6, B) +
    ci(50, 63, 23) +
    ln('M50 45 L50 86', 3) +
    dot(40, 60, 4.5) +
    dot(60, 60, 4.5) +
    dot(37, 74, 3.5) +
    dot(63, 74, 3.5) +
    el(50, 40, 13, 10) +
    eye(45, 40, 3) +
    eye(55, 40, 3) +
    smile(50, 45, 3),

  torchbeetle: () =>
    ln('M28 70 L20 88 L14 88', 4) +
    ln('M44 74 L42 90 L36 90', 4) +
    ln('M60 72 L66 89 L72 89', 4) +
    el(44, 60, 30, 18) +
    ln('M16 54 Q44 40 72 52', 2.5) +
    flame(42, 75, 17, 0, true) +
    p('M80 52 Q94 40 87 24 Q86 38 74 50 Z') +
    flame(87, 26, 17, 10) +
    ci(78, 62, 12) +
    eye(82, 59, 3.2) +
    ln('M83 67 Q86 69 89 66', 2),

  chilipep: () =>
    ln('M34 58 L22 50', 3) +
    ln('M60 58 L72 50', 3) +
    ln('M44 82 L42 93', 3) +
    ln('M56 86 L57 94', 3) +
    flame(40, 28, 14, -30) +
    flame(60, 28, 14, 30) +
    p('M38 30 Q28 52 36 72 Q44 90 68 92 Q58 80 57 64 Q58 46 62 30 Q50 24 38 30 Z') +
    p('M35 33 Q41 22 50 27 Q59 22 65 33 Q57 30 50 33 Q43 30 35 33 Z', B) +
    ln('M50 26 Q50 16 57 12', 4) +
    ln('M40 38 L47 41', 2.5) +
    ln('M60 38 L53 41', 2.5) +
    eye(44, 45, 3.4) +
    eye(56, 45, 3.4) +
    p('M43 52 Q50 60 57 52 Z', B),

  magmole: () =>
    el(36, 89, 8, 4) +
    el(64, 89, 8, 4) +
    flame(55, 35, 14, 0) +
    el(50, 64, 30, 25) +
    p('M28 50 L34 40 L45 43 L42 52 Z', B) +
    p('M47 41 L55 33 L64 38 L60 47 Z', B) +
    p('M64 47 L72 41 L76 51 L68 54 Z', B) +
    ln('M35 44 L38 48 L36 51', 1.5, W) +
    ln('M55 37 L57 41 L61 42', 1.5, W) +
    ln('M71 45 L71 49', 1.5, W) +
    ln('M38 60 Q41 57 44 60', 2.5) +
    ln('M56 60 Q59 57 62 60', 2.5) +
    el(50, 69, 9, 6.5) +
    el(50, 65.5, 4, 3, B) +
    smile(50, 72, 3) +
    el(22, 76, 9, 7) +
    el(78, 76, 9, 7) +
    ln('M16 80 L13 86', 2.5) +
    ln('M21 82 L20 88', 2.5) +
    ln('M26 82 L27 88', 2.5) +
    ln('M84 80 L87 86', 2.5) +
    ln('M79 82 L80 88', 2.5) +
    ln('M74 82 L73 88', 2.5),

  // ---- water ----
  spout: () =>
    drop(52, 30, 10, -40) +
    drop(61, 26, 11, 0) +
    drop(70, 30, 10, 40) +
    p('M24 62 Q14 58 10 46 Q16 48 20 52 Q18 42 24 36 Q28 48 30 58 Z') +
    p('M20 66 Q20 42 52 40 Q84 40 84 64 Q84 84 56 84 Q30 84 20 66 Z') +
    ln('M30 74 Q52 82 78 72', 2.5) +
    p('M54 68 Q42 70 35 80 Q49 82 57 73 Z') +
    ln('M58 41 L64 41', 2.5) +
    eye(68, 57, 4) +
    ln('M65 66 Q71 70 77 65', 2.5),

  wavewhale: () =>
    drop(55, 24, 12, -35) +
    drop(65, 18, 13, 0) +
    drop(75, 24, 12, 35) +
    p('M18 60 Q6 56 3 40 Q10 44 14 48 Q12 34 20 27 Q25 44 27 56 Z') +
    p('M12 64 Q14 36 50 34 Q90 34 94 60 Q94 86 58 88 Q24 88 12 64 Z') +
    p('M13 58 Q16 35 50 34 Q88 34 93 58 Q72 47 50 47 Q30 47 13 58 Z', B) +
    ln('M30 42 Q36 37 42 42 Q48 47 54 42 Q60 37 66 42', 2.5, W) +
    ln('M24 72 Q56 84 88 68', 2.5) +
    ln('M42 79 L43 85', 2) +
    ln('M54 81 L54 87', 2) +
    ln('M66 80 L65 86', 2) +
    p('M56 70 Q42 72 33 84 Q51 86 60 75 Z') +
    eye(76, 57, 4.2) +
    ln('M73 67 Q81 72 88 65', 2.5),

  stormwhale: () =>
    limb('M50 32 Q42 20 32 14', 4) +
    limb('M50 32 L50 10', 4) +
    limb('M50 32 Q58 20 68 14', 4) +
    drop(30, 15, 12, -55) +
    drop(50, 9, 13, 0) +
    drop(70, 15, 12, 55) +
    p('M14 66 Q0 72 2 87 Q12 85 18 76 Z') +
    p('M86 66 Q100 72 98 87 Q88 85 82 76 Z') +
    p('M12 66 Q12 30 50 30 Q88 30 88 66 Q88 94 50 94 Q12 94 12 66 Z') +
    p('M13 58 Q16 31 50 31 Q84 31 87 58 Q70 47 50 47 Q30 47 13 58 Z', B) +
    ln('M28 42 Q34 36 40 42 Q46 48 52 42 Q58 36 64 42 Q68 46 72 42', 2.5, W) +
    ln('M27 53 L40 57', 3.5) +
    ln('M73 53 L60 57', 3.5) +
    eye(34, 62, 4.5) +
    eye(66, 62, 4.5) +
    ln('M26 72 Q50 86 74 72', 3) +
    ln('M38 82 L38 88', 2) +
    ln('M50 84 L50 90', 2) +
    ln('M62 82 L62 88', 2),

  bubblefish: () =>
    ci(83, 40, 4.5) +
    ci(88, 28, 3.5) +
    ci(81, 19, 2.5) +
    p('M28 56 L8 40 Q13 56 8 72 Z') +
    p('M36 38 Q44 20 59 34 Z') +
    el(48, 56, 26, 22) +
    p('M34 37 Q25 56 34 75 Q40 77 43 75 Q35 56 43 36 Q38 35 34 37 Z', B) +
    p('M49 63 Q40 72 52 74 Z') +
    eye(60, 50, 5) +
    ci(72, 60, 3),

  bubbleshark: () =>
    ci(95, 44, 3) +
    ci(91, 35, 2.4) +
    p('M18 56 L3 38 L9 56 L3 74 Z') +
    p('M42 42 L50 19 L62 41 Z') +
    p('M10 56 Q32 38 64 40 Q88 42 96 56 Q88 70 64 72 Q32 74 10 56 Z') +
    p('M10 56 Q32 38 64 40 Q88 42 96 56 Q80 53 64 55 Q40 58 10 56 Z', B) +
    p('M50 64 L42 83 L62 68 Z') +
    ci(78, 49, 5) +
    eye(78, 49, 3.2) +
    ln('M74 62 Q84 64 92 60', 2.5) +
    ln('M76 63 L78 66 L80 63.4 L82 66.4 L84 63.3 L86 65.8 L88 62.4', 2) +
    ln('M60 59 Q59 63 60 67', 2) +
    ln('M65 59 Q64 63 65 67', 2),

  octosplash: () =>
    limb('M32 54 Q18 70 26 86 Q30 92 36 88', 6) +
    limb('M42 58 Q36 76 40 92', 6) +
    limb('M50 58 Q52 76 49 93', 6) +
    limb('M58 58 Q64 76 60 92', 6) +
    limb('M68 54 Q82 70 74 86 Q70 92 64 88', 6) +
    drop(85, 38, 10, 25, true) +
    drop(91, 54, 8, 45, true) +
    p('M24 56 Q22 15 50 15 Q78 15 76 56 Q64 62 50 62 Q36 62 24 56 Z') +
    ci(37, 26, 3) +
    ci(62, 24, 3.6) +
    ci(51, 19, 2) +
    ci(40, 42, 7) +
    ci(60, 42, 7) +
    eye(41, 43, 4) +
    eye(61, 43, 4) +
    ci(50, 53, 3),

  snailor: () =>
    ln('M76 44 L70 28', 3) +
    ln('M86 44 L90 28', 3) +
    ci(70, 26, 5.5) +
    ci(90, 26, 5.5) +
    dot(71, 27, 2.7) +
    dot(89, 27, 2.7) +
    p('M10 88 Q10 80 26 80 L70 80 L72 56 Q72 42 82 42 Q92 42 92 56 L90 82 Q88 92 74 92 L18 92 Q10 92 10 88 Z') +
    ci(44, 54, 26) +
    ln('M44 54 Q44 48 50 50 Q56 54 52 61 Q46 68 38 62 Q30 54 36 44 Q44 34 56 38 Q68 44 66 58', 3) +
    smile(82, 60, 4) +
    el(77, 55, 2.2, 2.2, B) +
    el(87, 55, 2.2, 2.2, B),

  // ---- leaf ----
  sproutcub: () =>
    ln('M50 27 L50 15', 3) +
    leaf(50, 16, 15, -55) +
    leaf(50, 16, 15, 55) +
    ci(33, 31, 8) +
    ci(67, 31, 8) +
    dot(33, 31, 4) +
    dot(67, 31, 4) +
    el(50, 77, 20, 16) +
    el(40, 91, 8, 4.5) +
    el(60, 91, 8, 4.5) +
    ci(50, 45, 19) +
    el(50, 52, 8, 6) +
    el(50, 49.5, 3.2, 2.4, B) +
    ln('M47 54 Q50 56.5 53 54', 2) +
    eye(42, 42, 3.4) +
    eye(58, 42, 3.4) +
    el(32, 74, 6, 9) +
    el(68, 74, 6, 9),

  mossbear: () =>
    ci(34, 24, 7) +
    ci(66, 24, 7) +
    dot(34, 24, 3.5) +
    dot(66, 24, 3.5) +
    p('M24 95 Q20 58 50 56 Q80 58 76 95 Z') +
    leaf(29, 62, 15, -75, true) +
    leaf(31, 60, 14, -35, true) +
    leaf(71, 62, 15, 75, true) +
    leaf(69, 60, 14, 35, true) +
    el(50, 81, 14, 12) +
    el(22, 80, 7, 10) +
    el(78, 80, 7, 10) +
    ci(50, 39, 18) +
    el(50, 46, 8, 6) +
    el(50, 43.5, 3.4, 2.4, B) +
    ln('M47 48 Q50 50.5 53 48', 2) +
    eye(42, 36, 3.4) +
    eye(58, 36, 3.4) +
    flower(63, 22, 4.5),

  oakbear: () =>
    limb('M38 28 L30 9', 4) +
    limb('M33 17 L21 12', 4) +
    limb('M62 28 L70 9', 4) +
    limb('M67 17 L79 12', 4) +
    leaf(30, 10, 12, -20, true) +
    leaf(21, 13, 10, -75, true) +
    leaf(70, 10, 12, 20, true) +
    leaf(79, 13, 10, 75, true) +
    ci(32, 30, 7) +
    ci(68, 30, 7) +
    dot(32, 30, 3.5) +
    dot(68, 30, 3.5) +
    p('M16 97 Q12 60 50 56 Q88 60 84 97 Z') +
    ln('M28 70 Q31 80 28 91', 2.5) +
    ln('M72 70 Q69 80 72 91', 2.5) +
    leaf(23, 64, 17, -62, true) +
    leaf(77, 64, 17, 62, true) +
    el(50, 82, 15, 12) +
    el(17, 84, 8, 11) +
    el(83, 84, 8, 11) +
    ln('M13 92 L12 96', 2.5) +
    ln('M18 93 L18 97', 2.5) +
    ln('M87 92 L88 96', 2.5) +
    ln('M82 93 L82 97', 2.5) +
    ci(50, 41, 19) +
    ln('M37 34 L46 37', 3.5) +
    ln('M63 34 L54 37', 3.5) +
    eye(42, 40, 3.4) +
    eye(58, 40, 3.4) +
    el(50, 49, 9, 6.5) +
    el(50, 46, 3.8, 2.6, B) +
    ln('M46 52 Q50 54 54 52', 2),

  munchling: () =>
    leaf(77, 66, 19, 115) +
    ln('M16 82 L15 88', 3) +
    ln('M29 80 L29 87', 3) +
    ln('M45 78 L45 86', 3) +
    ci(17, 74, 9) +
    ci(30, 70, 11) +
    ci(45, 67, 12.5) +
    dot(17, 70, 2.2) +
    dot(30, 65, 2.6) +
    dot(45, 61, 3) +
    ln('M60 42 Q56 30 49 28', 2.5) +
    dot(49, 28, 3.2) +
    ln('M71 41 Q73 30 80 26', 2.5) +
    dot(80, 26, 3.2) +
    ci(66, 56, 16) +
    eye(61, 53, 3.4) +
    eye(72, 53, 3.4) +
    p('M68 63 Q73 66 78 62 Q76 67 70 67 Z', B),

  petalwing: () =>
    ln('M47 30 Q40 16 33 14', 2.5) +
    dot(33, 14, 3) +
    ln('M53 30 Q60 16 67 14', 2.5) +
    dot(67, 14, 3) +
    p('M49 46 Q30 8 12 22 Q3 44 48 54 Z') +
    p('M51 46 Q70 8 88 22 Q97 44 52 54 Z') +
    p('M49 56 Q22 58 19 78 Q28 95 48 64 Z') +
    p('M51 56 Q78 58 81 78 Q72 95 52 64 Z') +
    leaf(37, 44, 20, -62, true) +
    leaf(63, 44, 20, 62, true) +
    leaf(44, 62, 15, -140, true) +
    leaf(56, 62, 15, 140, true) +
    el(50, 58, 5.5, 17) +
    ln('M45 54 L55 54', 2) +
    ln('M45 61 L55 61', 2) +
    ln('M46 68 L54 68', 2) +
    ci(50, 36, 8) +
    dot(47, 35, 1.8) +
    dot(53, 35, 1.8) +
    ln('M47.5 39 Q50 41 52.5 39', 1.8),

  pricklet: () =>
    limb('M36 64 L26 64 Q22 64 22 58 L22 46', 8) +
    limb('M64 56 L74 56 Q78 56 78 50 L78 38', 8) +
    ln('M15 50 L12 49', 2.5) +
    ln('M15 58 L12 59', 2.5) +
    ln('M85 42 L88 41', 2.5) +
    ln('M85 50 L88 51', 2.5) +
    p('M34 92 L34 40 Q34 24 50 24 Q66 24 66 40 L66 92 Z') +
    ln('M42 60 L42 89', 2) +
    ln('M58 62 L58 89', 2) +
    ln('M34 50 L28 48', 2.5) +
    ln('M34 78 L28 79', 2.5) +
    ln('M66 70 L72 69', 2.5) +
    ln('M66 84 L72 85', 2.5) +
    ln('M40 27 L37 22', 2.5) +
    flower(53, 21, 5) +
    eye(44, 43, 3.4) +
    eye(56, 43, 3.4) +
    smile(50, 50, 4) +
    ln('M22 93 L78 93', 3),

  mushbun: () =>
    el(40, 20, 6, 15) +
    el(60, 20, 6, 15) +
    ln('M40 12 L40 26', 2.5) +
    ln('M60 12 L60 26', 2.5) +
    el(40, 92, 8, 4) +
    el(60, 92, 8, 4) +
    el(50, 79, 17, 13) +
    el(50, 58, 20, 14) +
    p('M17 50 Q17 25 50 25 Q83 25 83 50 Q50 43 17 50 Z') +
    dot(32, 39, 4.5) +
    dot(50, 32, 4.5) +
    dot(68, 39, 4.5) +
    dot(42, 44, 2.6) +
    dot(59, 44, 2.6) +
    eye(43, 58, 3.2) +
    eye(57, 58, 3.2) +
    el(50, 63, 2.4, 1.8, B) +
    ln('M47 66 Q50 68 53 66', 2) +
    ln('M28 61 L38 62', 1.8) +
    ln('M28 66 L38 65', 1.8) +
    ln('M72 61 L62 62', 1.8) +
    ln('M72 66 L62 65', 1.8) +
    ci(14, 74, 2.5) +
    ci(86, 70, 3) +
    ci(82, 82, 2),

  // ---- items ----
  berry: () =>
    ln('M50 34 Q50 24 56 16', 4) +
    leaf(56, 20, 22, 60) +
    ci(50, 60, 27) +
    p('M42 34 L46 40 L50 33 L54 40 L58 34 L57 42 L43 42 Z', B) +
    ln('M33 52 Q35 44 42 40', 3) +
    dot(42, 66, 2) +
    dot(56, 58, 2) +
    dot(60, 72, 2) +
    dot(48, 78, 2),

  zap: () =>
    ci(50, 52, 38) +
    p('M56 18 L30 56 L48 56 L42 86 L72 46 L54 46 Z', B) +
    ln('M16 30 L10 26', 3) +
    ln('M86 72 L92 76', 3) +
    ln('M84 26 L90 20', 3),
};

export function art(id) {
  const f = ART[id];
  return (
    '<svg class="art" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    (f ? f() : '') +
    '</svg>'
  );
}

// ---- small icons (24 x 24) ----------------------------------------------------------

const ICONS = {
  fire: () => p(tf(FLAME, 12, 22.5, 21), B) + '<path d="' + tf(FLAME_IN, 12, 22.5, 21) + '" fill="#fff"/>',
  water: () => p(tf(DROP, 12, 21.5, 20), B) + ln(tf(DROP_SHINE, 12, 21.5, 20), 2, W),
  leaf: () => p(tf(LEAF, 12, 23, 21, 35), B) + ln(tf(LEAF_RIB, 12, 23, 21, 35), 2, W),
  heart: () => '<path d="M12 21 C12 21 3 14.5 3 8.6 C3 5.6 5.4 3.4 8.3 3.4 C10 3.4 11.3 4.3 12 5.6 C12.7 4.3 14 3.4 15.7 3.4 C18.6 3.4 21 5.6 21 8.6 C21 14.5 12 21 12 21 Z"',
  bolt: () => '<path d="M14 1.5 L4.5 13.5 L11 13.5 L9.5 22.5 L19.5 9.5 L13 9.5 Z"',
  star: () => '<path d="M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z"',
  hit: () => '<circle cx="12" cy="12" r="7"',
  card: () => '<rect x="5" y="2.5" width="14" height="19" rx="2.5"',
};

const SHAPES = { heart: 1, bolt: 1, star: 1, hit: 1, card: 1 };

// filled: solid; otherwise just an outline (an empty slot).
export function icon(name, filled) {
  let body = ICONS[name] ? ICONS[name]() : '';
  if (SHAPES[name]) {
    // currentColor, so icons turn white on a black button.
    body += filled
      ? ' fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
      : ' fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>';
  }
  return '<svg class="ic ic-' + name + '" viewBox="0 0 24 24" aria-hidden="true">' + body + '</svg>';
}

export function icons(name, n) {
  let out = '';
  for (let k = 0; k < n; k++) out += icon(name, true);
  return out;
}

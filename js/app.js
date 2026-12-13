// The interface: screens, cards, taps and the room connection.
// E-ink rules of thumb: no animation, no hover, big targets, and only repaint what changed.

import { CARDS, PARTNERS, SETS, TYPES, TYPE_NAME, BEATS } from './cards.js';
import { HEAL, LENGTHS, MAX_ENERGY, damage, deckLeft, handCount, hpLeft, normalizeRules, other, strongVs, top } from './rules.js';
import { act, firstFor, info, inProgress, newGame, pickPartner, readyToLock, toggleTeam, unpick } from './match.js';
import { Session } from './session.js';
import { Relay } from './net.js';
import { art, icon, icons } from './art.js';

const params = new URLSearchParams(location.search);
// ?seat=b keeps a second copy of the game apart, so two tabs on one computer can play each other.
const KEY = 'critter-clash:v1' + (params.get('seat') ? ':' + params.get('seat').replace(/\W/g, '') : '');
const TITLE = 'Critter Clash';
const SCREENS = ['home', 'join', 'lobby', 'pick', 'play', 'book', 'help'];

const $ = (sel, root) => (root || document).querySelector(sel);

let store = load();
let session = null;
let relay = null;
let beat = null;
let view = 'home'; // outside a room: 'home' | 'join' | 'book' | 'help'
let overlay = null; // inside a room: null | 'book' | 'help'
let joinCode = '';
let sel = null; // { hand: deck position } or { slot: team slot }
let notice = '';
let uiGid = null;
let openedAt = 0;
let wakeLock = null;

function randomId() {
  return Math.random().toString(36).slice(2, 10);
}

// ---- DOM helpers: touch the DOM only when something changed --------------------

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function setHTML(el, html) {
  if (el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
  }
}

function toggle(el, cls, on) {
  if (el.classList.contains(cls) !== Boolean(on)) el.classList.toggle(cls, Boolean(on));
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
}

// ---- storage -------------------------------------------------------------------

function load() {
  let d = null;
  try {
    d = JSON.parse(localStorage.getItem(KEY));
  } catch (err) {
    d = null;
  }
  if (!d || d.v !== 1) d = { v: 1 };
  d.rules = normalizeRules(d.rules);
  if (!d.room || !d.game) {
    d.room = null;
    d.game = null;
    d.rev = 0;
  }
  return d;
}

function save() {
  if (session) {
    store.game = session.game;
    store.rev = session.rev;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch (err) {
    // private mode or full storage: the game still works, it just won't survive a reload
  }
}

// ---- room ------------------------------------------------------------------------

function role() {
  return store.room ? store.room.role : 'h';
}

function game() {
  return session ? session.game : store.game;
}

function hostGame() {
  const seed = Math.random() < 0.5 ? 0 : 1;
  const code = String(1000 + Math.floor(Math.random() * 9000));
  store.room = { code, role: 'h', id: 'h' + randomId(), seed, peerId: null };
  store.game = newGame(1, store.rules, firstFor(1, seed));
  store.rev = 0;
  save();
  openRoom();
}

function joinGame(code) {
  store.room = { code, role: 'g', id: 'g' + randomId(), seed: 0, peerId: null };
  store.game = newGame(0, store.rules, null); // game 0: waiting to hear from the host
  store.rev = 0;
  save();
  openRoom();
}

function openRoom() {
  closeRoom();
  const room = store.room;
  sel = null;
  notice = '';
  overlay = null;
  openedAt = Date.now();
  uiGid = store.game.gid;
  session = new Session({
    role: room.role,
    seed: room.seed,
    game: store.game,
    rev: store.rev,
    send: (msg) => {
      if (relay) relay.send(msg);
    },
    onChange: onSessionChange,
  });
  relay = new Relay({
    code: room.code,
    role: room.role,
    id: room.id,
    onMessage: onNet,
    onStatus: () => render(),
    onUp: () => {
      if (!session) return;
      session.tick();
      session.push();
    },
  });
  relay.start();
  beat = setInterval(() => {
    if (!session) return;
    session.tick();
    render();
  }, 3000);
  requestWakeLock();
  render();
  setTimeout(autoMoves, 0);
}

function closeRoom() {
  if (beat) clearInterval(beat);
  beat = null;
  if (relay) relay.stop();
  relay = null;
  session = null;
  releaseWakeLock();
}

function leaveRoom(sayBye) {
  const r = relay;
  if (r && sayBye !== false) r.send({ t: 'bye' });
  relay = null;
  closeRoom();
  if (r) setTimeout(() => r.stop(), 500);
  store.room = null;
  store.game = null;
  store.rev = 0;
  save();
  view = 'home';
  overlay = null;
  if (location.search) history.replaceState(null, '', location.pathname + (params.get('seat') ? '?seat=' + params.get('seat') : ''));
  render();
}

function onNet(msg) {
  if (!session || !store.room) return;
  const room = store.room;
  if (msg.to && msg.to !== room.id) return;
  if (msg.t === 'full') {
    if (room.role === 'g' && !room.peerId) {
      const code = room.code;
      leaveRoom(false);
      openModal({
        title: 'Room is full',
        body: '<p>Room ' + esc(code) + ' already has two players. Check the code on the host device.</p>',
        buttons: [{ label: 'OK', value: true, primary: true }],
      });
    }
    return;
  }
  if (msg.t === 'bye') {
    if (msg.from === room.peerId) {
      session.lastSeen = 0;
      render();
    }
    return;
  }
  if (room.role === 'h') {
    if (!room.peerId) {
      room.peerId = msg.from;
      save();
    } else if (room.peerId !== msg.from) {
      if (session.peerOnline()) {
        relay.send({ t: 'full', to: msg.from });
        return;
      }
      // Someone else took the empty seat: start them on a fresh game.
      room.peerId = msg.from;
      session.peerInst = null;
      session.peerRev = -1;
      const g = session.game;
      if (inProgress(g)) session.update(() => newGame(g.gid + 1, g.rules, firstFor(g.gid + 1, room.seed)));
      save();
    }
  } else if (room.peerId !== msg.from) {
    room.peerId = msg.from;
    save();
  }
  session.handle(msg);
}

function onSessionChange(e) {
  if (!e || !e.presence) save();
  const g = session.game;
  if (g.gid !== uiGid) {
    const fresh = uiGid !== null && uiGid !== 0 && role() === 'g';
    uiGid = g.gid;
    sel = null;
    notice = fresh ? 'The host started a new game.' : '';
  }
  render();
  if (e && e.public) setTimeout(autoMoves, 0);
}

// With no creature left to send in, say so: only this device knows its hand is empty of them.
function autoMoves() {
  if (!session) return;
  const me = role();
  const d = info(session.game, me);
  if (d.phase === 'battle' && d.turn === me && d.choices.length === 1 && d.choices[0].a === 'out') {
    session.update((g) => act(g, me, { a: 'out' }));
  }
}

// ---- cards -------------------------------------------------------------------------

function name(id) {
  return CARDS[id] ? CARDS[id].name : '?';
}

function hearts(left, max) {
  let html = '';
  for (let k = 0; k < max; k += 5) {
    html += '<span class="row">';
    for (let j = k; j < Math.min(max, k + 5); j++) html += icon('heart', j < left);
    html += '</span>';
  }
  return html;
}

function bolts(n) {
  let html = '';
  for (let k = 0; k < MAX_ENERGY; k++) html += icon('bolt', k < n);
  return html;
}

function stars(n, of) {
  let html = '';
  for (let k = 0; k < of; k++) html += icon('star', k < n);
  return html;
}

// A move: its name, a dot per heart of damage (doubled against a type it beats), its energy cost.
function moveHTML(c, mv, foeCard) {
  const strong = strongVs(c, foeCard);
  return (
    '<span class="move' + (strong ? ' strong' : '') + '"><span class="mname">' + esc(mv.name) + '</span>' +
    '<span class="dots">' + icons('hit', damage(c, mv, foeCard)) + '</span>' +
    (mv.cost ? '<span class="cost">' + icons('bolt', mv.cost) + '</span>' : '') +
    '</span>'
  );
}

function itemText(c) {
  return c.id === 'berry' ? 'Heals ' + HEAL + ' ' + icon('heart', true) : 'Gives 1 ' + icon('bolt', true);
}

// The big card for a creature in front: picture, hearts, energy and both moves.
function frontHTML(m, foeCard, attrs) {
  const c = top(m);
  return (
    '<div class="front"' + (attrs || '') + '>' +
    '<div class="fart">' + art(c.id) + '</div>' +
    '<div class="finfo">' +
    '<div class="cname">' + esc(c.name) + ' ' + icon(c.type) + '</div>' +
    '<div class="hp">' + hearts(hpLeft(m), c.hp) + '</div>' +
    '<div class="en">' + bolts(m.energy) + '</div>' +
    '<div class="moves">' + c.moves.map((mv) => moveHTML(c, mv, foeCard)).join('') + '</div>' +
    '</div></div>'
  );
}

// A small card: in the hand, or waiting behind the front creature (m is the creature in play).
function smallHTML(id, opts) {
  const o = opts || {};
  const c = CARDS[id];
  const m = o.m;
  const cls = 'card' + (o.sel ? ' sel' : '') + (o.dim ? ' dim' : '') + (c.kind === 'item' ? ' item' : '');
  let html = '<span class="cname">' + esc(c.name) + '</span>';
  html +=
    '<span class="cart">' + art(id) + (c.kind === 'mon' ? '<span class="ctype">' + icon(c.type) + '</span>' : '') +
    (o.badge ? '<span class="badge" title="Strong against their front creature">' + icon('star', true) + '</span>' : '') + '</span>';
  if (c.kind === 'item') html += '<span class="ctext">' + itemText(c) + '</span>';
  else {
    html += '<span class="hp">' + hearts(m ? hpLeft(m) : c.hp, c.hp) + '</span>';
    if (m) html += '<span class="en">' + bolts(m.energy) + '</span>';
    else if (c.from) html += '<span class="ctext">grows from ' + esc(name(c.from)) + '</span>';
  }
  const tag = o.attrs ? 'button' : 'div';
  const label = o.attrs ? ' type="button" aria-label="' + esc(c.name) + '"' + o.attrs : '';
  return '<' + tag + label + ' class="' + cls + '">' + html + '</' + tag + '>';
}

// Everything about one card, for the message box when it is tapped.
function detailHTML(id, foeCard) {
  const c = CARDS[id];
  if (c.kind === 'item') {
    return '<p><b>' + c.name + '</b>: ' + (c.id === 'berry' ? 'heals ' + HEAL + ' ' + icon('heart', true) + ' on your front creature.' : 'gives your front creature 1 ' + icon('bolt', true) + ' energy.') + '</p>';
  }
  let html = '<p><b>' + c.name + '</b> ' + icon(c.type) + ' ' + TYPE_NAME[c.type] + ', ' + c.hp + ' ' + icon('heart', true);
  if (c.from) html += ', grows from ' + name(c.from);
  html += '. Beats ' + icon(BEATS[c.type]) + '.</p><p class="mlist">';
  html += c.moves.map((mv) => moveHTML(c, mv, foeCard)).join('');
  return html + '</p>';
}

function chartHTML() {
  return TYPES.map((t) => '<span>' + icon(t) + ' ' + TYPE_NAME[t] + ' beats ' + icon(BEATS[t]) + ' ' + TYPE_NAME[BEATS[t]] + '</span>').join('');
}

// Text for one thing that happened, from this player's side.
function eventHTML(ev, me) {
  const mine = ev.by === me;
  const who = mine ? 'Your' : 'Their';
  const whom = mine ? 'Their' : 'Your';
  if (ev.k === 'play') return (mine ? 'You put ' : 'They put ') + name(ev.a) + (ev.front ? ' in front.' : ' on the team.');
  if (ev.k === 'up') return who + ' ' + name(ev.a) + ' goes in front.';
  if (ev.k === 'grow') return who + ' ' + name(ev.a) + ' grew into <b>' + name(ev.b) + '</b>!';
  if (ev.k === 'item') {
    if (ev.a === 'berry') return who + ' ' + name(ev.b) + ' ate a Berry: +' + ev.amount + ' ' + icon('heart', true) + '.';
    return who + ' ' + name(ev.b) + ' got a Zap: +' + ev.amount + ' ' + icon('bolt', true) + '.';
  }
  if (ev.k === 'attack') {
    return (
      who + ' ' + name(ev.a) + ' used <b>' + esc(ev.move) + '</b>! ' + (ev.strong ? '<b>Super strong!</b> ' : '') +
      whom + ' ' + name(ev.b) + ' lost ' + ev.dmg + ' ' + icon('heart', true) + '.'
    );
  }
  if (ev.k === 'ko') return whom + ' ' + name(ev.a) + ' is knocked out! ' + (mine ? 'You get' : 'They get') + ' a ' + icon('star', true) + '.';
  if (ev.k === 'switch') return (mine ? 'You' : 'They') + ' switched ' + name(ev.a) + ' for ' + name(ev.b) + '.';
  if (ev.k === 'out') return mine ? 'You have no creatures left.' : 'They have no creatures left.';
  return '';
}

// ---- screens -----------------------------------------------------------------------

function screenName() {
  if (overlay) return overlay;
  if (!store.room) return view;
  const g = game();
  if (store.room.role === 'h' && !store.room.peerId) return 'lobby';
  if (store.room.role === 'g' && g.gid === 0) return 'lobby';
  return info(g, role()).phase === 'pick' ? 'pick' : 'play';
}

function connText() {
  if (!relay || relay.up() === 0) return 'offline, reconnecting';
  if (!session.peerOnline()) return store.room.peerId ? 'friend away' : 'waiting';
  return 'connected';
}

function render() {
  const name = screenName();
  SCREENS.forEach((s) => {
    const el = $('#' + s);
    if (el.hidden !== (s !== name)) el.hidden = s !== name;
  });
  const inRoom = Boolean(store.room);
  const menu = $('#menu-btn');
  if (menu.hidden !== !inRoom) menu.hidden = !inRoom;
  const bar = $('#bar');
  if (bar.hidden !== !inRoom) bar.hidden = !inRoom;
  setText($('#room-line'), inRoom ? 'Room ' + store.room.code + ' · ' + connText() : '');

  let out = { status: '', on: false, actions: [] };
  if (name === 'home') renderHome();
  else if (name === 'join') renderJoin();
  else if (name === 'lobby') out.status = renderLobby();
  else if (name === 'pick') out.status = renderPick();
  else if (name === 'book') {
    renderBook();
    out.status = 'Critter book';
  } else if (name === 'help') {
    setHTML($('#chart-help'), chartHTML());
    out.status = 'How to play';
  } else if (name === 'play') out = renderPlay();
  setText($('#status'), out.status);
  toggle($('#bar'), 'on', out.on);
  renderActions(out.actions);
  document.title = (out.on ? '● ' : '') + TITLE;
  layout();
}

function renderHome() {
  setHTML($('#home-art'), PARTNERS.map((id) => art(id)).join(''));
}

function renderJoin() {
  let boxes = '';
  for (let k = 0; k < 4; k++) boxes += '<span class="digit">' + (joinCode[k] || '') + '</span>';
  setHTML($('#code-boxes'), boxes);
  const go = $('[data-key="join"]');
  if (go) go.disabled = joinCode.length !== 4;
}

function lengthPicker(rules) {
  let html = '<div class="seg">';
  for (const choice of LENGTHS) {
    html +=
      '<button type="button"' + (rules.stars === choice[0] ? ' class="on"' : '') + ' data-len="' + choice[0] + '">' +
      esc(choice[1]) + '<small>' + esc(choice[2]) + '</small></button>';
  }
  return html + '</div>';
}

function renderLobby() {
  const room = store.room;
  const host = room.role === 'h';
  $('#lobby-host').hidden = !host;
  $('#lobby-guest').hidden = host;
  if (host) {
    setText($('#lobby-url'), location.host + location.pathname.replace(/index\.html$/, ''));
    setText($('#lobby-code'), room.code);
    setHTML($('#lobby-rules'), lengthPicker(game().rules));
    return relay && relay.up() ? 'Waiting for your friend' : 'Opening room…';
  }
  setText($('#guest-code'), room.code);
  const slow = Date.now() - openedAt > 12000;
  setText(
    $('#guest-note'),
    !relay || relay.up() === 0
      ? 'Connecting to the relay…'
      : slow
        ? 'No host answering yet. Check that the other device shows room ' + room.code + '.'
        : 'Looking for the host…',
  );
  return 'Joining room ' + room.code;
}

function renderPick() {
  let html = '';
  PARTNERS.forEach((id) => {
    const c = CARDS[id];
    html +=
      '<button type="button" class="partner" data-partner="' + id + '">' + art(id) +
      '<span class="pname">' + esc(c.name) + '</span><span class="ptype">' + icon(c.type) + ' ' + TYPE_NAME[c.type] + '</span></button>';
  });
  setHTML($('#partners'), html);
  setHTML($('#pick-chart'), chartHTML());
  return 'Choose your partner';
}

function renderBook() {
  setHTML($('#chart-book'), chartHTML());
  let html = '';
  TYPES.forEach((t) => {
    const s = SETS[t];
    html += '<h3>' + icon(t) + ' ' + TYPE_NAME[t] + '</h3><div class="book-row">';
    s.starter.concat(s.line, s.singles).forEach((id) => {
      html += '<div class="book-card">' + frontHTML({ stack: [id], dmg: 0, energy: 0 }) + detailFrom(id) + '</div>';
    });
    html += '</div>';
  });
  html += '<h3>Items</h3><div class="book-row">';
  ['berry', 'zap'].forEach((id) => {
    html += '<div class="book-card">' + smallHTML(id) + '</div>';
  });
  setHTML($('#book-list'), html + '</div>');
}

function detailFrom(id) {
  const c = CARDS[id];
  return c.from ? '<p class="from">Grows from ' + esc(name(c.from)) + '</p>' : '<p class="from"></p>';
}

function whoHTML(label, side, of, foe) {
  return (
    '<b>' + label + '</b><span class="stars">' + stars(side.stars, of) + '</span>' +
    '<span class="cnt">' + (foe ? icon('card') + ' ' + handCount(side) + ' in hand · ' : '') + deckLeft(side) + ' in deck</span>'
  );
}

function renderPlay() {
  const g = session.game;
  const me = role();
  const d = info(g, me);
  if (d.phase === 'setup' || d.phase === 'wait') return renderSetup(g, d);
  return renderBattle(g, d, me);
}

function emptySlots(n, label) {
  let html = '';
  for (let k = 0; k < n; k++) html += '<div class="card empty"><span>' + (label || '') + '</span></div>';
  return html;
}

function renderSetup(g, d) {
  const waiting = d.phase === 'wait';
  setHTML($('#foe-info'), '<b>Them</b><span class="cnt">' + (g.peer.ready ? 'Ready!' : 'Picking a team…') + '</span>');
  setHTML($('#foe-team'), emptySlots(2, '?') + '<div class="front empty"><span>?</span></div>');
  setHTML($('#my-info'), '<b>You</b><span class="cnt">Partner: ' + esc(name(g.partner)) + '</span>');
  let team = '';
  for (let k = 0; k < 3; k++) {
    const i = g.team[k];
    if (i === undefined) team += k === 0 ? '<div class="front empty"><span>Front</span></div>' : emptySlots(1, 'Behind');
    else if (k === 0) team += frontHTML({ stack: [g.deck[i]], dmg: 0, energy: 0 }, null, waiting ? '' : ' data-team="' + i + '"');
    else team += smallHTML(g.deck[i], waiting ? {} : { attrs: ' data-team="' + i + '"' });
  }
  setHTML($('#my-team'), team);
  setHTML($('#hand-cap'), '<b>Your hand</b>');
  setHTML(
    $('#hand'),
    d.hand
      .map((h) => {
        const ok = !waiting && CARDS[h.c].kind === 'mon' && CARDS[h.c].stage === 1 && g.team.length < 3;
        return smallHTML(h.c, { dim: !ok, attrs: ok ? ' data-pick="' + h.i + '"' : '' });
      })
      .join(''),
  );
  setHTML(
    $('#msg'),
    waiting
      ? '<p>' + (g.peer.ready ? 'Both ready. Starting…' : 'Waiting for your friend to pick their team.') + '</p>'
      : '<p>Tap creatures in your hand to put them on your team. The first one goes in front; up to two wait behind.</p>',
  );
  const actions = waiting
    ? []
    : [
        { act: 'unpick', label: 'Change partner' },
        { act: 'ready', label: 'Ready!', primary: true, disabled: !readyToLock(g) },
      ];
  return { status: waiting ? 'Waiting for your friend' : 'Pick your team', on: !waiting, actions };
}

function renderBattle(g, d, me) {
  const them = other(me);
  const S = d.sides[me];
  const F = d.sides[them];
  const myFront = S.team[0];
  const foeFront = F.team[0];
  const myCard = myFront ? top(myFront) : null;
  const foeCard = foeFront ? top(foeFront) : null;
  const over = d.phase === 'over';
  const myTurn = !over && d.turn === me;

  if (sel && sel.hand !== undefined && !d.hand.some((h) => h.i === sel.hand)) sel = null;
  if (sel && sel.slot !== undefined && !S.team[sel.slot]) sel = null;

  setHTML($('#foe-info'), whoHTML('Them', F, g.rules.stars, true));
  let foeTeam = '';
  [2, 1].forEach((k) => {
    foeTeam += F.team[k] ? smallHTML(top(F.team[k]).id, { m: F.team[k] }) : emptySlots(1);
  });
  foeTeam += foeFront ? frontHTML(foeFront, myCard) : '<div class="front empty"><span>Knocked out</span></div>';
  setHTML($('#foe-team'), foeTeam);

  setHTML($('#my-info'), whoHTML('You', S, g.rules.stars, false));
  let myTeam = myFront
    ? frontHTML(myFront, foeCard, ' data-slot="0"' + (sel && sel.slot === 0 ? ' data-sel="1"' : ''))
    : '<div class="front empty"><span>Pick who goes in front</span></div>';
  [1, 2].forEach((k) => {
    const m = S.team[k];
    myTeam += m
      ? smallHTML(top(m).id, { m, sel: sel && sel.slot === k, badge: strongVs(top(m), foeCard), attrs: ' data-slot="' + k + '"' })
      : emptySlots(1);
  });
  setHTML($('#my-team'), myTeam);

  setHTML($('#hand-cap'), '<b>Your hand</b>' + (d.hand.length ? '' : '<span class="cnt">empty</span>'));
  setHTML(
    $('#hand'),
    d.hand
      .map((h) =>
        smallHTML(h.c, {
          sel: sel && sel.hand === h.i,
          badge: strongVs(CARDS[h.c], foeCard),
          dim: myTurn && !d.choices.some((c) => c.i === h.i),
          attrs: ' data-hand="' + h.i + '"',
        }),
      )
      .join(''),
  );

  // The message box: the tapped card, or what just happened.
  let msg = notice ? '<p class="notice">' + esc(notice) + '</p>' : '';
  if (sel) {
    const id = sel.hand !== undefined ? d.hand.find((h) => h.i === sel.hand).c : top(S.team[sel.slot]).id;
    msg += detailHTML(id, foeCard);
  } else {
    // The last few things that happened, with what to do now on top.
    const recent = d.events.filter((ev) => ev.n >= d.turnNo - 1).slice(over ? -2 : -3);
    if (over) {
      const why = g.resign ? (g.resign === me ? 'You gave up. ' : 'They gave up. ') : '';
      msg += '<p class="big-line">' + why + (d.winner === me ? 'You win!' : 'They win!') + '</p>';
    } else if (myTurn && !myFront) {
      msg += '<p class="notice">Pick who goes in front: tap a creature behind or in your hand.</p>';
    } else if (!recent.length) {
      msg += '<p>' + (myTurn ? 'You go first! Pick a move, or tap a card to see what it can do.' : 'They go first.') + '</p>';
    }
    msg += recent.map((ev) => '<p>' + eventHTML(ev, me) + '</p>').join('');
  }
  setHTML($('#msg'), msg);

  let actions = [];
  let status;
  if (over) {
    status = d.winner === me ? 'You win!' : 'They win!';
    actions = [
      { act: 'leave', label: 'Leave' },
      g.again
        ? { act: 'none', label: g.peer.again ? 'Starting…' : 'Waiting for them', disabled: true }
        : { act: 'again', label: g.peer.again ? 'Play again (they want to!)' : 'Play again', primary: true },
    ];
  } else if (sel) {
    status = myTurn ? 'Your turn!' : 'Their turn';
    actions = selectionActions(d, me, myTurn);
  } else if (myTurn && myFront) {
    status = 'Your turn!';
    actions = myCard.moves.map((mv, m) => ({
      act: 'atk' + m,
      label: mv.name + ': ' + damage(myCard, mv, foeCard) + ' damage' + (mv.cost ? ', costs ' + mv.cost + ' energy' : ''),
      html: moveHTML(myCard, mv, foeCard) + (strongVs(myCard, foeCard) ? '<span class="super">Super!</span>' : ''),
      disabled: myFront.energy < mv.cost,
      primary: m === 1 && myFront.energy >= mv.cost,
    }));
  } else if (myTurn) {
    status = 'Your turn: pick who goes in front';
  } else {
    status = 'Their turn';
  }
  return { status, on: myTurn, actions };
}

// Buttons for the tapped card: what it can do now, or why it can't.
function selectionActions(d, me, myTurn) {
  const out = [{ act: 'unsel', label: 'Back' }];
  if (!myTurn) return out;
  const S = d.sides[me];
  if (sel.slot !== undefined) {
    if (sel.slot === 0) return out;
    const k = d.choices.findIndex((c) => (c.a === 'switch' || c.a === 'up') && c.slot === sel.slot);
    if (k < 0) out.push({ act: 'none', label: 'Not now', disabled: true });
    else out.push({ act: 'do' + k, label: d.choices[k].a === 'up' ? 'Put in front' : 'Switch in (ends turn)', primary: true });
    return out;
  }
  const h = d.hand.find((x) => x.i === sel.hand);
  const c = CARDS[h.c];
  const opts = [];
  d.choices.forEach((ch, k) => {
    if (ch.i === sel.hand) opts.push(k);
  });
  const front = S.team[0];
  opts.forEach((k) => {
    const ch = d.choices[k];
    let label;
    if (ch.a === 'play') label = front ? 'Add to team' : 'Put in front';
    else if (ch.a === 'grow') label = 'Grow ' + name(top(S.team[ch.slot]).id) + (opts.length > 1 ? (ch.slot === 0 ? ' (front)' : ' (behind)') : '');
    else label = (c.id === 'berry' ? 'Feed to ' : 'Give to ') + name(top(front).id);
    out.push({ act: 'do' + k, label, primary: true });
  });
  if (!opts.length) {
    let why = 'Not now';
    if (c.kind === 'mon' && c.stage === 1) why = 'Team is full';
    else if (!front) why = 'Pick a front creature first';
    else if (c.kind === 'mon') why = 'Needs ' + name(c.from) + ' on your team';
    else if (c.id === 'berry') why = 'No hearts to heal';
    else why = 'Energy is full';
    out.push({ act: 'none', label: why, disabled: true });
  }
  return out;
}

function renderActions(actions) {
  let html = '';
  for (const a of actions) {
    html +=
      '<button type="button" data-act="' + a.act + '"' + (a.html ? ' aria-label="' + esc(a.label) + '"' : '') +
      (a.primary ? ' class="primary"' : '') +
      (a.disabled ? ' disabled' : '') + '>' + (a.html || esc(a.label)) + '</button>';
  }
  const nav = $('#actions');
  setHTML(nav, html);
  if (nav.hidden !== (actions.length === 0)) nav.hidden = actions.length === 0;
  [1, 2, 3].forEach((n) => toggle(nav, 'n' + n, n === actions.length));
}

// ---- layout ----------------------------------------------------------------------

// Everything is sized in rem; pick the root font size so the battle fits the screen.
function layout() {
  const app = $('#app');
  const Wd = window.innerWidth;
  const H = window.innerHeight;
  document.documentElement.style.setProperty('--app-h', H + 'px');
  const landscape = Wd > H * 1.15;
  toggle(app, 'landscape', landscape);
  toggle(app, 'portrait', !landscape);
  const f = landscape ? Math.min(Wd / 50, H / 33.5) : Math.min(Wd / 29.5, H / 45);
  const px = Math.max(11, Math.min(30, Math.floor(f))) + 'px';
  if (document.documentElement.style.fontSize !== px) document.documentElement.style.fontSize = px;
  fitHand();
}

// Shrink the hand's cards until they fit the space left below the caption.
// A grown creature's card (two rows of hearts, "grows from …") is taller than the others, so
// measure the tallest card rather than assume; card sizes are in em, so it scales with the hand.
function fitHand() {
  const hand = $('#hand');
  if ($('#play').hidden || !hand.children.length) return;
  const n = hand.children.length;
  const rem = parseFloat(document.documentElement.style.fontSize) || 16;
  const width = hand.clientWidth;
  const height = $('#hand-box').clientHeight - $('#hand-cap').offsetHeight - 0.2 * rem; // less #hand's margin
  const now = parseFloat(hand.style.fontSize) || 1;
  let tallest = 0;
  for (let k = 0; k < n; k++) tallest = Math.max(tallest, hand.children[k].offsetHeight);
  const ch = tallest / now + 2; // the tallest card at full size, and a little for rounding
  let s = 1;
  for (; s > 0.5; s -= 0.05) {
    const gap = 0.4 * rem * s; // between cards, and #hand's padding on top
    const perRow = Math.max(1, Math.floor((width + gap) / (5.6 * rem * s + gap)));
    const rows = Math.ceil(n / perRow);
    if (rows * (ch * s + gap) <= height) break;
  }
  const v = Math.round(s * 100) / 100 + 'em';
  if (hand.style.fontSize !== v) hand.style.fontSize = v;
}

// ---- actions ---------------------------------------------------------------------

function onAction(a) {
  if (a === 'leave') {
    confirmLeave();
    return;
  }
  if (!session) return;
  const me = role();
  if (a === 'unsel') {
    sel = null;
    render();
  } else if (a === 'ready') {
    if (!readyToLock(session.game)) return;
    session.update((g) => {
      g.ready = true;
    });
  } else if (a === 'unpick') {
    session.update((g) => unpick(g), true);
  } else if (a === 'again') {
    session.update((g) => {
      if (g.again) return false;
      g.again = true;
      return undefined;
    });
  } else if (a.indexOf('atk') === 0) {
    const m = Number(a.slice(3));
    sel = null;
    notice = '';
    session.update((g) => act(g, me, { a: 'attack', m }));
  } else if (a.indexOf('do') === 0) {
    const d = info(session.game, me);
    const choice = d.choices[Number(a.slice(2))];
    if (!choice) return;
    sel = null;
    notice = '';
    session.update((g) => act(g, me, choice));
  }
}

function onCard(t) {
  if (!session) return;
  const g = session.game;
  if (t.dataset.pick !== undefined) {
    session.update((gg) => toggleTeam(gg, Number(t.dataset.pick)), true);
  } else if (t.dataset.team !== undefined) {
    session.update((gg) => toggleTeam(gg, Number(t.dataset.team)), true);
  } else if (t.dataset.hand !== undefined) {
    const i = Number(t.dataset.hand);
    sel = sel && sel.hand === i ? null : { hand: i };
    notice = '';
    render();
  } else if (t.dataset.slot !== undefined) {
    const k = Number(t.dataset.slot);
    sel = sel && sel.slot === k ? null : { slot: k };
    notice = '';
    render();
  } else if (t.dataset.partner !== undefined) {
    session.update((gg) => pickPartner(gg, t.dataset.partner), true);
  } else if (t.dataset.len !== undefined && role() === 'h') {
    const rules = normalizeRules({ stars: Number(t.dataset.len) });
    store.rules = rules;
    if (g.rules.stars !== rules.stars) session.update((gg) => newGame(gg.gid, rules, gg.first));
  }
}

async function changeLength() {
  let rules = Object.assign({}, session.game.rules);
  const pick = await openModal({
    title: 'New game',
    body:
      '<div id="modal-rules">' + lengthPicker(rules) + '</div>' +
      (info(session.game, role()).phase === 'over' ? '' : '<p class="small">This ends the current game for both players.</p>'),
    buttons: [
      { label: 'Cancel', value: null },
      { label: 'Start new game', value: 'go', primary: true },
    ],
    onClick: (btn) => {
      if (!btn.dataset.len) return false;
      rules = normalizeRules({ stars: Number(btn.dataset.len) });
      setHTML($('#modal-rules'), lengthPicker(rules));
      return true;
    },
  });
  if (pick !== 'go' || !session) return;
  store.rules = rules;
  const g = session.game;
  const seed = store.room.seed;
  session.update(() => newGame(g.gid + 1, rules, firstFor(g.gid + 1, seed)));
}

async function confirmLeave() {
  if (!store.room) return;
  const g = game();
  const busy = g && info(g, role()).phase === 'battle';
  const ok = await openModal({
    title: 'Leave room ' + store.room.code + '?',
    body: busy ? '<p>The battle is not finished. Leaving ends it.</p>' : '<p>You can host or join another game after.</p>',
    buttons: [
      { label: 'Stay', value: false },
      { label: 'Leave', value: true, primary: true },
    ],
  });
  if (ok) leaveRoom();
}

async function giveUp() {
  const ok = await openModal({
    title: 'Give up this battle?',
    body: '<p>The other player wins.</p>',
    buttons: [
      { label: 'Keep playing', value: false },
      { label: 'Give up', value: true, primary: true },
    ],
  });
  if (ok && session) {
    const me = role();
    session.update((g) => {
      if (g.resign) return false;
      g.resign = me;
      return undefined;
    });
  }
}

async function openMenu() {
  if (!session) return;
  const d = info(session.game, role());
  const host = role() === 'h';
  const items = [
    ['help', 'How to play'],
    ['book', 'Critter book'],
  ];
  if (host && screenName() !== 'lobby') items.push(['rules', 'New game / game length']);
  if (d.phase === 'battle') items.push(['resign', 'Give up']);
  items.push(['flash', 'Clear ghosting']);
  items.push(['leave', 'Leave room']);
  const body =
    '<div class="menu-list">' +
    items.map((it) => '<button type="button" data-value="' + it[0] + '">' + esc(it[1]) + '</button>').join('') +
    '</div>';
  const pick = await openModal({ title: 'Menu', body, buttons: [{ label: 'Close', value: null }] });
  if (pick === 'help' || pick === 'book') {
    overlay = pick;
    render();
  } else if (pick === 'rules') changeLength();
  else if (pick === 'resign') giveUp();
  else if (pick === 'flash') flashScreen();
  else if (pick === 'leave') confirmLeave();
}

// ---- join keypad -------------------------------------------------------------------

function buildKeypad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'join'];
  $('#keypad').innerHTML = keys
    .map((k) => {
      const label = k === 'del' ? 'Delete' : k === 'join' ? 'Join' : k;
      return '<button type="button" data-key="' + k + '"' + (k === 'join' ? ' class="primary"' : '') + '>' + label + '</button>';
    })
    .join('');
}

function pressKey(k) {
  if (k === 'del') joinCode = joinCode.slice(0, -1);
  else if (k === 'join') {
    if (joinCode.length === 4) {
      const code = joinCode;
      joinCode = '';
      joinGame(code);
      return;
    }
  } else if (joinCode.length < 4) joinCode += k;
  render();
}

// ---- modal -----------------------------------------------------------------------

let modalDone = null;
let modalClick = null;

function openModal(opts) {
  if (modalDone) closeModal(null);
  const modal = $('#modal');
  setText($('#modal-title'), opts.title);
  $('.modal-body', modal).innerHTML = opts.body || '';
  $('.modal-buttons', modal).innerHTML = (opts.buttons || [])
    .map(
      (b, k) =>
        '<button type="button" data-btn="' + k + '"' + (b.primary ? ' class="primary"' : '') + '>' + esc(b.label) + '</button>',
    )
    .join('');
  modal.hidden = false;
  modalClick = opts.onClick || null;
  return new Promise((resolve) => {
    modalDone = (value) => resolve(value);
    modal._buttons = opts.buttons || [];
  });
}

function closeModal(value) {
  const modal = $('#modal');
  modal.hidden = true;
  const done = modalDone;
  modalDone = null;
  modalClick = null;
  if (done) done(value);
}

function onModalClick(event) {
  const btn = event.target.closest('button');
  if (!btn) return;
  if (modalClick && modalClick(btn)) return;
  if (btn.dataset.btn !== undefined) {
    const b = $('#modal')._buttons[Number(btn.dataset.btn)];
    closeModal(b ? b.value : null);
  } else if (btn.dataset.value !== undefined) closeModal(btn.dataset.value);
}

// ---- e-ink helpers ---------------------------------------------------------------

// Full-screen black then white: clears ghosting on e-ink panels.
function flashScreen() {
  const flash = $('#flash');
  flash.className = '';
  flash.hidden = false;
  setTimeout(() => {
    flash.className = 'white';
    setTimeout(() => {
      flash.hidden = true;
    }, 250);
  }, 250);
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && store.room) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (err) {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
}

// ---- start -----------------------------------------------------------------------

function onGo(go) {
  if (go === 'host') hostGame();
  else if (go === 'join') {
    view = 'join';
    joinCode = '';
    render();
  } else if (go === 'home') {
    view = 'home';
    render();
  } else if (go === 'help' || go === 'book') {
    if (store.room) overlay = go;
    else view = go;
    render();
  } else if (go === 'back') {
    if (store.room) overlay = null;
    else view = 'home';
    render();
  } else if (go === 'leave') leaveRoom();
}

function init() {
  buildKeypad();
  document.addEventListener('click', (event) => {
    const t = event.target.closest('button');
    if (!t || t.closest('#modal')) return;
    if (t.dataset.go) onGo(t.dataset.go);
    else if (t.dataset.act) onAction(t.dataset.act);
    else if (t.dataset.key) pressKey(t.dataset.key);
    else if (t.id === 'menu-btn') openMenu();
    else onCard(t);
  });
  // The front creature is a div, not a button: tapping it shows its details.
  document.addEventListener('click', (event) => {
    const f = event.target.closest('.front[data-slot], .front[data-team]');
    if (!f || event.target.closest('button')) return;
    onCard(f);
  });
  $('#modal').addEventListener('click', onModalClick);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!$('#modal').hidden) closeModal(null);
      else if (sel) {
        sel = null;
        render();
      }
    }
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 120);
  });
  const wake = () => {
    if (relay) relay.wake();
    if (session) {
      session.tick();
      session.push();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      wake();
      requestWakeLock();
      render();
    }
  });
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', wake);

  const join = (params.get('join') || '').replace(/\D/g, '');
  if (store.room) {
    if (join && join !== store.room.code && store.room.role === 'g') joinGame(join.slice(0, 4));
    else openRoom();
  } else if (join.length === 4) joinGame(join);
  else render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();

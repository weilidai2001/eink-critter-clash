# Critter Clash

A two-player creature card battle over the internet, one player per device, made for a
black-and-white e-ink tablet (Boox Note Air 2) and playable in any browser. Simple enough for a
five-year-old, with enough choices for an eight-year-old. Static files, no build step, no
dependencies, no server of its own.

All 21 creatures, their names, moves and drawings are original to this game.

## How to play

1. On one device tap **Host a game**, pick how long a game is, and read out the four-digit room code.
2. On the other device tap **Join a game** and type the code on the big keypad.
3. Each player picks a partner: **Emberpup** (fire), **Spout** (water) or **Sproutcub** (leaf). Your
   deck is your partner's whole family, other creatures of its type, a few creatures of the other
   two types, and some Berries and Zaps.
4. Tap creatures in your hand to make a team: one in front, up to two behind. Tap **Ready!**

On your turn you draw a card, then:

- **Add to team** a creature, if there is room.
- **Grow** a creature into the next stage (Emberpup → Flamehound → Blazewolf). It keeps its damage
  but gets more hearts and stronger moves.
- Use a **Berry** (heals 3 hearts) or a **Zap** (+1 energy).
- Finish by **attacking** with your front creature, or by **switching** it with one behind.

Your front creature gains one energy each turn. The small move is free; the big move costs energy.
Each dot is one heart of damage, doubled when the attacker's type beats the target's: fire beats
leaf, leaf beats water, water beats fire. A star marks the cards in your hand that are strong
against the creature in front of you. Knock out 2, 3 or 4 creatures (the host picks) to win.

## Made for e-ink and for young players

- Pure black and white line art, no animation, no hover, big tap targets, tap-only controls.
- Every number is also shown as icons to count: hearts, lightning bolts, damage dots, stars.
- Cards that can't be played right now are drawn with a dashed border, and tapping one says why.
- The message box tells you what the other player just did ("Their Spout used Bubble Spout! Super
  strong!").
- **Menu → Clear ghosting** flashes the panel. **Menu → Critter book** shows every card.
- Survives the real world: lost or repeated messages, the tablet sleeping, or a page reload.

## How it works

The two devices meet through public MQTT relays over secure WebSockets, the same transport as
[eink-battleship](https://github.com/weilidai2001/eink-battleship), including a relay on port 443
for networks that block the usual MQTT ports.

Each device keeps its own deck, so neither can see the other's hand. What travels between them is
the starting team (held back until both players are ready) and a log of moves, where a card becomes
public when it is played. Both devices replay the same log with the same rules, so they always agree
on every heart and star. Only the player whose turn it is can add a move, so the two logs never
conflict; the one that is behind just catches up.

## Development

```bash
npm test     # rules, plus full games between two devices over a lossy relay (Node 18+)
npm start    # serves on http://localhost:8660
```

To play both sides on one computer, open the second tab with `?seat=b` so the two keep separate
saved games, e.g. `http://localhost:8660/?seat=b&join=1234`.

| File | What it does |
|---|---|
| `js/cards.js` | Every card, the three types, and how a deck is built from a partner |
| `js/rules.js` | The battle, replayed from the move log; what a player may do now |
| `js/match.js` | One game as plain data: private deck, setup, moves, merging the other side |
| `js/session.js` | Keeps both devices in step over an unreliable relay |
| `js/net.js`, `js/mqtt.js` | Room topics on public MQTT brokers; a tiny MQTT client |
| `js/art.js` | The line art and icons, as SVG |
| `js/app.js` | Screens, cards, taps, layout |

The code avoids JavaScript and CSS the Boox's older WebView lacks (no optional chaining, `??`,
class fields, CSS `inset`, `aspect-ratio`, `min()/max()` or flex `gap`). When you change a file the
app caches, bump `CACHE` in `sw.js` so installed copies update.

## License

MIT

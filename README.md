# Purrfect Parlor

A cozy cat-café card game for phones. Collect treats, adopt cats and charm visiting patrons. Pick one of four game modes; the first player to reach the goal triggers the last round.

- 2–4 players
- Four modes: Café, Market, Furnish and Territory
- Play against computer cats (easy, normal or hard), or pass one phone around
- Online play with a 4-letter room code
- Three art styles, which you can switch at any time in Settings: Cute pastel, Cozy café and Bold
- Six colour palettes for each style: Classic, Rose, Peach, Mint, Sky and Lavender
- A "Your turn!" summary shows what each opponent did since your last turn; tap to start your turn
- Opponent chips show how many of each token they hold
- End-of-game results with a score race chart (points after every round) and a stats table
- Hall of fame on this phone: records, totals, wins against each computer level and online, and your recent games
- Saves your game on this phone, so you can continue later
- Installable as an app with the **Install game** button in Settings. Once installed, it opens and plays offline.

## How to play

Everyone rolls a die to decide who starts: the highest goes first, and ties roll again.

On your turn, do one of these:

- **Take treats:** 3 different kinds, or 2 of the same kind if at least 4 are in that pile. (In Café you take a whole tray instead.)
- **Reserve a card:** keep it for later (up to 3) and get a golden star, which is wild. You can also reserve the top card of a deck without seeing it.
- **Adopt a card:** pay its cost, shown in the bottom-left corner of the card.

Each card you adopt gives a permanent bonus of one treat (top-right corner). The bonus pays part of every future cost. Some cards also give points (top-left corner).

When your cards match a patron's needs, the patron visits you for 3 points. You can hold at most 10 tokens. The decks have 44, 33 and 22 cards, and there are 12 patrons.

### Modes

| Mode | Goal | What is different |
|---|---|---|
| **Café** | 22 | Take a whole tray of 3 treats. Every cat is Playful, Sleepy or Greedy; each set of all three is worth 2 points, and patrons ask for personalities too. |
| **Market** | 15 | The classic rules above. |
| **Furnish** | 15 | Your cards unlock furniture with a lasting power. Everyone can own every piece. |
| **Territory** | 15 | After adopting, mark a market card with one of your 3 paws so only you can take it, or push a rival's paw off. |

Furniture: the window bed lets you take 4 different treats, the cat tree lets you hold 12 tokens, the cardboard box gives 2 golden stars when you reserve, the café counter makes tier 2 and 3 cards 1 treat cheaper, and the hammock makes your patrons worth 5 points.

### Online, with a room code

1. One phone taps **Host online game**, chooses the mode, the number of players and which seats are computers, and shares the code.
2. The other phones tap **Join online game** and type the code.
3. The host taps **Start game**.

If a player disconnects during a game, a computer cat takes over their seat.

## Hosting

The game is a static site with no build step. To serve it with GitHub Pages:

1. Go to **Settings > Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select the `main` branch and the `/ (root)` folder, then save.

The game is then at `https://<your-username>.github.io/purrfect-parlor/`.

## Run locally

```sh
python3 -m http.server 8140
```

Then open http://localhost:8140. The game does not work from `file://`.

## Tests

```sh
node tests/rules.test.mjs   # 600 computer-only games over all modes, plus mode rules
node tests/modes.cjs        # Playwright: plays each mode to the end by tapping
node tests/dice.cjs         # Playwright: dice for the first turn, on one phone and online
node tests/visit.cjs        # Playwright: popup when a patron visits
node tests/e2e.cjs          # Playwright: local game, then online host + guest
node tests/fit.cjs          # Playwright: no screen needs scrolling on 5 phone sizes
```

`tests/e2e.cjs` needs the local web server on port 8140 and a PeerJS server on 127.0.0.1:9000 (`npm i peer`, then start a `PeerServer` on that port). The page uses that server when its URL has `?peer=127.0.0.1:9000`.

## Project layout

```
index.html            Page shell
css/style.css         Layout and the three themes
js/rules.js           Card set, patrons and the game engine (pure, JSON state)
js/ai.js              Computer players
js/view.js            HTML for cards, tokens and the board
js/main.js            Screens, game flow, computer turns and online play
js/sound.js           Synthesized sound effects
js/stats.js           End-of-game charts and stats, Hall of fame records
js/net/               Room codes and connections (PeerJS)
sw.js                 Service worker: offline play for the installed app
assets/cards/         Card artwork (tier and treat) and card backs
assets/icons/         Treats, patrons, cat avatars, mascot and trophy
vendor/               Third-party libraries
tests/                Rules simulation and browser end-to-end tests
```

## Credits and licences

- PeerJS 1.5.5, MIT licence
- The room-code connection code is adapted from Calcetto Bello by the same author.

Game code: GNU General Public License v3.0. See `LICENSE`.

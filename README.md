# OFFBEAT — think differently

**OFFBEAT** is an original multiplayer knowledge party game for 2–12 friends.
Create a room, share the six-character code (or the invite link / QR code),
and compete in fast rounds of odd, creative, sometimes unreasonably specific
knowledge. Unique answers win. Identical answers split the points and the
dignity.

No installs, no mandatory accounts, no downloads for sound effects (they are
synthesized live with WebAudio). Works on phones.

---

## 📦 Download the complete game

**[`OFFBEAT.zip`](OFFBEAT.zip)** (in this repository's root) contains the
full game: frontend source, multiplayer server, question database, tests,
database schema, and a pre-built copy so it runs immediately.

```bash
unzip OFFBEAT.zip
cd OFFBEAT            # the extracted folder
npm install
npm start             # production build — game on http://localhost:3001
# or development with hot reload:
npm run dev           # http://localhost:5173
```

The game is fully responsive — phones, tablets and desktop all get a
considered layout (stacked thumb-first play on small screens, side rails on
larger ones, 320px → 1920px+).

---

## Quick start (local development)

```bash
npm install
npm run dev        # Vite client on :5173 + game server on :3001 (proxied)
```

Open http://localhost:5173 in two browser windows (or two devices on your LAN
pointing at this machine) to test real multiplayer.

Solo practice: use **Solo practice** on the home screen — the server adds
clearly labelled practice bots. Bots are never disguised as humans.

## Production build

```bash
npm run build      # builds the web client (dist/) and the server (dist-server/)
npm start          # one Node process serves the client + Socket.IO + API
```

The server listens on `0.0.0.0:$PORT` (default `3001`). Deploy it to any
WebSocket-friendly host (a small VPS, Fly.io, Render, Railway, a college
server, …). Set `HOST` if needed and `ADMIN_TOKEN` to protect `/api/admin/stats`.

Docker:

```bash
docker build -t offbeat .
docker run -p 3001:3001 -e ADMIN_TOKEN=change-me offbeat
```

## How a match works

1. **Play with friends** → you get a room code like `RYCD7K`.
2. Share it via the lobby buttons (copy link, WhatsApp, native share, QR).
3. Friends enter the code on the home screen (mechanical letter wheels!) or
   open your `/?room=CODE` link.
4. Ready up in the illustrated waiting room, tweak settings (host), then the
   host **pulls the lever**.
5. Rounds play out with server-owned timers, validation and scoring.
6. **The OFFBEAT Times** newspaper reports the match: headline generated from
   real events, honours (“Confidently Incorrect”, “Last Second Legend”…),
   rankings, round-by-round breakdown, and shareable story/square images.

Modes: **Odd Mind · Brain Bridge · Estimate It · Bluff Master · Category
Chaos · Knowledge Survival · Chain Reaction · Who Knows Me · Pixel Panic ·
Timeline · Odd One Out · Higher or Lower · Two Truths & a Lie · Speed Round ·
Mind Wars** (the flagship mixed tournament with power-ups and a doubled
final round).

## Game modes & scoring notes

- **Odd Mind** — unique valid answer 100 · pair 50 each · 3+ share 20 each.
- **Brain Bridge** — connecting word accepted from a curated list; speed bonus.
- **Estimate It** — symmetric log-ratio closeness (being “100× off” really is
  bad), proper year tolerance, unit conversion (km/mi/m/ft, crore, lakh…).
- **Bluff Master** — invent a fake answer, then spot the real one: +100 for
  truth, +40 per player you fool. You can't pick your own bluff.
- **Category Chaos** — five categories, one letter, 30 seconds.
- **Knowledge Survival** — 3 lives, rising difficulty, sudden-death tiebreaks.
- **Chain Reaction** — one shared chain built simultaneously by everyone
  (each valid word +20), invalid words earn strikes.
- **Who Knows Me** — a featured player answers privately; everyone predicts.
- **Pixel Panic** — original procedurally drawn pictures sharpen over time;
  early guesses pay more; guesses are capped.
- **Timeline** — drag tickets (or use ↑/↓ buttons) into chronological order.
- **Speed Round** — rapid-fire MCQs for 45 seconds.

Power-ups (earned by scoring 80+ in a round, server-validated): Double
Points, Hint, +5s Extra Time, Shield, Second Chance, Swap.

## Architecture

```
apps are not used in this build; the tree is intentionally flat:

src/            React + TypeScript client (Vite)
  components/   Home (intro + wordmark + setup), Lobby, GameScreen (all mode
                boards & reveals), Results (The OFFBEAT TIMES), Panels
                (stats/how-to/settings/packs/admin), Characters (16 SVG
                characters with blink/eye-tracking/moods)
  progression.ts  local profile, XP, 40 achievements, match history
  audio.ts      WebAudio synthesized SFX + haptics
  i18n.ts       EN / Hindi / Hinglish UI strings + microcopy lines
server/
  index.ts      authoritative Express + Socket.IO server: rooms, state
                machine, timers, validation calls, scoring, bots, power-ups,
                reconnection/host migration, REST (/api/health, /api/stats,
                /api/daily, /api/admin/stats, /api/reports)
shared/         code shared verbatim by client and server
  data.ts       curated datasets (countries/capitals, words banks, facts…)
  questions.ts  per-mode question generators + honest pool counts
  validation.ts answer normalisation, aliases, conservative fuzzy matching,
                numeric parsing/scoring, seeded RNG
database/
  schema.sql    full PostgreSQL schema for cloud deployment (see below)
tests/
  validation.test.ts   Vitest unit tests (validation, estimates, pools)
  multiplayer.mjs      two real Socket.IO clients: create→join→play→finish→rematch
  modes-smoke.mjs      one-round bot matches across all modes
```

**Authority model.** The server owns match state, question selection,
deadlines, answer validation, scoring and power-up availability. Clients
receive per-player *views*: correct answers, other players' private
submissions and score-critical metadata are stripped until the reveal phase.
Room state resyncs from a server snapshot after refresh/reconnect; the
server also handles duplicate sessions (newest tab wins), host migration,
disconnected seats with a 60s grace period, and room expiry (2h / empty rooms).

**Motion.** GSAP drives the intro (letters fall, spin, get carried in by a
character and dropped), reveal choreography and rolling counters; CSS
handles character idle/blink/celebrate cycles. `prefers-reduced-motion` and
an in-app Reduced Motion setting are respected. Layout breakpoints are
considered at 320px–1920px; mobile-first stacking on small screens.

## Revamp — what's new

- **17 modes now**: the original 15 plus **Fake Friend** (original social
  deduction — answer questions, secretly spot the saboteur, vote) and
  **Santa's Sack** (seasonal: Christmas MCQs, emoji-carol guessing,
  naughty-or-nice, mystery gifts incl. screen-freezes, and a give-or-steal
  finale; active Dec 20 – Jan 2).
- **Excitement systems**: 3-in-a-row hot streaks (+25, flame badge),
  once-a-match Steal bets (last place vs leader), secret double-or-nothing
  finale wagers, roast awards on the results page, daily streaks with a
  freeze and milestone hats (3/7/30 days), a rare-answer album, and a
  head-to-head rivalry tracker — all host-toggleable where appropriate.
- **Front page**: Today's Odd Question (live same-answer counts), streak
  stamps, last-match headline + rematch, a WANTED poster for your nemesis,
  real open-room classifieds, Friday theme votes, and falling snow in the
  holiday window. New players see only Play / Odd Question / holiday
  banner until they've played.
- **Challenge Link**: share a link — friends get the identical question
  set (deterministic per seed) and chase your score on a shared board.
- **Admin CSV importer**: download a template, preview rows, duplicate
  detection, per-row errors; imports persist on the server and appear in
  live matches.
- **Robustness**: Quick Match only joins public, bot-free rooms; returning
  players resume before lock/password checks; rooms expire after 2h of
  inactivity (sweep); every socket handler is crash-guarded; Pixel Panic
  and Speed Round end early when everyone is done; client countdowns use
  the server clock (offset-corrected).

## Question database — honest counts

The in-app Admin panel (`/api/admin/stats`) reports live pool statistics.
Curated base items total **5,172** across banks/datasets: 985 word-bank
entries (countries incl. capitals, cities, animals, foods, fruits, sports,
all 118 chemical elements, Indian states), **503 facts** (hand-written
Chhattisgarh/Bollywood/cricket/India/JEE-science batches plus facts
generated from the verified capital/element/state reference lists), 30
estimates, 40 bridges, 36 bluffs, 36 dated timeline events, 20 pixel
pictures, and the seasonal Santa set. *Playable prompt combinations* are
far larger because modes combine datasets (every valid category×letter for
Odd Mind, every 4-event timeline ordering, …). The panel shows both numbers
per mode with notes — no inflated totals.

Templated questions are generated only from the verified datasets above or
from computed maths in the datasets; sources are never invented. Unvetted
player packs stay private to their rooms (public distribution would require
moderation review, which is not enabled in this build).

## Testing

```bash
npm test                  # 10 unit tests (validation/scoring/pools/daily)
npm run test:multiplayer  # 19 checks: two live clients, full match, rematch
node tests/modes-smoke.mjs estimate bluff pixel timeline   # per-mode smoke
node tests/revamp-smoke.mjs                               # revamp: quick-match routing, resume, Fake Friend, Santa, streak/steal/wager, imports, challenge
npm run typecheck
npm run build
```

Reported results from the final verification run are in
[`TESTING.md`](TESTING.md).

## Configuration

See [`.env.example`](.env.example). Everything important works with zero
configuration; `ADMIN_TOKEN` is the only recommended secret.

## Known limitations (honest list)

- **Runtime storage is in-memory.** Rooms, daily attempts and reports live
  in server memory and reset on restart. `database/schema.sql` contains the
  full relational schema (users, rooms, matches, questions, achievements,
  friendships, leaderboards, moderation…) to wire PostgreSQL/Prisma/Drizzle
  in production without changing the game protocol.
- **Guest profiles persist locally** (`localStorage`): XP, achievements,
  match history, daily streaks, settings and custom packs. Email/OAuth
  accounts, friend lists and cross-device sync are schema-ready but not
  implemented in this build.
- **Questions are English-only.** The UI translates to English/Hindi/
  Hinglish; properly localized *content* packs are future work.
- **Team mode** from the configuration wishlist is not implemented (no dead
  toggle is shown for it). Spectators, bots and power-ups are fully wired.
- **Chain Reaction** is adapted for simultaneous play (shared chain, strikes)
  instead of strict turn rotation.
- **Pixel Panic pictures** are original vector drawings rendered on a canvas
  (no external/licensed imagery needed), drawn by shape ID server-side.
- **Admin auth** is a shared `ADMIN_TOKEN` header (fine for a college/small
  deployment; use proper accounts + roles behind a real admin UI in cloud).
- **Audio** is synthesized live (no asset files); replace/extend in
  `src/audio.ts` if recorded assets are procured.
- Screenshots were not captured in the sandbox (no browser automation
  available); visual QA was done via responsive CSS review and scripted
  client/server tests. Run it locally to see it move.

## OFFBEAT 2.0 — Batch 3 (social party edition)

Batch 3 turns OFFBEAT into a **social party game** and **replaces wagering**
(steal bets + finale wagers, now off by default, legacy toggles kept) with
**skill-based Comeback challenges**: a trailing player (50+ behind, from
round 3) may accept a challenge — score 60+ that round for a +100 bonus.
Misses never subtract points.

- **8 new games (25 total):** Emoji Decoder, Reverse Trivia, Secret
  Category, Drawing Disaster (live canvas relay, drawer/guessers),
  Memory Mayhem (scene flash), Boss Battle (co-operative — defeat the boss
  together for +50 each, nobody loses), Story Builder, Sound Detective
  (originally synthesized sounds, replayable).
- **Social:** optional accounts (guest mode forever; PIN auth hashed at
  rest, friend codes, presence, instant room invites), friends list,
  permanent squads, private friend leaderboards + global board.
- **Host dashboard:** pause/resume the clock, swap the next two rounds,
  kick players. **Spectators** get an interactive audience poll (no
  points, hidden until reveal). **TV mode:** open `?tv=ROOMCODE` on the
  big screen — questions huge on TV, answers on phones.
- **Teams & tournaments:** 2v2–6v6 team battles (seat-order split, team
  totals on results) and a custom tournament playlist builder
  (pick up to 8 modes in order × 1–3 rounds each).
- **Progression:** skill ranks (Rookie → OFFBEAT Legend), seasonal
  progression, weekly missions, trophy room, character mastery + album
  bios, detailed analytics (accuracy, reaction time, categories,
  originality, form trend), guided first match + mode recommender,
  offline practice packs + adventure ladder, dynamic unlockable themes
  (Classroom, Comic Book, Retro Arcade, Space, Midnight — pure looks).
- **Character customization:** 7 new accessories, glasses, outfit
  presets, signature expression, collectible album. Cosmetics never
  affect scores — forever.
- **Intelligence:** smarter answer validation (synonyms, alternate
  spellings, abbreviations, word order, Hindi/Hinglish aliases,
  Devanagari-safe), profanity masking, adaptive difficulty,
  community question packs with admin moderation queue, per-category
  practice packs. Accounts, squads, community packs and CSV imports
  persist on server disk (`data/*.json`, gitignored); Challenge Link
  scores, Daily Top 5 and Odd Question counts remain in-memory and
  reset on server restart.

## Research note

The creative brief asked to study reference sites (Awwwards, GSAP, Mobbin,
SiteInspire, Godly, Hoverstat, etc.). In this environment the Awwwards and
GSAP homepages were fetched and reviewed for typography/motion language;
the remaining sites were not accessible from the sandbox, so no claims are
made about them. The final art direction (flat vermilion/cobalt/butter on
paper white, hard offset shadows, print-magazine typography, hand-lettered
annotations, original SVG characters) was developed independently rather
than copied from any single reference.

## Credits & licensing

All code, character art, wordmark, pictures and text in this repository are
original works created for OFFBEAT (MIT-style reuse for coursework/personal
projects; no third-party game assets, branding or copyrighted media are
used). Fonts load from Google Fonts (Bricolage Grotesque, DM Sans,
IBM Plex Mono, Caveat) with system-font fallbacks.

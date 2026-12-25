# OFFBEAT — testing report

Run during the final verification pass on this repository (Node 22).

## Executed and passing

| Check | Command | Result |
|---|---|---|
| TypeScript (client + server) | `npm run typecheck` | ✅ pass |
| Production build (Vite + `tsc` server) | `npm run build` | ✅ pass (~158 KB gz client JS) |
| Unit tests | `npm test` | ✅ 10/10 (validation normalisation/aliases/fuzzy rules, numeric units & log-ratio scoring, question generation for all modes, deterministic daily set, pool counts > 1,000 playable prompts) |
| Multiplayer integration | `npm run test:multiplayer` | ✅ 19/19 checks |
| Per-mode smoke matches | `node tests/modes-smoke.mjs <modes>` | ✅ 13/13 modes reached results |

### Multiplayer integration (what it actually proves)

Two independent Socket.IO clients against a freshly spawned server:

- server starts and answers `/api/health`
- joining a non-existent room fails with a clean error
- room creation returns a 6-character code; second client joins
- both clients see the same 2-player lobby state
- host starts the match; question phase arrives with options
- **the correct answer is not present in the client payload during the round**
- server deadlines are present and in the future
- both answers are accepted; resubmission is rejected (idempotent locking)
- the match finishes; the server scores consistently with its reveal
  (entries marked correct carry the points, others don't)
- history carries explanations; results reach **both** clients
- host rematch returns everyone to the lobby

### Mode smoke matches

One-round matches with labelled practice bots for: Odd Mind, Brain Bridge,
Estimate It, Bluff Master (both stages), Category Chaos, Survival (5-round
elimination flow to a finish), Chain Reaction, Who Knows Me (both stages),
Pixel Panic, Timeline, Odd One Out, Higher or Lower, Two Truths & a Lie,
Speed Round. Each finished with server-generated results and no server crash.
(Survival's harness initially timed out on its own wait budget; the server
flow was verified by a phase-logging debug run and a rerun — the harness now
skips reveal phases like a host would.)

## Bugs found by testing and fixed

1. `estimateScore` used one-sided relative error — guessing `100` for a
   `384,400` answer scored points. Replaced with symmetric log-ratio scoring.
2. Plural folding turned “Netherlands” into “netherland” while the alias map
   returned “netherlands”. Alias map now pins the canonical form.
3. 4-letter fuzzy answers (`Inda`→`India`) were rejected; rule now allows a
   1-edit match only when first/last letters agree (short-word safety kept).
4. Server crashed under `tsx` (`__dirname` in ESM scope) — package type
   aligned so dev and production run the same CommonJS output.
5. Disconnect after rematch crashed in `maybeFinishStageEarly` (null match)
   — guarded.
6. Category Chaos initially had only 3 viable letters; bank threshold lowered
   to ≥2 valid answers per category (many more letters qualify).
7. Odd-One-Out could pick duplicate items or a “fruit” intruder that also
   belongs to Foods; groups are now disjoint and items de-duplicated.
8. Test harnesses leaked orphan servers on their ports (npx grandchild);
   they now spawn detached and kill the process group.

## Not executed (honest gaps)

- **No browser screenshots / device lab**: the sandbox has no browser
  automation, so visual QA was code-level (responsive CSS, aria labels,
  reduced-motion handling). Run `npm run dev` locally to inspect.
- **No 12-player load test**: capacity limits are enforced server-side and
  the protocol is broadcast-based, but only 2-client + bot matches were run.
- **PostgreSQL schema not applied**: `database/schema.sql` is reviewed DDL
  for the production wiring; no Postgres instance was available here.
- **Docker image not built**: the Dockerfile is provided but unverified.
- **No automated accessibility audit** (axe/Lighthouse): keyboard paths,
  focus styles, contrast settings and reduced-motion are implemented and
  code-reviewed, not machine-audited.
- **No real-device LAN test**: two-client Socket.IO tests simulate
  independent devices; the same build serves phones via the room code/link.


## Revamp round (Dec 2026)

Executed after the revamp changes:

| Check | Command | Result |
| --- | --- | --- |
| Type safety | `npm run typecheck` | PASS (client + server configs) |
| Unit tests | `npm test` | PASS 10/10 |
| Production build | `npm run build` | PASS |
| Multiplayer integration | `npm run test:multiplayer` | PASS 19/19 (unchanged) |
| Per-mode smoke (12 modes) | `node tests/modes-smoke.mjs` | PASS all |
| Revamp smoke | `node tests/revamp-smoke.mjs` | PASS 59/59 — quick-match routing (public-only, no bots, fallback creates public room), resume-before-lock/password, Fake Friend full round (role secrecy pre-reveal, vote stage, reveal), Santa's Sack 8 rounds incl. gift stage + finale transfers, hot-streak bonus, steal resolution, wager payout, 4-guess Pixel Panic, CSV import add/dedupe/errors + imported question appearing in a live match, odd-question counts, challenge score board + seed determinism |

Bugs found by the revamp tests (all fixed and re-verified):

1. **Santa finale gift stage skipped** when all players answered quickly —
   the early-finish path called `endRound` directly instead of entering
   the gift stage. Found by `revamp-smoke.mjs`; fixed in
   `maybeFinishStageEarly`.
2. **Bot gift picks raced the stage end** — the gift stage's early-finish
   only waited for players who had submitted answers, so bot picks
   (scheduled timers) could be cleared by a host phase-skip before firing.
   Eligibility now always includes bots.
3. A `q`/`m.question` reference error in the same code path, caught by
   `tsc` (tsx would have swallowed it via the socket crash-guard).
4. Test-harness issues (not product bugs): a locked room correctly rejects
   even correct passwords for *new* players (resume-before-lock needs a
   valid prior token — test rewritten to lock the room *after* joining);
   CSV re-import correctly reports duplicates on re-run because imports
   persist on disk across restarts (verified behaviour).

Still **not** executed (unchanged from v1): real-device/browser visual QA
(this sandbox has no browser), 12-player load test, Postgres/Docker/axe
audits. The revamp client was verified by typecheck + build + server-side
integration tests only.

# Milestone 2 — The Game (stages, turns, bets, the machine lab, the duel, the teacher) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A lane of 1–5 players (bots fill a lone player's lane) plays the experiment as a game from start to end:
warm-up throws with bets, Lab 1 "same push" (hypothesis → machine runs → a planted bad reading → conclusion),
Lab 2 "what slows the ball" (surfaces), Lab 3 "who pushes whom" (masses into the pins, slow-motion force arrows),
the tournament with challenge cards, the duel ("both throw together at the same pins; whoever knocks more wins"),
and a summary. The teacher runs the class from a screen (next stage, "eyes on me").

**Architecture:** One pure reducer, `src/game/laneGame.js`, holds a lane's game. The server runs one per lane
(authoritative) and broadcasts its state; in solo mode the client runs the same reducer locally. Measurements that
are pure model (the machine lab, surfaces) are computed inside the reducer with a seeded rng, so every headset
shows the same numbers. Throws with pins stay as in milestone 1 (the thrower simulates, frames stream); the
reducer only gets the result. Bots act through the same actions; a bot's throw is simulated by the lane's
"host" headset (the first human in the lane, or the solo client).

**Tech Stack:** as milestone 1. Server adds `GET /host` (static teacher page) and teacher socket events.

**Spec:** `docs/specs/2026-12-02-newton-cup-design.md` (§1א simplicity, §1ב epistemic moves, §6 stages, §7 teacher, §8 score).

## Global Constraints
- Hebrew RTL text, no narration, no typing. One action at a time; what to press glows. Every stage opens with a task card
  (what, how, why — one line each) shown in the headset AND on the teacher screen.
- Standing, no walking: when it is not your turn you are faded to the bench spot (z +2.4) and back to the line on your turn.
- Bets close when the thrower starts a throw. Confidence: sure / think / guess → right: +30 / +20 / +10, wrong: −10 / 0 / 0.
- A refuted hypothesis scores the same as a confirmed one (points for testing, not for being right).
- Machine: v = F·t/m with F·t = 24 N·s; lab balls 2, 4, 6, 8 kg; 3 runs each; noise ±1.5 %; exactly one planted
  pressure-drop run per lane (×0.75, gauge shows 4.1 bar instead of 6.0) — the right call is to strike it, reason "pressure".
- Surfaces (Lab 2): one ball (4 kg) at 6 m/s, ice/oil/dry/carpet; gates at 2 m and 16 m from the model (`speedAfter`).
- All numbers from `model.js`. Budgets as milestone 1 (≤150 draw calls, ≤400K tris).

## Review Focus
1. A player disconnects mid-stage (their turn, their assigned masses) → the game continues (turn skipped, a bot or another player covers the missing condition).
2. A lane where everyone leaves and someone rejoins → state survives (same lane object on the server).
3. The teacher presses "next" in the middle of a lab → the stage ends with its data filled (skip-fill), the next stage starts cleanly.
4. Duplicate / late actions (double click on a bet, a result for a throw that was cancelled) → ignored.
5. A bot's turn when the lane host leaves → another human becomes host, or the server auto-resolves the bot throw from the model.

---

### Task 1: laneGame core — players, stages, turns, bets, warm-up (pure, tested)
Files: `src/game/laneGame.js`, `tests/laneGame.test.js`.
Produces: `createLaneGame({ lane, seed, stages }) → game` where `game.state` is plain JSON and
`game.act(action) → { ok, events }`. Actions: `join {id,name,color,bot}`, `leave {id}`, `next` (teacher),
`setStage {stage}`, `bet {by, band:'low'|'mid'|'high', conf:'sure'|'think'|'guess'}`, `throwStart {by}`,
`throwResult {by, pinsDown:number[], gates, ball}`, `advance` (after a result pause).
`STAGES = ['lobby','warmup','lab1','lab2','lab3','tournament','duel','summary']`.
Warm-up: 2 throws per player in join order; phase `bet` → `rolling` (on throwStart) → `result` → `advance`.
Bands: low 0–3, mid 4–7, high 8–10. Score = pins + strike bonus 10 + bet points.
Tests: join order and turn rotation; a bet after throwStart is ignored; bet scoring table; strike bonus; a
disconnected player's turn is skipped (Review Focus 1); `next` from warm-up lands in lab1; a duplicate
throwResult is ignored (Review Focus 4).

### Task 2: Lab 1 in the reducer (machine, hypothesis, glitch, conclusion)
Files: `src/game/laneGame.js`, `src/game/labMath.js` (seeded noise, run generation), tests.
Phases: `hypothesis` (each player: `hypothesis {by, dir:'up'|'down'|'same', graph:'up'|'down'|'flat', conf}`;
`fairTest {by, picks:string[]}` from ['force','time','lane','color']) → `measure` (assignment of masses to players
round-robin; `machineRun {by}` adds a run for the next of that player's masses; bots run theirs automatically on
`advance`) → `review` (the glitch row; `strike {by, row, reason:'pressure'|'dislike'|'small'}`) → `conclude`
(`conclude {by, choice:'half'|'same'|'double'}`) → done. Points: fair test both right +20; strike with reason
pressure +40, strike with another reason −10 (the "not because it doesn't suit me" lesson), keep the glitch −0;
conclusion "half" +30; hypothesis consistency (graph matches dir) +10; testing it at all +20.
Tests: masses cover 2/4/6/8 with 1, 2, 3 and 5 players; exactly one glitch row; v(2kg)/v(4kg) ≈ 2 (±4%);
struck row excluded from the means; skip-fill on `next` gives complete data (Review Focus 3).

### Task 3: Server lanes run the game; bots; the teacher screen
Files: `server/index.js`, `server/hostPage/index.html` + `host.js` + `host.css`, `server/bots.js`, tests.
Events: client → `game:act {action}` (server stamps `by` with the socket's id; teacher actions need the host key);
server → `game:state {state}` to the lane room after every change; `game:botThrow {by, ball, power}` to the lane
host. Bots: a lane with exactly one human gets 2 bots ("רובו-1", "רובו-2"). Teacher: `host:hello {key}`,
`host:cmd {cmd:'next'|'eyes'|'restart', lane?:'all'|n}`; host state = all lanes (players, stage, scores, lab1 runs).
Host page: lane cards, the current stage's task card, buttons "השלב הבא" / "עיניים אליי" / "מההתחלה", a class
graph of all Lab 1 runs (mass vs speed, canvas). HOST_KEY env (≥12 chars on Render; `party` locally).
Tests: two clients + teacher; next advances every lane; eyes broadcast; bots join a lone lane and leave when a
second human joins; host key required.

### Task 4: Client stage framework + warm-up in the headset
Files: `src/stages/kit.js` (task card, chips board, toast), `src/stages/warmup.js`, `src/stages/index.js`
(state → presentation), `src/play/turns.js` (bench ↔ line fades), `src/main.js`, e2e.
The client holds `game.state` (from the server or the local reducer), renders the current stage, and sends actions.
Task card: fixed board left of the lane at the line (x −1.1, y 1.55, z 0.2), readable at 1.3 m.
Bet board: in front of the bench spot. Scoreboard: the radar board gains a score list. Eyes-up: a full-view dark
panel "הקשיבו למורה".
E2E (`?test&solo`): lobby → warm-up plays to the end with 2 bots, bets placed, scores > 0.

### Task 5: Lab 1 in the headset (the lane splits; the machine)
Files: `src/stages/lab1.js`, `src/world/channels.js` (5 narrow channels with dividers rising from the lane,
the pneumatic machine with a gauge and a big button), `src/ui/graph.js` (scatter + line, x grows right),
`src/ui/notebook.js` (table board), e2e.
E2E: lab1 plays to done in solo with bots; the glitch row shows 4.1 bar; striking it with "pressure" scores.

### Task 6: The duel (simple)
Files: `src/sim/laneSim.js` (`wide: true` lane — 2× width, no middle gutters; two balls; per-pin first-touch owner),
`src/stages/duel.js`, `src/net/protocol.js` (frames of 77 or 84 floats), e2e.
Rule card: "שניכם זורקים יחד לאותם פינים. מי שמפיל יותר — מנצח." Countdown 3-2-1, both balls go;
pins tint to the colour of the ball that knocked them; if the balls touch, an instant replay at ¼ speed with two
equal force arrows. Pairs by the server; others bet on the winner.

### Task 7: Lab 2 (surfaces), Lab 3 (who pushes whom), tournament cards, summary
Files: `src/stages/lab2.js`, `src/stages/lab3.js`, `src/stages/tournament.js`, `src/stages/summary.js`, reducer parts, e2e.

### Task 8: Full self-play e2e + look screenshots + final review
`?test&solo&auto` plays every stage to the summary; screenshots of each stage looked at.

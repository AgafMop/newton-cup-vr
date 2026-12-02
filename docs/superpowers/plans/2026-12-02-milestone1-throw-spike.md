# Milestone 1 — The Throw Spike (one lane, two headsets) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One bowling lane in VR (Quest 3, standing) and on desktop. You can grab one of 4 rack balls, where a heavy ball visibly lags behind the hand. You throw it by swinging, or with a power meter, and real pins fall. A speed radar shows the numbers. A second headset on the same lane sees the same throw live, through a small Node server.

**Architecture:** Static ES-module client (copied from the `vr-lab-builder` template; three.js r170, no build step) + a small Node/Socket.IO relay server in `server/`. The thrower's client runs the physics (Rapier, 120 Hz fixed step, model-driven lane friction) and streams ball+pin transforms (30 Hz) to its lane room. Spectators only interpolate. All science numbers come from the pure, tested `src/game/model.js`.

**Tech Stack:** three@0.170.0 (import map, jsDelivr), @dimforge/rapier3d-compat (npm for Node tests + same exact version via jsDelivr `+esm` in the import map), socket.io 4.8.x + express 4 (server), socket.io-client 4.8.x (jsDelivr `+esm` in browser, npm in tests), node --test, Playwright.

**Spec:** `docs/specs/2026-12-02-newton-cup-design.md` (§9.1 base, §9.2 throw, §9.3 model, §9.4 network, §9.6 standing, §10 milestone 1)

## Global Constraints

- All on-screen text Hebrew RTL; code, file names, identifiers English. **No narration** (spec §1א). **No typing anywhere.**
- Standing, **no walking**: the rig is placed at the approach; nothing needs turning around; everything within ~100° in front.
- Quest budget: 72 fps, ≤ 150 draw calls, ≤ 400K triangles (`window.__budget` in `?test`, as in the template).
- World axes: x = lateral (+ right when facing the pins), y = up, **lane runs toward −z**, foul line at z = 0, head-pin at z = −18.29. Player stands at z = +1.0. `laneSim`, `laneScene` and tests all use these coordinates.
- Real dimensions: lane length 18.29 m (foul line → head-pin), lane width 1.0541 m, gutter width 0.235 m; pin 1.53 kg, height 0.381 m, max radius 0.0605 m; pin spacing 0.3048 m (rows 0.2640 m apart).
- Rack (spec §6 stage 5): `light-small` 3 kg r 0.109 · `light-big` 3 kg r 0.153 · `heavy-small` 7 kg r 0.109 · `heavy-big` 7 kg r 0.153.
- Every number shown to the student comes from `model.js` (or a sim that a test proves matches it within 3%).
- Rapier: pin the exact version npm installs; the import-map URL uses that same version.
- Playwright runs in small groups (`-g`); any console error fails a test. `npm test` = node unit tests.
- Commit after each task (repo already initialised; identity is set locally).

## Review Focus

1. **Grip released with the ball moving backward or almost still** (a let-go, not a throw) → the ball drops and rolls back to the rack, the throw doesn't count, and nothing is sent to peers. Pinned in Task 3 (`classifyRelease`) and Task 6.
2. **Controller tracking glitch → huge hand speed (e.g. 30 m/s)** → the release speed is clamped to 10 m/s. Pinned in Task 2.
3. **Thrower disconnects or the headset sleeps mid-throw** → peers get `throw:cancel` and reset their pins, and the lane unlocks for the next thrower. Pinned in Task 5.
4. **Spectator joins in the middle of a throw** (misses `throw:start`) → renders from the first frame it gets, with no error. Pinned in Task 7.
5. **Server unreachable** → solo mode within 3 s, and throwing still works. Pinned in Task 7 (e2e with `?server=http://localhost:1`).

---

### Task 1: Scaffold from the template

**Files:**
- Copy: `~/.claude/skills/vr-lab-builder/assets/template/.` → project root
- Modify: `index.html` (title, import map), `package.json`, `.gitignore`

- [ ] **Step 1:** Copy the template into the project root (keep `docs/`). Fill `{{TITLE}}` = `גביע ניוטון`, `{{ONE_LINE_STORY}}` = `באולינג־מעבדה בחוקי ניוטון: זורקים, מודדים, ומתחרים.`, and leave `{{PAGES_URL}}` until Task 8.
- [ ] **Step 2:** `package.json`: name `newton-cup`. Add dependencies `express@^4.22`, `socket.io@^4.8`. Add devDependencies `socket.io-client@^4.8`, `@dimforge/rapier3d-compat` (latest). Scripts: `"start": "node server/index.js"`, `"test": "node --test \"tests/*.test.js\""`, and keep `serve`/`e2e`. Run `npm install && npx playwright install chromium`.
- [ ] **Step 3:** Import map: add `"@dimforge/rapier3d-compat": "https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@<installed>/+esm"` and `"socket.io-client": "https://cdn.jsdelivr.net/npm/socket.io-client@<installed>/+esm"`. `.gitignore`: `node_modules/`, `test-results/`, `playwright-report/`.
- [ ] **Step 4:** Run `npm test`, then `npx playwright test -g "boots"`. Expected: both PASS (the template is untouched apart from the title).
- [ ] **Step 5:** Commit `chore: scaffold from vr-lab-builder template`.

### Task 2: Science model

**Files:**
- Replace: `src/game/model.js` (the template's catalase model goes)
- Replace: `tests/game.test.js` → `tests/model.test.js` (delete template tests that import removed code)

**Interfaces — Produces** (all pure, no three):
`LANE {length:18.29, width:1.0541, gutterW:0.235}` · `PIN {mass:1.53, height:0.381, maxR:0.0605}` · `pinSpots(): {id:number(1..10), x:number, z:number}[]` (pin 1 at x 0, z −18.29) · `BALLS: {id, mass, radius, label}[]` (the 4 rack balls; Hebrew labels `קל-קטן`, `קל-ענק`, `כבד-קטן`, `כבד-ענק`) · `SURFACES {ice:0.01, oil:0.04, dry:0.08, carpet:0.15}` · `GRAVITY {earth:9.8, moon:1.62, mars:3.71}` · `laneDecel(surface, g=9.8): number` · `speedAfter(v0, dist, surface, g=9.8): number` (0 if it stops) · `stopDistance(v0, surface, g=9.8): number` · `machineSpeed(mass, F=120, t=0.2): number` · `handRelease(handSpeed, mass): number` (ARM 6, REF 5, clamp to `MAX_RELEASE = 10`) · `powerToHandSpeed(power): number` (3 + 6·power, power clamped to 0..1) · `hookAccel(surface, spin, g=9.8): number` (= clamp(spin/SPIN_REF, −1, 1) · HOOK_K · μ · g, with SPIN_REF 20 rad/s and HOOK_K 0.15)

- [ ] **Step 1: Write the failing tests** in `tests/model.test.js`:
  - `machineSpeed(4) === 6`; `machineSpeed(2) === 12`; `machineSpeed(8) === 3` (×2 mass → ½ speed).
  - `laneDecel('oil')` ≈ 0.392; same for any mass (the function takes no mass).
  - `speedAfter(6, 16, 'oil')` ≈ 4.843 (±0.01); `speedAfter(6, 16, 'carpet') === 0`; `stopDistance(6,'carpet')` ≈ 12.24; `speedAfter(6, 18, 'ice') / 6 > 0.9`.
  - Order: decel ice < oil < dry < carpet.
  - `handRelease(7, 2) / handRelease(7, 8)` between 1.2 and 1.35; `handRelease(7, 5) === 7`; `handRelease(30, 5) === 10` (glitch clamp, Review Focus 2).
  - `hookAccel('ice', 20)` < 0.02; `hookAccel('dry', 20)` > 0.1; `hookAccel('dry', -20) === -hookAccel('dry', 20)`.
  - `pinSpots()` has 10 entries, ids 1..10, pin 1 at (0, −18.29), pins 7–10 at z ≈ −19.082, adjacent spacing 0.3048 ±0.001.
  - `laneDecel('oil', GRAVITY.moon)` < `laneDecel('oil')` (the moon lane).
- [ ] **Step 2:** `npm test` → FAIL (exports missing).
- [ ] **Step 3:** Implement `src/game/model.js` with the exports above.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: bowling science model`.

### Task 3: Throw math (holding lag, release velocity)

**Files:**
- Create: `src/game/throwMath.js`, `tests/throwMath.test.js`

**Interfaces — Consumes:** `handRelease`, `MAX_RELEASE` from Task 2.
**Produces:**
- `HOLD = {k:1200, c:90, fMax:260}`: spring stiffness (N/m), damping, and force cap (N). Tuned in the headset later.
- `holdStep(s, handPos, handVel, mass, dt, g=9.8) → s`: `s = {p:{x,y,z}, v:{x,y,z}}`. Spring-damper toward the hand, force magnitude capped at `fMax`, plus gravity, integrated semi-implicitly. With a 120 Hz substep inside, it is stable at dt ≤ 0.05.
- `createVelocityTracker(windowMs=80) → {push(tMs, pos), velocity(): {x,y,z}}`
- `classifyRelease(ballVel, ballPos, radius) → {kind:'throw'|'drop'|'lofted', speed}`: `drop` when the horizontal speed is under 1.0 m/s or the velocity points backward (vz ≥ 0, since the lane is toward −z). `lofted` when `ballPos.y − radius > 0.35`.
- `releaseVelocity(ballVel, handSpeed, mass) → {x,y,z}`: the direction is the horizontal direction of `ballVel` (y dropped to 0), and the magnitude is `handRelease(handSpeed, mass)`.
- `spinFromAngular(angVel, dir) → number` (rad/s, signed).

- [ ] **Step 1: Write the failing tests:**
  - Hand still at (0, 1, 0): after 1 s of `holdStep`, the sag (hand.y − p.y) is under 0.07 m for 7 kg and smaller for 3 kg.
  - The same scripted swing for 3 kg and 7 kg (hand moving along −z with speed rising 0 → 7 m/s over 0.4 s): the maximum lag distance for 7 kg is ≥ 1.5× the lag for 3 kg.
  - Velocity tracker on linear motion at (0, 0, −5) m/s sampled every 11 ms returns −5 ±0.05.
  - `classifyRelease({x:0,y:0,z:+2}, …)` → `drop`. `({x:0,y:0,z:-0.5})` → `drop`. `({x:0,y:0,z:-6}, {y:0.2}, 0.109)` → `throw`. `({z:-6}, {y:0.6}, 0.109)` → `lofted`.
  - `releaseVelocity({x:0,y:-3,z:-4}, 7, 5)` has y = 0 and horizontal magnitude 7.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `src/game/throwMath.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: throw math (hold lag, release)`.

### Task 4: Lane simulation (Rapier, no three)

**Files:**
- Create: `src/sim/laneSim.js`, `tests/laneSim.test.js`

**Interfaces — Consumes:** Task 2 model (`LANE`, `PIN`, `pinSpots`, `SURFACES`, `GRAVITY`, `laneDecel`, `hookAccel`).
**Produces:**
- `loadRapier(): Promise<RAPIER>`: `import('@dimforge/rapier3d-compat')`, then `await init()` once, cached.
- `FRAME_LEN = 77`: ball 7 floats (x, y, z, qx, qy, qz, qw), then 10 pins × 7, in id order.
- `createLaneSim(RAPIER, {surface='oil', g=9.8}) → sim` with:
  - `reset()`: pins upright on their spots, ball removed.
  - `launch({ball:{mass, radius}, pos, vel, spin=0})`
  - `step(dt)`: a fixed 1/120 accumulator. While the ball is on the lane surface (z > −18.0, in contact), it applies the model force −laneDecel·mass·v̂ (horizontal) plus lateral `hookAccel·mass`. Lane collider friction is 0. Once over a gutter edge, the ball stays in the gutter channel.
  - `state(): Float32Array(77)`
  - `pinsDown(): number[]`: a pin is down if it is tilted > 45° or its base is off the deck.
  - `gates(): {release:number|null, atPins:number|null}`: ball speed at z = −1 and z = −16.5, read from the sim.
  - `done(): boolean`: true when the ball is past z = −19.5 or stopped (< 0.05 m/s), and all pins have been still for 1.5 s; or after an 8 s cap.
  - `ballVelocity(): {x,y,z}`

- [ ] **Step 1: Write the failing tests** (Node, real Rapier):
  - Untouched pins: after `step` ×3 s, `pinsDown()` is empty.
  - 7 kg, r 0.109, launched at (0, 0.109, −0.5) with velocity (0, 0, −7) on oil: at `done()`, `pinsDown().length ≥ 6`.
  - Gutter: launched at x = 0.6 → `pinsDown()` is empty.
  - Oil, 6 m/s: `gates().atPins` is within 3% of `speedAfter(6, 15.5, 'oil')`.
  - Carpet, 6 m/s: the ball stops before z = −16, `pinsDown()` is empty, and `done()` becomes true within 8 s.
  - Pocket hit (x = +0.06, 7 m/s, oil, averaged over offsets 0.05/0.06/0.07): the lateral deflection angle right after first pin contact is larger for 3 kg than for 7 kg.
  - Spin 20 rad/s: on `ice` the lateral drift at z = −16 is < 0.06 m; on `dry` it is ≥ 0.25 m (and the ball is still on the lane).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `src/sim/laneSim.js`. Pin collider: a compound of a cylinder r 0.055 h 0.25 (centre y 0.13) and a cylinder r 0.03 h 0.13 (centre y 0.31), mass 1.53. Ball: sphere, restitution 0.1, CCD on.
- [ ] **Step 4:** `npm test` → PASS. If the deflection or ≥ 6-pin test is flaky, tune pin friction and restitution only, never the assertions.
- [ ] **Step 5:** Commit `feat: rapier lane simulation`.

### Task 5: Relay server with lanes

**Files:**
- Create: `src/net/protocol.js` (shared, pure), `server/lanes.js`, `server/index.js`, `tests/lanes.test.js`, `tests/server.test.js`, `render.yaml`

**Interfaces — Produces:**
- `protocol.js`: `EV = {JOIN:'lane:join', PEERS:'lane:peers', POSE:'pose', PEER_POSE:'peer:pose', T_START:'throw:start', T_FRAME:'throw:frame', T_END:'throw:end', T_CANCEL:'throw:cancel'}`, `FRAME_LEN` (re-exported, 77), `validPose(a)` (array of 21 finite numbers: head, then left hand, then right hand, 7 floats each), `validFrame(a)` (77 finite numbers), `validJoin({lane, name, color})` (lane integer 1..8, name a string of 1..20 characters, color `#rrggbb`).
- `lanes.js`: `createLanes({maxLanes=8, maxPerLane=5})` → `join(lane, member) → {ok, reason?}` (reason `'full'`), `leave(id) → {lane, cancelledThrow:string|null}`, `peers(lane) → member[]`, `tryStartThrow(lane, id, throwId) → boolean`, `endThrow(lane, id, throwId) → boolean`, `throwerOf(lane) → id|null`.
- `server/index.js`: `startServer({port}) → Promise<{port, close()}>`. When run directly, it uses `PORT` (default 3000). Express `GET /health` → `ok`. The socket.io CORS origins are `CLIENT_ORIGIN` (env, comma-separated), `http://localhost:8080` and `http://localhost:8081`.
  - Events: join with an ack `{ok, id, peers}`, then a broadcast of `PEERS` to the lane.
  - `POSE` (≤ 20/s per socket, extras dropped) → `PEER_POSE {id, pose}` to the others in the lane.
  - `T_START {throwId, ball}` with an ack `{ok}`. It is granted only if the lane is idle, and the server relays it.
  - `T_FRAME {throwId, t, s}` (≤ 40/s): relayed only from the current thrower.
  - `T_END {throwId, s, pinsDown, gates}`: relayed, and the lane unlocks.
  - On disconnect mid-throw: `T_CANCEL {throwId}` goes to the lane, and the lane unlocks.
  - Every handler is wrapped in try/catch. Invalid payloads are ignored.
- `render.yaml`: free plan, frankfurt, `npm ci`, `npm start`, `/health`, `autoDeployTrigger: "off"`, env `CLIENT_ORIGIN` (sync: false), `NODE_VERSION` 22.

- [ ] **Step 1: Write the failing tests:**
  - `lanes.test.js`: the 6th join is `{ok:false, reason:'full'}`. A second `tryStartThrow` while busy is false. `leave` of the thrower returns `cancelledThrow`, and after it `tryStartThrow` by another member is true.
  - `server.test.js` (real server on port 0, socket.io-client):
    - A and B in lane 1, C in lane 2. A starts a throw and sends 3 frames and an end: B receives all of them in order, and C receives none.
    - B's `T_START` during A's throw → `{ok:false}`.
    - A disconnects mid-throw → B gets `T_CANCEL` with A's throwId, and B can then start a throw.
    - A `T_FRAME` with 76 numbers is not relayed.
    - A join with lane 9 → `{ok:false}`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `protocol.js`, `lanes.js`, `server/index.js` and `render.yaml`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: lane relay server`.

### Task 6: The lane in the browser, the throw, solo play

**Files:**
- Create: `src/world/laneScene.js`, `src/play/throwController.js`, `src/ui/radar.js`, `src/core/standing.js`
- Replace: `src/main.js` (the spike boot; no chapters yet). Delete the template's example chapters, `src/game/script.js`/`voices.js`/`handActions.js`, `src/lab/*` and their tests (milestone 2 brings back what's needed from the template's git history in the skill folder).
- Replace: `tests/e2e/play.spec.js` → `tests/e2e/lane.spec.js`

**Interfaces — Consumes:** Tasks 2–4. **Produces:**
- `standing.js`: `placeStanding(engine, {x:0, z:1.0, yaw:0})`. On desktop: eye height 1.6, drag-to-look. In XR: real height (local-floor), and a right-thumbstick press recenters.
- `laneScene.js`: `buildLane(engine) → {group, pins: Mesh[10], rack: {id, mesh}[4], ballMesh(id): Mesh, applyState(Float32Array), resetPins()}`. A good-looking placeholder:
  - glossy wood lane (procedural plank texture plus env map), gutters, pin deck and pit;
  - lathe pins with red neck stripes;
  - a rack at waist height (y 0.9, z +0.55, x 0.45, within reach);
  - neon strips along the lane; the 4 balls in distinct colours with their Hebrew labels on the rack.
- `radar.js`: `createRadar(ui, anchor) → {show({release, atPins, pinsDown, kind}), clear()}`. A board above the lane at z = −3, y 2.2. Speeds shown in m/s and km/h, with numbers wrapped in an LTR isolate.
- `throwController.js`: `createThrowController(ctx) → {throwPower(power, ballId, aimDeg=0): Promise<Result>, onResult(fn)}`, where `Result = {kind, pinsDown:number[], gates, ballId}`.
  - **XR swing:** grip on a rack ball → `holdStep` every frame toward the controller; haptics scale with mass.
  - On release: `classifyRelease`. A `drop` rolls back to the rack; a `throw` or `lofted` → `releaseVelocity` + `spinFromAngular` → `sim.launch`.
  - **Power mode** (XR trigger on a rack ball, desktop Space after clicking a ball): a pendulum meter 0..1..0 at 0.8 Hz; on release, `powerToHandSpeed` → `handRelease`. Aim ±3° with the stick, or the mouse on desktop.
  - While the sim runs: `laneScene.applyState(sim.state())` every frame.
  - When `done()`: `radar.show`, then after 4 s reset the pins and return the ball.
  - In `?test`: `__ctx.throwPower`, `__ctx.lastResult`, `__ctx.sim`.

- [ ] **Step 1: Write the failing e2e tests** (`lane.spec.js`):
  - `boots`: no console errors, `__ctx.ready`, `__budget.calls ≤ 150`. Take a screenshot to `test-results/shots/lane.png` and **look at it**.
  - `solo throw`: `?test&solo`, `throwPower(0.8, 'heavy-small', 0)` → `lastResult.kind === 'throw'` and `pinsDown.length ≥ 6`, and the radar text includes the release speed.
  - `drop is not a throw` (Review Focus 1): `__ctx.releaseHeld({x:0, y:0, z:+1})` (a test hook that releases a held ball with that velocity) → no sim launch, and the ball is back on the rack within 3 s.
- [ ] **Step 2:** `npx playwright test -g "boots|solo throw|drop"` → FAIL.
- [ ] **Step 3:** Implement the four modules and the new `main.js` (boot: engine → input → ui → audio → lane → standing → throw controller; `ctx.ready = true`).
- [ ] **Step 4:** Run the same tests → PASS. Then run `npm test` → PASS (no unit test imports the deleted files).
- [ ] **Step 5:** Commit `feat: playable solo lane with swing and power throw`.

### Task 7: Two headsets on one lane

**Files:**
- Create: `src/net/config.js`, `src/net/client.js`, `src/net/remoteThrow.js`, `src/world/avatars.js`, `tests/remoteThrow.test.js`
- Modify: `src/main.js`, `src/play/throwController.js`, `playwright.config.js` (second webServer: `node server/index.js` with `PORT=3998`), `tests/e2e/lane.spec.js`

**Interfaces — Consumes:** Task 5 protocol and events, Task 6 `applyState` and `onResult`. **Produces:**
- `config.js`: `serverUrl(params) → string|null`. Priority: `?server=`, then `http://localhost:3998` under `?test` on localhost, then `http://localhost:3000` on localhost, then the `SERVER_URL` constant (empty until Task 8, which means solo).
- `client.js`: `connectLane({url, lane, name, color}) → Promise<net|null>` (null = solo after a 3 s timeout). `net = {id, peers, sendPose(arr21), startThrow(throwId, ball): Promise<boolean>, sendFrame(throwId, t, s), endThrow(payload), on(event, fn)}`. Lane from `?lane=` (default 1). Name from `?name=`, otherwise `שחקן/ית <2 digits>`, with a random colour.
- `remoteThrow.js`: `createRemoteThrow({delayMs=100}) → {push(t, s), sample(nowT): Float32Array|null, finish(s), cancel()}`. Positions interpolate linearly, and quaternions are normalised-lerped. A throw can start from any first frame, without `T_START` (Review Focus 4). `finish` sets the exact final state.
- `avatars.js`: `createAvatars(engine, ui) → {set(id, pose21), remove(id), setPeers(list)}`. A helmet head with a dark visor, two hands, a name label and the player's colour. Smoothed at 15 Hz.
- `throwController` additions: before launching, `startThrow` is called. If it returns false: the toast "מישהו זורק עכשיו, רגע…" (someone is throwing, one moment), and the ball goes back to the rack. While the throw runs, frames go out at 30 Hz, and `endThrow` goes out at done. The incoming `T_CANCEL` → reset the pins. In `?test`: `__ctx.remoteLast` = the last remote `T_END` payload, and `__ctx.netMode` = `'online'|'solo'`.

- [ ] **Step 1: Write the failing tests:**
  - `remoteThrow.test.js`: frames at t = 0 / 33 / 66 (ball x 0 / 1 / 2) → `sample(50 + 100)` gives ball x ≈ 1.5. Pushing the first frame at t = 500 without a start → `sample` doesn't throw. `finish(s)` → `sample` returns exactly `s`. `cancel()` → `sample` returns null.
  - e2e `sync`: two pages (contexts) with `?test&lane=1`. A: `throwPower(0.8,'heavy-small',0)`. B: wait for `__ctx.remoteLast`. Then: B's `pinsDown` equals A's `lastResult.pinsDown`, and every pin mesh position in B is within 0.01 m of A's. A screenshot from B is saved and **looked at**.
  - e2e `avatar`: in B, A's avatar head is visible and within 0.1 m of A's camera position (desktop pose).
  - e2e `offline` (Review Focus 5): `?test&server=http://localhost:1` → within 5 s `netMode === 'solo'`, and `throwPower` still knocks pins.
- [ ] **Step 2:** Run `npm test` and `npx playwright test -g "sync|avatar|offline"` → FAIL.
- [ ] **Step 3:** Implement the modules and wire them in `main.js` and `throwController`.
- [ ] **Step 4:** Run the same → PASS. Re-run `-g "boots|solo throw|drop"` → PASS.
- [ ] **Step 5:** Commit `feat: two players on one lane over the relay server`.

### Task 8: Publish for the headset test (needs the user's approval at each step)

**Files:** Modify `src/net/config.js` (`SERVER_URL`), `index.html` (`{{PAGES_URL}}`), `render.yaml` (the `CLIENT_ORIGIN` note)

- [ ] **Step 1:** Ask the user (in Hebrew) before creating the GitHub repo. Proposed name `newton-cup-vr`, under the same account as the cars lab. After approval: `gh repo create`, push, enable Pages (main, root). Wait until the Pages URL returns 200.
- [ ] **Step 2:** Render: give the user numbered click-by-click steps ("רק אתה יכול": only you can do this): New → Blueprint → the repo; `CLIENT_ORIGIN` = the Pages origin. Open the page with `start chrome --new-window "https://dashboard.render.com/blueprints"`. Get the service URL from the user.
- [ ] **Step 3:** Set `SERVER_URL` and `{{PAGES_URL}}`, commit, push (with approval), and wait for Pages to update. Check that `<render-url>/health` returns `ok`.
- [ ] **Step 4:** Verify from the desktop: two Chrome windows on the Pages URL with `?lane=1` → a throw in one appears in the other.
- [ ] **Step 5:** Hand over the headset checklist (Hebrew): the link, the controls, and **what only the headset can tell us**: whether a heavy ball feels heavier than a light one, whether swing throws go where intended, standing comfort, two headsets seeing the same throw, and fps.

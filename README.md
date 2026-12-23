# גביע ניוטון (Newton Cup) — multiplayer VR bowling lab

A 9th-grade lab on Newton's laws as a bowling game for Meta Quest 3 (WebXR, seated or standing, up to 5 players per lane,
the whole class in one hall) and desktop browsers. Spec: `docs/specs/2026-12-02-newton-cup-design.md`.
Plans: `docs/superpowers/plans/`.

## Run locally
```bash
npm install && npx playwright install chromium   # once
npm start                                        # the lane server on :3000 (prints a teacher key if HOST_KEY is unset)
npm run serve                                    # the game on http://localhost:8080
```
- Students: `http://localhost:8080/?lane=1` (add `&name=דנה` to skip the random name). `?solo` plays alone with two bots, no server.
- Teacher: `http://localhost:3000/host/#key=<the printed key>` — next stage for the whole class, "eyes on me", the class graph.
- The headset needs HTTPS: publish the client on GitHub Pages and the server on Render (`render.yaml`, set `HOST_KEY` ≥ 12
  characters and `CLIENT_ORIGIN` = the Pages origin), then put the Render URL in `src/net/config.js` (`SERVER_URL`).

## Tests
```bash
npm test                                   # science model, throw math, Rapier lane physics, game reducers, server
npx playwright test -g "boots"             # browser tests: run in small groups
npx playwright test -g "solo throw|drop"
npx playwright test -g "hands:|exit:"       # IWER Quest 3 hands and controllers
npx playwright test -g "sync:|avatar:|offline:"   # two players on one lane (starts a test server on :3998)
npx playwright test -g "look:"             # art screenshots → test-results/shots
npx playwright test -g "full game"         # the whole game playing itself, solo with bots (~10–20 min)
```

Add `LAB_GPU=1` to run the browser tests on the real graphics card (much faster). The two-player and teacher tests need
port 8080: the server refuses other origins.

## Art (Blender 5.1 → baked light)
```bash
blender -b --factory-startup --python blender/build_hall.py    # the hall + raw light: lamps, and daylight (add -- --only daylight for that one)
blender -b --factory-startup --python blender/denoise_lightmap.py -- --map lightmap       # → assets/hall_lightmap.webp (again with --map daylight)
node tools/optimize.mjs blender/cache/hall_raw.glb assets/hall.glb
SHOT_TAG=x npx playwright test -c playwright.gpu.config.js                                # look at it → .superpowers/look-gpu
node tools/cover-shots.mjs                                                                # assets/cover.jpg, og.jpg
```
Views outside: `python tools/build_views.py` → `assets/views/` (land only; `src/world/scenery.js` paints every sky, rain and snow).
From Poly Haven (CC0): "Klippad Sunrise 2" (desert), "Simons Town Rocks" (sea), "Stierberg Sunrise" (snow), "Sunset JHB Central" (city). Sign lettering: Secular One (SIL OFL).

## The game (stages)
lobby → warm-up (turns, bets with confidence, "does one strike prove it?") → Lab 1 "the same push" (Newton 2:
hypothesis, fair test, the machine, a planted pressure drop to strike, conclusion with evidence rows) → Lab 2 "what
slows the ball" (Newton 1, four surfaces, spin on ice vs wood) → Lab 3 "who pushes whom" (Newton 3, slow motion with
equal arrows) → tournament (challenge cards: ice, dry wood, moon, heavy pins) → duel (both throw together at the same
pins) → summary (the sentence, saw vs inferred, your numbers).

## Controls
On Quest, open the HTTPS game in the headset browser and enter VR with hand tracking active.
Face the pins while the view centers. Either hand can point and pinch (thumb to index finger)
to choose an answer or pick up a ball. A nearby ball can also be pinched directly.
Keep the pinch closed and move sideways to shift the dotted line. Push forward a short distance
and open the pinch during the push. Opening at rest returns the ball. Losing tracking cancels the grab.
Point at the left wrist tag with the right hand and pinch to open the exit prompt.

The assisted throw maps forward wrist motion to the power meter. Its displayed speeds are simulated
ball speeds at the gates, not measured hand speeds. The controller swing retains the unassisted model.

| | Headset | Desktop |
|---|---|---|
| swing throw | grip a ball (from a distance too), swing, let go | — |
| power throw | trigger on a ball, hold trigger, release | click a ball, hold Space, release |
| aim (power) | right stick | arrow keys |
| choose on a board | trigger | click |
| recenter | right stick press | — |
| walk in the hall | point at the floor, trigger or pinch | click the floor |
| turn | left stick | drag |
| choose landscape, hour, weather | "נוף" tag on the left wrist | "נוף והליכה" button |
| back to the lane | the "חזרה למסלול" button | the same, or H |

## URL flags
`?view=desert|sea|snow|city` · `?time=day|dusk|night` · `?weather=clear|cloudy|rain|snow` what is outside (otherwise the last choice on this device).
`?solo` no server · `?lane=N` · `?name=…` · `?server=URL` · `?free` free throwing, no game · `?quality=quest` no PC
post-processing · `?test` audits + `window.__ctx` (implies fast `?auto` play) · `?look` art hooks with the PC tier on.

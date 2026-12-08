# Scene Sleuth

A movie-guessing game that runs inside Reddit as a Devvit Web app. Each round hides a film clip behind a grid of black squares. Players pick a difficulty (Easy 3×3, Medium 4×4 or Hard 5×5), unlock squares, choose a moment on the timeline, watch five seconds at a time through the squares they've opened, and try to name the movie while keeping as many points as they can.

- **Client:** React 19 + TypeScript + Tailwind 4, built by Vite with `@devvit/start`
- **Server:** Devvit Web server (Hono on Devvit's serverless Node runtime, as in Reddit's official React template)
- **Storage:** Devvit Redis (one keyspace per subreddit install)
- **Identity and permissions:** Reddit's own user context and moderator permissions

---

## Quick start

```bash
npm install
npm run login          # devvit login (one time)
npm run dev            # devvit playtest: builds, uploads a dev version, opens a test subreddit
```

Then in the playtest subreddit, everything for moderators starts from the **subreddit's ⋯ menu** (shown to moderators only). No existing game post is needed:

| Menu item | What it does |
|---|---|
| **Scene Sleuth: New Game** | Opens the moderator dashboard straight on the new-game form |
| **Scene Sleuth: Manage Games** | Opens the dashboard's game list: edit, test as player, publish, unpublish, delete |

1. **New game:** enter the public title and the movie title, upload a clip, **Save draft**. Moderators don't set a difficulty; each player picks their own.
2. **Test as player** to play the draft in a preview round, then **Publish**.
3. **Publish** puts the game live and posts it to the subreddit in one step. The row then shows **View post**. Publishing is safe to repeat: it never creates a second post for the same game. Unpublishing hides the game, the post shows "not available", and publishing again reuses the same post (or makes a new one if the old post was deleted). If Reddit fails to create the post, the game stays published and a **Post to subreddit** button appears to retry.

**How the dashboard works.** Devvit can only show the app's own screens inside a post, and its menu forms can't upload video. So the first time a moderator uses one of these menu items, the app creates a single **"Scene Sleuth: moderator dashboard"** post and immediately removes it from public view. Moderators can still open removed posts; regular users won't see it in the feed. Every later menu click reopens that same post, and if it's deleted, the next click makes a new one. A non-moderator who reaches it by link sees a short note instead of the tools, and every dashboard action is re-checked as a moderator action on the server. Moderators can also still reach the dashboard from any game post via the gear icon.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | `devvit playtest`, a live dev build in your test subreddit |
| `npm run build` | Vite build of client (`dist/client`) and server (`dist/server/index.cjs`) |
| `npm run type-check` | `tsc --build` across client, server, shared and tests |
| `npm run lint` | ESLint (incl. React hooks rules) |
| `npm test` | Vitest: unit, integration and playback tests |
| `npm run check` | all of the above |
| `npm run deploy` | `check` then `devvit upload` |
| `npm run launch` | deploy, then `devvit publish` for review |
| `npm run preview:local -- clip.mp4 "Movie Title"` | offline UI harness (see below) |

Requires Node 22.2+ (the template's `.nvmrc` pins 24.x).

### Deploying to a subreddit

1. `npm run deploy` uploads a new app version.
2. Install it on a subreddit you moderate from the app's page on developers.reddit.com (or keep using the playtest subreddit).
3. `npm run launch` submits it for publishing. Published apps get 5 GB of Redis per install instead of 100 MB. This matters for uploaded clips, see below.

### Offline UI harness

`tools/local-preview.ts` serves the built client and the **real** server app (same routes, services and validation) backed by an in-memory store and a fake Reddit identity. It's for fast UI work and browser testing without Reddit. It never ships.

```bash
npm run build
npm run preview:local -- path/to/clip.mp4 "Movie Title"
# http://localhost:5174/game.html          as a player
# http://localhost:5174/game.html?as=mod   as a moderator
# http://localhost:5174/splash.html        inline feed view
```

---

## How the core video experience works

There is **one** `<video>` element and **one** `<canvas>`. The video element is never displayed (opacity 0, 1 px, no pointer events) and is the only source of audio. Nine transparent buttons sit over the canvas as the click targets.

| Action | What happens |
|---|---|
| Click a black square | Server marks it unlocked and re-derives the score. Nothing plays, nothing seeks, the square stays black. |
| Drag or click the timeline | `video.currentTime` updates immediately; the video stays paused and muted; nothing is drawn. |
| **Play 5 seconds** | Server authorises a window `[t, min(t+5, duration)]` and charges any new intervals. The client unmutes and plays. On every animation frame it copies the current frame into **only the unlocked squares** (`drawImage` with per-square source rects). Locked squares are filled black and never receive video pixels. |
| Window ends | Stop is based on `video.currentTime` (media time), not a timer. Video pauses, audio mutes, and the last frame stays on the canvas. |
| Pause / Resume | Pause stops video and audio and keeps the frame. Resume continues the *same* window for free. |
| Seek while paused | Ends the open window. A new Play starts a new window. |
| Unlock while paused | The square stays black until the next Play/Resume. The set of drawable squares is fixed at the moment Play is pressed. |

`src/client/playback/PlaybackController.ts` enforces this, independent of React:

- **Media-time limit.** The window stops at `endSeconds` by position, and also by a running total of media time actually advanced. Buffering, slow devices and background tabs can't stretch it.
- `playbackRate` is forced back to 1.
- A seek the app didn't initiate during a window (media keys, devtools) ends the window.
- A hardware or media-session "play" with no authorised window is paused immediately.
- `visibilitychange` / `pagehide` pause playback.
- **Mobile autoplay.** On tap, the controller primes the element with a muted, undrawn `play()` inside the gesture, so the audible `play()` after the network round-trip is allowed. If a browser still refuses, the window stays open and the button becomes **Resume**, with no extra charge.
- Playback errors and the video ending early close the window cleanly.

---

## Difficulty

Before their first move, each player picks a level over the black screen. The clip is the same at every level; only the grid and the starting points change:

| Level | Grid | Squares | Starting points |
|---|---|---|---|
| Easy | 3×3 | 9 | 100 |
| Medium | 4×4 | 16 | 150 |
| Hard | 5×5 | 25 | 250 |

Costs are the same at every level: −10 per extra square and −5 per new five-second clip. The level can be changed (via **Change** next to the badge) until the first square, play or guess. After that the server rejects any switch, so nobody can unlock at easy prices and then claim hard points. Unlocks, plays and guesses before a level is chosen are rejected with a clear message, and square numbers are checked against the chosen grid on the server. All levels share one leaderboard, each entry showing its level; harder levels start higher, so they can rank higher. Rounds saved before levels existed are treated as Easy (3×3, 100), which is how they were played.

The rules live in one table, `DifficultySettings` in `src/shared/constants.ts`.

## Scoring

The score is **derived**, never stored as a running total:

```
score = max(0, start(level) − 10 × (uniqueSections − 1)⁺ − 5 × (uniqueIntervals − 1)⁺)
start(easy) = 100, start(medium) = 150, start(hard) = 250
```

Re-clicking a square, replaying footage, duplicate requests and retries can't deduct twice, because they don't change the sets. Timeline seeking, pausing, resuming and wrong guesses never change the score. The rules live in `src/shared/scoring.ts`, so the client can preview costs ("New footage costs 5 points"), and in `src/server/domain/PlayerProgress.ts`, which applies them. The server's answer is always authoritative.

**Intervals.** The clip is divided into fixed five-second intervals (0–5, 5–10, …). A Play from the selected timestamp is charged for every interval the window overlaps that hasn't been watched before. Playing from 12.0 s covers 12–17 s, which overlaps intervals 2 and 3. The filmstrip timeline lights watched intervals, and the button shows the cost before you press it. Interval charges are applied when the window is authorised (the moment the player presses Play), so the server never depends on the client reporting what it watched.

**Restart policy.** One scored round per Reddit user per game, at the level they chose. Progress (squares, intervals, timestamp, guesses, completion) persists in Redis across refreshes and devices. There is no player restart. Moderators can reset their own **preview** rounds, which are stored separately and never reach the leaderboard.

**Clues.** Optional moderator hints. One is revealed after every three wrong guesses, at no cost. The server returns only the clues already earned.

---

## Moderator tools

Everything under `/api/admin/*` passes a router-level middleware that calls `reddit.getCurrentUser()` → `user.getModPermissionsForSubreddit(subreddit)` on the server for **every** request. Hidden buttons, client flags and headers are never trusted. Non-moderators get `403`; logged-out users get `401`.

- Create, edit, save drafts, publish, unpublish, delete (deleting requires retyping the title)
- Upload a clip with client- and server-side validation: type, size, duration, dimensions, file signature
- Full preview with the grid drawn over the video (switch between 3×3, 4×4 and 5×5) to check aspect ratio and what each square contains
- **Test a guess** against the saved answer and alternatives without affecting anyone
- **Test as player**: a preview round on the real game screen (drafts included), with **Start over**
- Publish = go live + post to the subreddit (one post per game, never duplicated)

Only `published` games are served to players. Unpublished games return the same `404` as missing ones.

### Daily challenge (older posts only)

New games get their own post when published, and the app no longer creates daily-challenge posts. Daily-challenge posts made by earlier versions keep working: the first request each UTC day picks a published game (`dayNumber % publishedCount`, ordered by first publication) and stores it with `SET NX` under `daily:<date>`. Everyone in the subreddit gets the same game and no request parameter can change it. If the day's game is unpublished, a new one is chosen.

### Solve clock

Each player's clock starts when they pick a level (just opening the post doesn't start it; switching level before the first move doesn't reset it) and stops at their correct guess. Both moments are timestamped by the server, so the time can't be edited on the device. It's wall-clock time: it keeps running if the player leaves and comes back later. The game shows it live next to the score (counting up locally between server readings) and freezes it at the solve.

### Leaderboard

Per-game sorted set keyed by Reddit user id. It's written once, when the server records a correct guess. Ordering: **highest score first; among equal scores, the fastest solve time ranks higher.** Both are packed into one sorted-set value: `score × 10¹² + (10¹² − 1 − solveMs)`. Only Reddit usernames are shown, with each player's level and time. Entries saved before the clock existed are moved into the new ordering on first read, with their times recovered from the saved rounds.

Players open it from the **Leaderboard** button; it isn't on screen otherwise. The dialog loads fresh each time and shows the top 10 with each player's level, how many people have solved the game, and the player's own score, rank (once solved), level, and squares and clips used.

## Layout

Reddit shows the game in boxes of very different sizes: the inline post, the desktop modal, the mobile app and full screen. `useFitLayout` (`src/client/hooks/useFitLayout.ts`) measures the game's **own** box with a `ResizeObserver` rather than guessing from device breakpoints:

- **Wide** (at least 700 px wide and landscape; this is what desktop Reddit's modal gets): the clip is on the left at full height. The right column holds the logo and icon menu, title, difficulty and description, score, and a full-width **Guess the title** field with an enter button.
- **Stacked** (anything narrower or portrait): one column, header → clip → timeline and Play → score and guess.
The **Mobile / Desktop / Fullscreen** dropdown in the post header is Reddit's developer-only UI Simulator. Only the app's developer sees it, it always opens in Mobile, and apps can't change that. Real visitors on desktop Reddit always get the desktop modal and the wide layout.

- **Compact** (shorter than 620 px or narrower than 480 px): smaller type and controls; the description and helper text are hidden.

Every block keeps its natural height. The clip is sized in pixels from the space actually left over, so wrapped text can't push anything on top of anything else. If even a 140 px-tall clip won't fit, the page scrolls instead of overlapping.

An automated check covers 18 window sizes from 1920×1080 down to 320×568, including odd ones like 800×450, 700×380 and 600×800, as both player and moderator. It found no overlapping elements, no clipped button text, and nothing off-screen. The inline feed view also adapts to post height, dropping its decorative grid on short posts so Start is always visible.

---

## Video upload and delivery (read this)

Two platform facts shaped this part:

1. **Devvit web views can only load resources from the app's own origin** (CSP). Reddit-hosted media is the only external media allowed.
2. **Runtime video upload isn't a documented capability.** `media.upload()` documents only `image` and `gif` today. The SDK type still lists `'video'`, but public reports show it failing, so the app doesn't rely on it.

So the app supports two sources, both same-origin.

**Uploaded clips (default), stored in Redis.** The moderator's browser reads the file's duration and size, then uploads it in 2 MB chunks (≈2.7 MB base64 per request, under Devvit's 4 MB request and 5 MB Redis limits). On completion the server reassembles the bytes, checks the MP4/WebM signature, and for MP4 parses `moov/mvhd/tkhd` to verify the real duration and dimensions. Players fetch chunks through `/api/games/:id/video/:n`; there is no direct video-id access for players. The client rebuilds a `Blob` and plays it from a `blob:` URL.
- Limits: MP4 (H.264/AAC recommended) or WebM, 5 s – 10 min, ≤ 50 MB, 160×90 – 3840×2160. Short, 480p–720p clips are ideal.
- **Unpublished apps have 100 MB of Redis per install**, so only about 2 max-size (50 MB) clips fit. Publish the app to get 5 GB, or keep clips small. Every player downloads the whole clip before it plays, so smaller clips also start faster on phones.

**Bundled clips, shipped with the app.** Put files in `public/videos/` with an opaque name (for example `videos/x7k2p9q4.mp4`; the path is visible to players) and choose **File shipped with the app** in the editor. These are static assets and don't use Redis, but adding one needs a new app upload.

### Known limitations

- **Not yet run inside Reddit.** I couldn't run `devvit playtest` without your Reddit login. The server, routes, playback and UI were exercised in real Chrome against the real server code via the local harness, and `devvit.json` was validated against Devvit's bundled config schema. Inside Reddit, first confirm that **`blob:` video URLs play in the Devvit web view** (desktop and the mobile apps). If Reddit's CSP blocks `blob:` media, use bundled clips. Uploading files from the mobile apps' web view is also unverified; use desktop Reddit for the dashboard.
- **Masking is visual, not cryptographic.** The full video file reaches the player's device, so a determined player with developer tools could extract it. Answers, scoring, permissions and progress are all server-side and unaffected. Real per-square protection would need server-side cropping into separate streams. Devvit's server can't run ffmpeg, and the brief rules out nine players.
- Score charges happen when Play is authorised, not after the frames render. If a device fails to play a just-authorised window, the interval is already counted. Replaying it is free.

---

## Security model

| Concern | How it's handled |
|---|---|
| Answer secrecy | Answers, alternatives and unearned clues exist only in the server-side game record. Players receive `toPublicGame()`, an allow-list projection. `postData` carries only `{mode, gameId}`. The answer is added to a response only after the server records a correct guess. Tests assert the answer string never appears in public responses. |
| Guess validation | Server only. Normalises case, whitespace, accents, punctuation, `&`/`and`, and a leading "The/A/An". Moderators can add alternative titles. |
| Score manipulation | The client sends intents only (`{section}`, `{startSeconds}`, `{guess}`). Extra fields such as `score` or `correct` are ignored, which is tested. |
| Races and duplicates | Every progress change is an optimistic `WATCH/MULTI/EXEC` read-modify-write with retries. The score is derived from sets, so concurrent duplicates can't double-charge, which is tested with interleaved requests. |
| Input | Central validators in `src/server/validation.ts`: ids, section range, timestamps, text lengths, upload metadata, base64 chunks, bundled path pattern. |
| Errors | `AppError` messages are written for users. Anything else becomes a generic 500 and is logged server-side. |
| Personal data | Stores the Reddit user id and username (leaderboard), progress, and the last 50 guesses. Nothing else. |

---

## Project layout

```
devvit.json                     Devvit config: entrypoints, permissions, menu, trigger
src/
  shared/                       Types, rules and pure scoring shared by client and server
    constants.ts  scoring.ts  types.ts
  server/
    index.ts                    Devvit server entry (Hono + @devvit/web/server)
    app.ts  http.ts             App factory (injectable infrastructure) + error handling
    container.ts                Composition root (per request)
    routes/                     player.ts · admin.ts (moderator middleware) · internal.ts (menu/trigger)
    domain/                     Game (public projection) · PlayerProgress (round state machine)
    services/                   GameService · GameSessionService · PlaybackService · GuessValidationService
                                ModeratorAuthorizationService · LeaderboardService · DailyChallengeService · VideoService
    repositories/               Game · PlayerProgress · DailyChallenge · Video · keys.ts (every Redis key)
    storage/                    KeyValueStore interface · DevvitRedisStore · MemoryStore (tests/harness)
    platform/                   Platform interface · DevvitPlatform (context, reddit API)
    media/containerInspector.ts MP4/WebM signature + MP4 duration/dimension parsing
    validation.ts  errors.ts  ids.ts
  client/
    game.html/tsx               Expanded game view (player, preview, admin)
    splash.html/tsx             Lightweight inline feed view
    playback/                   PlaybackController (rules) · FrameRenderer (per-square drawing)
    hooks/                      useGameRound (server state) · useRevealPlayer (video/canvas/controller) · useFitLayout (sizing)
    components/                 GameScreen · DifficultyPicker · VideoRevealGrid · VideoSection · Timeline · PlaybackControls
                                ScoreDisplay · GuessForm · GameResult · GameInstructions · LeaderboardPanel · Dialog
    admin/                      AdminDashboard · GameEditor · VideoUploader · VideoPreview · media.ts
    video/videoLoader.ts        Chunk fetch → Blob URL (or bundled path)
tests/                          Vitest suites (see below)
tools/local-preview.ts          Offline harness (dev only)
public/videos/                  Optional bundled clips
```

Services depend on the `KeyValueStore` and `Platform` interfaces rather than Devvit globals, so the full server runs against `MemoryStore` in tests. `MemoryStore` reproduces optimistic-concurrency conflicts.

## Tests

`npm test` runs 130 tests:

- **scoring.test.ts**: the three levels (grid, starting points), every scoring rule at each level, choose-before-playing, level lock after the first move, squares checked against the chosen grid, legacy rounds, windows, clamping at 0, persistence round-trip, clues
- **guess.test.ts**: normalisation and alternative titles
- **session.test.ts**: solve clock (starts at the level pick, not reset by switching level, frozen at the solve), equal scores ranked by speed, higher score beating faster time, migration of pre-clock entries, difficulty flow (required first, switchable until the first move, then locked), harder levels ranking higher, persistence, free seeking, interval charging, concurrent duplicates, independent players, win flow, leaderboard ties, preview isolation, logged-out users
- **http.integration.test.ts**: through the real HTTP app. `/api/me` moderator status comes only from the server check; leaderboard stats; moderator 403/401 on every admin route; client mod flags ignored; answer never in public responses; correct guess reveals it; client scores ignored; input validation; unpublished hidden; full chunked upload → create → preview → publish (which posts) → play → win → leaderboard; bad uploads rejected; delete confirmation; daily challenge consistency and rotation
- **playback.test.ts**: the controller with a fake media element. Seeking never plays, unmutes or draws; Play reveals and stops at 5 s of media time; pause/resume; no seeking mid-play; seek-while-paused closes the window; external seeks; rate changes; buffering; early end; blocked autoplay; errors; media keys; backgrounding; exact 3×3, 4×4 and 5×5 geometry (full coverage, no gaps)
- **dashboard.test.ts**: subreddit menu items (moderators only), one hidden dashboard post reused or recreated, "New Game" opening the form
- **publish.test.ts**: Publish posts exactly once (including double-clicks), reuse after unpublish, new post if deleted, retry after a failed post, players can't publish
- **container.test.ts**: MP4/WebM detection and malformed input
- **layout.test.ts**: layout mode selection and clip sizing (width-bound, height-bound, portrait clips, minimum-size fallback)

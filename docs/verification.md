# MVP verification

## Play pacing verification — 9 September 2026

- Full Vitest suite: 130/130 checks passed across 14 files. New pacing coverage verifies server rejection before release, the 600ms ordinary-card boundary, the 1.2-second completed-trick boundary, automatic socket publication, four-card centre rendering, and overlapping bot/pacing timers.
- Targeted desktop Chromium flow passed with four isolated browser sessions. It observes no actionable player immediately after the first card, then observes all four cards and the resolving status before the previous-trick result appears.
- Production Vite client and bundled Node server builds both passed.

Verified on 7 September 2026 (local development session).

## Automated checks
- `pnpm test`: 37/37 passed across rules (12), rooms (13), live sockets (4), and frontend rendering (8).
- `pnpm build`: TypeScript checking, Vite client build, and bundled Node server all passed on Windows and in the Linux production image.
- `pnpm exec playwright test --project=desktop-chromium --workers=1`: 4/4 passed. Includes a complete four-session match and rematch, seat swaps, private dealing, reload recovery, and two delayed-acknowledgement regressions.
- Android-sized Chromium and installed desktop Edge: four-session smoke passed in each.
- Linux Firefox, desktop WebKit, and iPhone-sized WebKit: four-session smoke passed, 3/3. These checks include 360px layout where configured, minimum 44px card controls, a complete trick, and reload recovery.
- In-app browser inspection: lobby and 13-card table at 360px, no horizontal overflow. Text ranks and suit symbols; no images or generated artwork.
- `docker build -t hokm:local .`: passed. Ran the resulting image as the unprivileged node user and verified health, HTML, bundled JavaScript, same-origin WebSocket, room create/join/leave, and token privacy through its published loopback port. Verification container stopped afterward.

## Regression and review evidence
Rules, room transitions, sockets, frontend controls and acknowledgement regressions were observed failing before their corresponding implementations, then passing.
Backend review caught blocked swaps between occupied lobby seats; fixed with readiness reset and a regression test.
Final review caught uncertain Create/Join and Leave results after delayed acknowledgements. Entry now allows bounded late credential recovery; uncertain Leave reconciles through resume. Packet-boundary browser tests delay exactly one acknowledgement by 5.5 seconds and verify the outcome. Scoped re-review confirmed both findings resolved with no further concrete defects introduced by those fixes.

## Reproduce browser compatibility checks
```sh
docker build -f Dockerfile.browser-tests -t hokm-browser-tests .
docker run --rm --ipc=host hokm-browser-tests
```
This uses the official Playwright Linux image with the installed Playwright version. It runs the Firefox and WebKit smoke matrix. The Chromium full match and acknowledgement tests can be run with the command above.

The local Windows Firefox runner failed to launch because of a side-by-side mozglue assembly error; the Windows WebKit runner stalled during multi-context automation. Equivalent browser-engine checks passed in Linux. These are recorded as runner limitations, not passed Windows checks.

## Scope and remaining checks
Phone tests use browser/device emulation; physical iPhone and Android checks have not been performed.
Automated deployment and an HTTPS Caddy reverse proxy are configured for `hokm.amintronics.uk`; the first GitHub Actions deployment and live multiplayer release check are still pending. Rooms exist in one process's memory and end on restart. That original MVP required four humans. Milestone 2 adds bots as documented below; replacement players, accounts and matchmaking remain outside the implemented scope.

## Milestone 2 verification (7 September 2026)

- Installed Vitest runner: 57/57 tests passed across seven files. New coverage includes all human/bot seat counts, noncontiguous human seats, host/readiness enforcement, bot private views and action validation, delayed moves, changed revisions, reconnect pauses, cleanup, and a complete mixed match/rematch.
- TypeScript: node node_modules/typescript/bin/tsc --noEmit passed.
- Production artifacts: direct Vite client build and esbuild Node server bundle passed.
- Independent read-only code review found no actionable defects. Its two suggested seat/scheduler boundary tests were added and passed.

The local pnpm wrapper attempted an automatic dependency reinstall and stopped because no interactive terminal was available. Verification used the existing installed tools directly; package manifests and lockfile were not changed.

- Bot browser tests: desktop Chromium full mixed match, lobby cleanup and a second start passed; 360px reload/private-hand/trick smoke passed on desktop Chromium and Android-sized Chromium (3 passed, 1 intentional mobile full-match skip). The narrow-screen screenshot was visually inspected.
- Existing desktop Chromium acknowledgement regressions (2) and four-human seating/deal/reload/trick smoke passed. The smoke passed again after correcting the trump-button test query.
- The four-human full-match browser regression is NOT verified in this session. An initial overlapping run lost its shared development server. An isolated run exposed a count-then-isEnabled race when the trump button disappeared; the helper now queries an enabled button atomically. The next run reached hand 9 but timed out and reported a truncated trace archive. A run with tracing disabled also timed out, with its final snapshot showing a lost connection. The underlying cause of these remaining browser-run failures is unresolved; they are not counted as passes. The four-human full-match unit test passes.
- Bot smoke tests were rerun after applying the atomic trump query to the new helper: desktop Chromium passed, including reload, private-hand retention, 360px layout and a completed trick. The Android-sized rerun timed out during page fixture setup before the test body ran. Its earlier smoke run passed, but the final rerun is not counted as a pass.
- Firefox, WebKit and physical-device checks were not rerun for milestone 2.

Direct commands used for the final checks:

~~~sh
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vite/bin/vite.js build
node node_modules/esbuild/bin/esbuild server/index.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server/index.js
node node_modules/@playwright/test/cli.js test e2e/bots.spec.ts --project=desktop-chromium --project=android-chromium --workers=1
~~~

## Tactical bot verification (7 September 2026)

- 74/74 unit/socket tests passed across ten files. Coverage includes tactical scenarios, void inference, public-history integrity/reset, privacy under changed hidden deals, paired-benchmark symmetry, and the existing room/scheduler/frontend/socket regressions.
- TypeScript checking, Vite production client build and esbuild server bundle were run for this upgrade. Build completion is recorded with browser results below.
- Static independent review found no actionable defects in tactics, history, privacy or benchmark pairing.
- Development benchmark: 323 wins / 400 hands (80.75%).
- Held-out validation: 1,646 wins / 2,000 hands (82.3%) over 1,000 paired deals; seed 1592620628. Approved acceptance threshold: 65%.
- Approximate paired 95% win-rate interval: 80.82%-83.78%. This treats each paired deal as one independent sample.
- Mean hand-point advantage: +0.938 per hand. Tactical decision count: 38,394; measured p95 decision time 0.2379ms, maximum 5.8411ms on this local run. These timings measure the policy function, not concurrent-room server latency or the intentional 600ms pacing.
- Competitive strength against human players remains a manual playtest criterion. The benchmark establishes improvement against the frozen old policy only.

Reproduce the strength check with:
~~~sh
node node_modules/tsx/dist/cli.mjs benchmarks/bots.ts --validation
~~~

- Production builds passed: TypeScript, Vite client and esbuild Node server.
- Isolated Chromium browser tests: 2/2 passed. The 360px reload/private-hand/trick smoke completed in 1.5s; a complete mixed match/rematch/second-start flow completed in 32.3s. Tests used the built client, the real server and 40ms bot pacing.
- The earlier four-human full-match and platform-runner limitations remain historical unresolved checks; this upgrade did not count them as fresh passes. Physical devices were not tested.

Reproduce the isolated browser checks after building:
~~~sh
node node_modules/@playwright/test/cli.js test bots.spec.ts --config=e2e --workers=1 --trace=off --output=test-results-tactical-bots
~~~

## Graphical interface verification (7 September 2026)

- 83/83 unit/socket tests passed across eleven files. New checks cover all four viewer-relative seat mappings, graphical public-play placement, team labels, paused/pending/disconnected controls and the absence of a turn highlight after a hand ends. The new rendering checks failed against the prior UI before implementation.
- TypeScript checking, Vite production client build and esbuild server build passed. No dependencies, server rules, transport or bot logic changed.
- Desktop Chromium suite: 6/6 passed, including delayed Create/Leave acknowledgements, bot reload/trick and full match/rematch, four-human seat swaps/deal/reload/trick and a complete four-human match/rematch. The full human match completed in 3.6 minutes; this is a fresh pass for the previously outstanding check, not a claim that historical runner failures were diagnosed. Vite logged connection resets during teardown after the test passed.
- Final expanded smoke matrix: 6/6 passed across desktop Chromium, Android-sized Chromium and desktop Edge. Checks include actual player positions from all four views, Tab navigation and Enter/Space card play, visible keyboard focus, private-hand reload, and card targets at least 44px at 360/480/600/1280px. Reduced-motion transitions were also checked. A separate isolated run of the expanded bot smoke passed.
- Visual inspection: desktop and 360px home, lobby and game screens reviewed; a long name wraps inside its lobby seat. A 360px game measured no horizontal overflow and card targets approximately 58 by 84px. Desktop/mobile test screenshots are saved beneath test-results-graphical-layout/ and test-results-graphical-compat/.
- Independent read-only GUI review found no actionable defects.
- Linux compatibility runner: image build passed and 3/3 four-human smoke tests passed in Firefox, desktop WebKit and iPhone-sized WebKit, including the new seat geometry and keyboard assertions. Physical iPhone/Android devices and public hosting were not tested.

Commands used (installed tools invoked directly to avoid the previously documented pnpm wrapper issue):

~~~sh
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vite/bin/vite.js build
node node_modules/esbuild/bin/esbuild server/index.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server/index.js
node node_modules/@playwright/test/cli.js test --project=desktop-chromium --workers=1 --trace=off --output=test-results-graphical
node node_modules/@playwright/test/cli.js test --project=desktop-chromium --project=android-chromium --project=desktop-edge --workers=1 --grep='narrow screen|swap partners' --trace=off --output=test-results-graphical-compat
docker build -f Dockerfile.browser-tests -t hokm-browser-tests .
docker run --rm --ipc=host hokm-browser-tests
~~~


## Milestone 3 bot takeover verification (7 September 2026)

- Final unit/socket suite: 97/97 passed across 12 files. Coverage includes immediate Leave and deadline takeover, exact state/private-hand preservation, replacement Hakem actions, legal moves for the inherited current turn, revoked credentials, stale revisions, staggered deadlines, timely reconnect before the sweep, host transfer, reserved-human room retention and empty-room cleanup.
- Scheduler tests finish matches after both host Leave and host expiry, return to the lobby with only unready humans, and verify revision changes cancel obsolete moves and final expiry clears timers.
- TypeScript checking, Vite client build and esbuild server bundle passed. The client was rebuilt after the badge wrapping fix; final TypeScript checking passed after test additions.
- New desktop Chromium takeover flow: host leaves, the remaining human completes a full match, rematches and starts again (passed, 26.1s).
- New desktop Chromium real-time expiry flow: closed the host page, observed the actual 120-second reconnect pause and automatic takeover, rejected the former credentials on a new page, then completed a trick. Passed in approximately two minutes, using the normal server expiry sweep with no clock override. Includes 360px overflow and private-hand continuity checks where fully dealt.
- Final Chromium regression selection: 5/5 passed (22.8s), covering delayed Create/Leave acknowledgements, bot reload/trick and responsive controls, four-human swap/deal/reload/trick, and replacement badge containment for a 24-character unbroken name.
- Independent read-only review found a long replacement-name overflow. A new browser test reproduced the badge extending left to -55px; max-width and wrapping fixed it. The same test passed afterward, and its 360px screenshot was visually inspected. No additional lifecycle/privacy/host/timer findings were reported.
- Initial lifecycle tests observed six failures against the old match-ending behavior; the new rendering check also failed before implementation. Existing departure assertions were updated to the accepted continuation policy.
- No fresh Firefox, WebKit, physical-device or public-hosting checks for this milestone. The full four-human browser match was not rerun; its prior graphical-interface pass is recorded above. New takeover full-match browser and both takeover full-match scheduler paths passed.

Commands (installed tools invoked directly):

~~~sh
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vite/bin/vite.js build
node node_modules/esbuild/bin/esbuild server/index.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server/index.js
node node_modules/@playwright/test/cli.js test e2e/takeover.spec.ts --project=desktop-chromium --workers=1 --trace=off --output=test-results-takeover
node node_modules/@playwright/test/cli.js test --project=desktop-chromium --workers=1 --grep='replacement label|narrow screen|swap partners|ack recovery' --trace=off --output=test-results-takeover-regression
~~~

The first takeover command initially ran the two lifecycle tests; the later regression selection ran the subsequently added long-name test. Together all three new takeover browser tests passed.

## Public/private table discovery verification (8 September 2026)

- `pnpm test`: passed, with 112/112 tests in 13 files. The suite includes the RoomManager projection/lifecycle checks, Socket.IO subscription and privacy checks, discovery-state rendering and invite parsing coverage.
- `pnpm typecheck`: passed (`tsc --noEmit`).
- `pnpm build`: passed. Vite transformed 67 modules and produced a 0.45 kB HTML entry, 15.10 kB CSS bundle (4.10 kB gzip), 260.76 kB JavaScript bundle (81.56 kB gzip), and a 30.3 kB bundled server.
- `pnpm test:e2e`: started all 84 tests in the six configured projects: desktop Chromium, desktop Firefox, desktop WebKit, Android Chromium, iPhone WebKit and desktop Edge. Controller interruption ended the run before its final reporter summary, so this record does not count the complete command as a pass. Desktop Firefox could not start the installed Playwright browser: `Error: browserType.launch: spawn UNKNOWN` while launching `C:\\Users\\Amin\\AppData\\Local\\ms-playwright\\firefox-1543\\firefox\\firefox.exe`. The all-project run also observed long shared-server timeouts in existing full-match flows, including the desktop Chromium four-human match, plus WebKit shared-flow timeouts; these are recorded as runner failures rather than public/private passes.
- The completed desktop Chromium public/private cases passed: independent public and private browser sessions, the assertion that private rooms are absent from discovery while a private invite remains usable, private creation and code join, a concurrent final-seat race with exactly one winner, and reconnecting-seat display/removal after restoration. The invite test verifies lower-case `/?room=CODE` input is normalized, the query is removed after joining, and no session credential appears in the URL.
- Android Chromium passed the discovery privacy/invite case and the 360px table-browser case. The latter checks no horizontal overflow and usable touch targets for entry controls and the public-table Join button. The 360px case is intentionally project-scoped to Android Chromium; the final-seat race and reconnect display are intentionally desktop-Chromium scoped.
- Desktop WebKit and iPhone WebKit were completed with the direct Playwright CLI fallback: `node node_modules/@playwright/test/cli.js test e2e/rooms-discovery.spec.ts --project=desktop-webkit --workers=1 --trace=off --output=test-results-task6-webkit` (1 passed, 4 intentionally skipped) and `node node_modules/@playwright/test/cli.js test e2e/rooms-discovery.spec.ts --project=iphone-webkit --workers=1 --trace=off --output=test-results-task6-iphone` (1 passed, 4 intentionally skipped). In each project the cross-engine public/private discovery-and-invite case passed; the other four tests are guarded for their designated Chromium projects.

The targeted direct commands use the same installed `@playwright/test` CLI as the `test:e2e` script. A fresh `pnpm exec playwright --version` check now resolves Playwright 1.63.0, so the earlier wrapper-resolution problem was not present in this verification session. `pnpm test:e2e` started the matrix, but the interruption and limitations above prevent claiming an all-project pass. Physical devices, the first live production release, persistent rooms and multi-instance operation remain unverified.

### Final public/private review fixes (8 September 2026)

- Discovery acknowledgements now apply snapshots synchronously in packet order. Controller regressions cover both initial subscription and refresh when a later live event is decoded before promise continuations, and verify that an event decoded before an ACK cannot supersede that ACK. The first two tests initially failed with occupancy 1 instead of 2.
- Discovery stays suspended throughout room entry, including reconnect while an unsubscribe ACK is held. Successful entry emits no new subscription; failed and cancelled entries resume discovery, and cancellation before unsubscribe completes prevents the create request. All three reconnect outcome regressions failed before the fix. The focused controller run then passed 8/8 tests.
- The home introduction describes public browsing, creation, codes and invite links. The existing frontend home assertion was extended and observed failing before the copy changed. Controller/frontend verification passed 26/26 tests with `node node_modules/vitest/vitest.mjs run tests/use-game.test.ts tests/frontend.test.ts`.
- A direct Socket.IO regression counts snapshots across readiness changes and a legal card play. It passed against the existing fingerprint guard; temporarily disabling that guard made the test fail with 3 snapshots instead of 1. The exact original server bytes were restored; no server production change is included.
- The invitation browser flow now continues through Leave and checks a blank code field, absent invitation notice and disabled Join button. It also checks that a deleted-room invitation retains its editable code, notice and URL after failure. The new Leave assertion initially failed with the consumed code still present, then passed after App clears its form state when membership is acquired and entry is settled.
- Final unit suite: `node node_modules/vitest/vitest.mjs run` passed 119/119 tests in 13 files (8.39 seconds), including all 12 real-socket tests.
- `pnpm typecheck` passed. `pnpm build` passed: 67 Vite modules, 0.45 kB HTML, 15.10 kB CSS (4.10 kB gzip), 260.98 kB JavaScript (81.60 kB gzip), and 30.3 kB server bundle.
- `node node_modules/@playwright/test/cli.js test e2e/rooms-discovery.spec.ts --project=desktop-chromium --project=android-chromium --workers=1 --trace=off --output=test-results-final-discovery` passed 6 cases with 4 intentional project-scoped skips (38.3 seconds): four desktop cases and two Android cases, including the 360px layout. The runner printed color-environment warnings and Vite WebSocket ECONNRESET/ECONNABORTED messages during context teardown; all selected assertions passed.
- The final wave did not repeat full-match browser flows or the full browser matrix. The earlier Firefox launch failure, interrupted matrix and other limitations above still apply. `git diff --check` passed.

## English/Persian consistency (5 October 2026)

- `node node_modules/vitest/vitest.mjs run --reporter=dot`: 162 tests passed in 16 files. Regression coverage includes bilingual entry/recovery text, distinct trick/hand terminology, nested restore errors, copy feedback, safe unknown-message rendering and language-tagged accessible card names.
- `pnpm build`: passed, including TypeScript checking and both client/server production bundles.
- Desktop Chromium and Android Chromium verification covered 22 selected cases: home/lobby/game layout, mixed Persian/English names, invalid Persian room codes, bilingual notice rows, 320/360/600/1280px widths, keyboard/card targets, bot play, four-player play, discovery, invitations, session recovery and long takeover names. Six project-specific cases were intentionally skipped.
- The broad browser run completed with 20 passes and two failures. A stale reconnect assertion still read the removed `aria-label` attribute; it now reads the language-tagged accessible text. The other failure was a timeout before room creation with a disconnected connection. Both affected desktop discovery cases passed in the focused rerun (2/2). These results are across runs, not a claim that the broad command exited successfully.
- The complete host-departure, bot takeover, match completion and rematch flow passed separately. Its first attempt exceeded the 300-second deadline while still playing. The isolated takeover test server now uses 40ms card and 80ms trick pauses, alongside its existing 40ms bot delay; production pacing is unchanged. The rerun passed in approximately 1.6 minutes.
- Browser commands: `node node_modules/@playwright/test/cli.js test --project=desktop-chromium --project=android-chromium --grep-invert 'entire match|finishes a bot match|expires|finishes and rematches' --workers=1 --output=test-results-verified`; focused discovery rerun with `e2e/rooms-discovery.spec.ts --project=desktop-chromium --grep 'visitors discover|discovery reports'`; full takeover rerun with `e2e/takeover.spec.ts --project=desktop-chromium --grep 'finishes and rematches'`.
- Browser logs included color-environment warnings and WebSocket teardown resets. Firefox, WebKit, physical devices, screen-reader speech output and the real two-minute expiry flow were not reverified in this pass. Language metadata and accessible names were checked in markup/browser tests. Independent code review found no remaining actionable issues; `git diff --check` passed.

### Follow-up: remove repeated values (5 October 2026)

- Empty lobby seats now show their number only in the avatar, with the bilingual Choose seat action; redundant seat/title rows were removed. Room codes, hand numbers, discovery counts and awarded points pair one shared value with bilingual labels. The join form uses its editable code field as the invitation preview.
- `node node_modules/vitest/vitest.mjs run tests/frontend.test.ts tests/bilingual.test.ts --reporter=dot`: 37 tests passed. `pnpm build` passed TypeScript checking and both production bundles. `git diff --check` passed.
- `node node_modules/@playwright/test/cli.js test e2e/bilingual.spec.ts e2e/rooms-discovery.spec.ts --project=desktop-chromium --project=android-chromium --workers=1 --output=test-results-deduplicated-ui`: nine passed, six intentional project skips, one failed. The batch-count test saw 42 tables instead of its expected 41 because the shared local server contained another room. It now searches a unique fixture prefix so unrelated rooms do not affect the count; the focused desktop `--grep 'search batches'` rerun passed. All ten applicable cases therefore passed across the two runs.
- Checked the generated lobby/game screenshots; the responsive flow covers 320, 360, 600 and 1280px widths, with no horizontal overflow. The local Vite/server processes remain running for manual review. No new Firefox, WebKit or physical-device checks were performed for this follow-up.

## Partnership tactics and paired deals

The current policy uses its own legal cards, observed plays, public Hakem and trick counts. When playing second to a low lead, it can save a vulnerable honor for later while partner has the last play. At six tricks for either team, it contests the trick immediately. It favors fresh suits for cashing winners, can develop a long trump suit, and uses a low trump to cut unless the next opponent has shown a void in the led suit. An unseen card is a possibility, never evidence of a particular player's holding.

The 82.3% win rate quoted in the original tactical bot verification and README was measured for the previous policy against the lowest-legal-card baseline. To compare the updated bots directly against that previous tactical policy, use the following commands. The previous policy shipped at `e4cdc48`. The benchmark freezes both the decision code and its knowledge builder in `benchmarks/previous.ts`, outside the production server.

```sh
pnpm exec tsx benchmarks/bots.ts --previous
pnpm exec tsx benchmarks/bots.ts --previous --validation
pnpm benchmark:bots
```

The first command runs 200 development pairs. The second compares the same policies on 1,000 different paired deals (seed `0x5eed3903`). The third keeps the existing 65% validation threshold against the much simpler lowest-legal-card policy. For each pair, the same shuffled deck and Hakem are used twice, with the two partnerships swapping policies. A policy sees only its seat's private view on each turn. The paired 95% interval uses each deal's average win rate across the two hands. Mean point advantage includes 7–0 bonuses. Results measure hands against these specific bots. Human play and full-match winning rates can differ.

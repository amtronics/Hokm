# Darbar · Persian Card Club

Choose one of three free Persian card games on a phone or desktop. Select **فارسی** to switch to Persian or **EN** to switch to English in the lobby or at any table. The book beside each Play button opens that game's rules.

| Table | Players | What to do |
| --- | --- | --- |
| **Hokm** · حکم | 1–4 humans, bots fill empty seats | Partner up, choose trump as Hakem and win seven tricks. First team to seven match points wins. |
| **Pasur** · پاسور | One player and one bot | Capture cards worth eleven together, take special cards and score sweeps over six packets. |
| **Shelem** · شلم | One player and three bots | Bid for the contract, manage the kitty and win point cards with your partner in one 165-point deal. |

**Hokm** keeps the online four-seat game. Choose **Play** on its portrait or bookmark `/?game=hokm` to go straight to room entry. Guests use nicknames. The club lobby shows up to three open public rooms, with a full searchable list in Hokm. **Join with code** and **Create room** focus the corresponding field. A valid room invitation or previously active seat takes you to Hokm directly.

**Pasur** and **Shelem** start immediately on this device. The bot hands and game state stay in the browser. A replay shuffles a fresh deck. Leaving or reloading ends the local deal. See [house rules](docs/rules.md) for the variants and scoring.

**My games** lists the latest 20 completed games with your side's score first. Start with 1,000 virtual chips and earn 100 per win. Draws, losses and unfinished games cost nothing. Chips have no cash value and cannot be purchased, transferred or redeemed. The balance, results and language preference are local to the browser. If storage is blocked, you can still play and see results until you refresh.

## Run locally
Use Node.js 24 LTS and pnpm 10.32.1.
```sh
npm install -g pnpm@10.32.1
pnpm install --frozen-lockfile
pnpm dev
```
Open http://localhost:5173. The frontend proxies the multiplayer connection to port 3001.
For phones on the same Wi-Fi, open the Network URL printed by Vite (the PC's LAN address with :5173). The PC must remain running and the network must permit connections. Internet play requires deployment; localhost links do not reach other households.

## Public and private Hokm tables
Choose **Public** (the default) to create a player-created table that visitors can browse. A public table is listed only while it is a waiting lobby with an empty seat and at least one connected human. The browser shows tables in batches of 20 and can filter them by host name or room code. **Private** rooms are unlisted, but anyone with the six-character code or a `/?room=ABC234` invite can join. Public tables also accept direct code and invite joins. Older clients that omit visibility create private rooms so their existing behavior remains safe.

The table list is advisory, not a reservation: another visitor can take the final seat after it is shown and before Join completes. Disconnected lobby seats still count as occupied during the existing 120-second reconnect grace period. Running games and completed matches do not admit new humans. After the host chooses Play again, an eligible public room returns to the lobby and can reappear in discovery.

Rooms, invitations and discovery are held only in server memory. Restarting the server removes them, so invitees must create or join a new room. Deployment still requires the existing single continuously running Node process; multiple instances do not share room or discovery state.

Create a room with a nickname and share its six-character code. Nicknames are trimmed and must be unique within that room regardless of letter case; a disconnected lobby seat keeps its nickname reserved until the reconnect grace period expires. Each person joins from a separate browser profile or device; tabs in one browser profile represent the same player. Select an empty seat or swap with another player in the lobby. Seats 1 and 3 are Blue; seats 2 and 4 are Orange. Everyone presses Ready; the host starts. Seat changes reset all readiness. With four humans, use Start game. With 1-3 humans, the host can choose Start with bots to fill empty seats. Every present human must be connected and ready; disconnected reserved seats are not replaced.

Hakem chooses trump using their first five cards. Legal cards are enabled on your turn; tap/click one to play, or Tab to it and press Enter/Space. The host advances completed hands and returns a completed match to the lobby with Play again. See [the full rules](docs/rules.md).

## Language and accessibility
The lobby, Hokm, Pasur and Shelem share one language setting. Switching languages updates the current screen, rules, scores, feedback and accessible names without restarting a deal. The browser saves your choice under `darbar.lang` and uses it when you open a room link directly. The default is English. If browser storage is unavailable, your choice lasts until you reload.

Persian uses right-to-left text, Persian digits and Persian initials on face cards and aces. Card suits and seat positions stay the same. Player nicknames retain their original spelling, and room codes remain left-to-right. Known server messages are translated for Persian readers. An unfamiliar server error gets a generic Persian message, and switching to English reveals the original details.

## Hokm interface

Open **How to play** on the home screen for a quick guide to partnerships, trump and scoring. Close it with Escape or the close button to resume entering your details. Pressing Enter in the name field creates a room with the selected visibility when the code is empty. With a code present, Enter joins that room once the code is valid. A valid invite or a public table selected before entering a name prompts you for a nickname. Use the **Public tables** link beside the guide to see how many tables are waiting and jump directly to the list. A check mark shows the selected room visibility. When the code has the required format, **Join room** becomes the primary action. The server checks whether the room exists when you join. The public list uses four indicators alongside the occupied-seat count.

The lobby shows how many seated players are connected and ready. A check mark identifies each ready seat. The host can start when all seated humans are ready and connected, filling any remaining seats with bots.

Persian terminology distinguishes a **trick** (دور, the four cards played in one turn around the table) from a **hand** (دست, one deal), and **points** (امتیاز, match scoring).

You sit at the bottom of the table, your partner sits opposite, and play moves anticlockwise through the opponent on your right. Played cards occupy the matching positions in the centre. Player badges identify the Hakem, bots and disconnected players. Every player box repeats that team's current trick count. Team labels identify your side of the scoreboard.

Your hand is automatically grouped by Clubs, Diamonds, Spades, then Hearts, with each suit ordered from Ace down to 2, regardless of trump. Green borders mark playable cards. A gold ring marks the active player, and a crown identifies the Hakem. On your turn, the hand shows which suit to follow or indicates that any card is legal. On phones the score and trump stay side by side, and the compact cards stack rank and suit. At 360 CSS pixels wide a full hand fits in two rows with separate touch targets of at least 44 × 44 CSS pixels. When a playable card has focus, use Left or Right to move between legal cards, Home or End to reach the first or last, and Enter or Space to play.

During a trick, the table marks the winning card so far and explains whether it leads by trump or by the led suit. Expand **View the four cards** to inspect the previous trick. Once there are earlier completed tricks in this hand, expand **Earlier tricks** to review their cards and winners, newest first. History resets on the next deal. Keyboard focus is visible and reduced-motion preferences disable decorative transitions. The lobby uses the same seating arrangement, including after swaps.

The server enforces a 600ms pause after each ordinary card before the next player can act. After the fourth card, all four cards remain in the centre for a 1.2-second trick reveal before the winner can lead or hand and match controls appear.

## Hokm connection behavior
The server assigns each browser profile a random, signed `HttpOnly`, `SameSite=Strict` cookie and permits it to hold only one active or reconnectable player session. Reloading within two minutes restores the seat and private hand associated with the browser cookie. If the tab has saved credentials but the server no longer has a seat for this browser, the tab clears those credentials, displays a session expiry message in your selected language and resumes listing public tables. Opening another tab automatically restores that browser profile's existing seat and disables the old connection instead of creating another player. Cookies are required to play. Separate profiles, private contexts and devices receive separate identities.

When someone disconnects during a match, play pauses for 120 seconds after the server detects the disconnect. Returning before their deadline restores the same private seat and hand. At the deadline their credentials expire, and the server replaces them with a bot on its next one-second cleanup sweep. An explicit Leave replaces them immediately. The bot inherits the same seat, team and remaining cards; trump, turn, trick history and scores stay intact. The table identifies whom the bot replaced.

With multiple disconnects, each player keeps their own deadline and play stays paused until every reservation resolves. Once replaced, a player cannot reclaim the seat or join that match as a new human. In the lobby, disconnected seats are still reserved for 120 seconds and become empty on expiry; bots are not inserted. If the host leaves or expires, hosting passes to a connected human. When only disconnected humans remain after host departure, the first returning human becomes host. Reserved humans keep the room alive until they return, leave or expire; after the last human is gone the room and bot timers are removed.

Rooms live only in server memory. Restarting/deploying the server ends every room; players receive an explanation and can create or join a new room. A running match cannot accept new humans. Bots fill empty seats at the start and inherit departed human seats during a match.

## Verify
```sh
pnpm test
pnpm typecheck
pnpm build
pnpm exec playwright install chromium firefox webkit
pnpm test:e2e
```
Tests cover rules, state privacy, session authorization, duplicate/stale commands, deadlines, a complete match, and real Socket.IO connections. Browser tests cover four separate sessions, seating, dealing, reload recovery, a trick, 360px layout/tap targets and a full match/rematch. Desktop Edge is included automatically on Windows when installed. Phone browser projects emulate Android/Chrome and iPhone/WebKit; physical device testing remains a separate release check.

For the Linux Firefox/WebKit runner and recorded results, see [verification](docs/verification.md). This also records local Windows runner limitations.

## Production
```sh
pnpm build
pnpm start
```
The Node server serves the built client and Socket.IO together at http://localhost:3001. PORT can override 3001. Set PUBLIC_ORIGIN to the exact externally visible HTTPS origin, e.g. https://hokm.example.com, when using a reverse proxy; this also marks the browser-identity cookie `Secure`.

Deploy a **single continuously running Node process** behind HTTPS with WebSocket upgrade and long-polling support. Preserve the original Host header, or set PUBLIC_ORIGIN. Run one instance: there is no shared room storage or multi-instance routing. Do not use a static-only host or a service that suspends active servers. /health returns a small readiness response.

Alternatively:
```sh
docker build -t hokm .
docker run --rm -p 3001:3001 hokm
```
The image runs as the unprivileged node user. HTTPS termination belongs to the hosting platform/reverse proxy. The container build and local HTTP/WebSocket smoke check passed; the automated VPS deployment is documented below.

### Automated VPS deployment

Pushes to `main` deploy the verified image to `https://hokm.amintronics.uk`. The workflow in `.github/workflows/deploy.yml` runs the unit and integration tests, deployment failure-path checks, typecheck and production build, publishes an immutable multi-architecture (`linux/amd64` and `linux/arm64`) image to GitHub Container Registry, and then connects to the ARM64 VPS over SSH. After a successful deployment it promotes that immutable image to the `main` tag. Production workflows are serialized, stale releases are rejected, and the server restores the previously running image and deployment bundle when either the container or public health check fails. Manual runs deploy only when dispatched from `main`.

The image namespace is derived from the current GitHub repository and lowercased (currently `ghcr.io/amtronics/hokm`). The same resolved immutable image is passed between publishing, deployment and tag promotion, so a repository transfer or rename does not leave an old registry owner hardcoded in the workflow.

The GitHub `production` environment requires these settings:

- Secret `VPS_SSH_PRIVATE_KEY`: the dedicated Ed25519 deployment private key.
- Secret `VPS_KNOWN_HOSTS`: the verified SSH host-key line for `79.72.94.102`.
- Variable `VPS_HOST`: `79.72.94.102`.
- Variable `VPS_USER`: `ubuntu`.

Restrict the environment's deployment branches to `main`; this repository is configured that way. Add required reviewers if production changes need a second person's approval.

The VPS stores `compose.yaml` and `deploy.sh` in `/opt/hokm`. Each release uploads a `.next` bundle, validates it, and preserves the prior bundle until both internal and public health checks pass. The Hokm container binds port 3001 only on loopback. The standalone Caddy project in `/opt/caddy` publishes ports 80 and 443, manages TLS, and routes `hokm.amintronics.uk` to `hokm:3001` over the external Docker network `proxy`. Provision that network and proxy before deploying the game. Do not run more than one Hokm container: active rooms are process-local. Every deployment or rollback restarts the process and therefore ends active rooms.

To deploy a previously published image manually on the VPS:

```sh
HOKM_IMAGE=ghcr.io/amtronics/hokm:<full-commit-sha> /opt/hokm/deploy.sh
```

The same command performs a rollback when given the last known-good commit SHA. Confirm the result with `curl --fail https://hokm.amintronics.uk/health`.

## Structure
- src/Language.tsx owns the language preference and number formatting. src/Label.tsx and src/messages.ts supply localized labels and feedback.
- src/Casino.tsx and src/club.ts handle table selection, guides, chip rewards and browser history. Illustrations are bundled in src/art/.
- shared/pasur.ts and shared/shelem.ts implement the local rules and bot choices. Each table shuffles via src/shuffle.ts and schedules its next bot turn in React.
- shared/rules.ts: pure game state transitions, separate from transport and UI.
- shared/types.ts and protocol.ts: private-view types and validated commands.
- server/rooms.ts: authoritative room/game lifecycle and view projection.
- server/bots.ts and bot-runner.ts: private-view bot decisions and delayed, revalidated actions.
- server/sessions.ts: secure guest tokens, random room codes and cryptographic shuffling.
- server/index.ts: HTTP/Socket.IO, origin checks, action limits and cleanup.
- src/: graphical React screens, viewer-relative table layout and connection state.
- tests/: rules, room, socket and frontend rendering tests.
- e2e/: browser interactions.

## Tactical bots
Bots are identified in the player list and use the same validated action path as humans. They evaluate trump length and high-card strength, track public plays and demonstrated suit voids, protect their partner, take tricks with economical winners, conserve trump and lead established winners. Decisions receive only their own hand and public information; bots never share private hands.

The updated bots won 1,061 of 2,000 hands against the previous tactical bots (53.05%, paired 95% confidence interval 51.8–54.3%). Against bots that play the lowest legal card, they won 1,663 of 2,000 hands (83.15%). The historical 82.3% result was for the previous tactical bots against that simple baseline.

Each comparison used 1,000 held-out deals, with the teams swapping policies on each deal. These results measure performance against those bots. Strength against human players still needs playtesting. Run `pnpm exec tsx benchmarks/bots.ts --previous --validation` for the tactical comparison and `pnpm benchmark:bots` for the simple baseline. See [verification](docs/verification.md#partnership-tactics-and-paired-deals) for details.

Bot thinking takes 600ms by default and overlaps the server-enforced play pause instead of extending it. Server integrations can configure these timings through createHokmServer({ botDelayMs, cardPauseMs, trickPauseMs }); they are not client-controlled settings. Bots pause whenever a human is reconnecting. The human host still chooses Next hand and Play again.

Returning to the lobby removes all bots, including takeover bots, and resets human readiness. The remaining human host still advances hands and chooses Play again. Departures after the match has finished preserve the result until the remaining host returns to the lobby. Mid-match human admission and reclaiming bot seats remain separate future work.

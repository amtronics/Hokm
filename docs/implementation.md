# Hokm MVP implementation

Original milestone 1 scope: four humans in private rooms on mobile and PC browsers, with text cards and suit symbols. Subsequent work added bots, public tables and an English/Persian interface.

## Architecture

The home screen, public-table list, lobby and game use the shared Label component and copy in src/messages.ts. English appears above Persian by default; short entry-form field labels, the visibility legend and Public/Private choices place both languages on the same line. This includes controls, instructions, results, empty states, known connection/server messages and accessible labels. LabeledValue pairs a bilingual label with one shared value for room codes, hand numbers, discovery counts and awarded points. The editable room-code field also serves as the invitation preview, without repeating its code in a separate notice. Persian uses a system font, language metadata and RTL isolation; mixed-direction names and room codes are isolated. A trick is دور and a dealt hand is دست. Room codes are validated before submission with a bilingual format hint. Labels wrap and the scoreboard stacks at narrow widths. No web font download is required.

React/TypeScript/Vite client, Node/Express/Socket.IO authoritative server, pure shared rules. Rooms use server memory; restart ends rooms. The initial folder contained only AGENTS.md, with no existing dependencies, code, tests or Git repository. Work remains directly in this project; no branch or remote publication was created.

The shared types and validated protocol define the client/server contract. RoomManager owns membership, ready state, command revisions and reconnect deadlines. Rules receive server-shuffled decks; the frontend receives only its own hand and public information. Seats 0 through 3 go anticlockwise; partners differ by two.

## Completed work
1. Project scripts, configuration, pure rules and rule tests.
2. Secure guest sessions, private rooms, occupied-seat swaps, validated commands, reconnect deadlines and live socket tests.
3. Plain responsive room, seat, ready, trump, card play, next-hand and rematch controls.
4. Four-session browser tests, delayed-response regressions, documentation, production packaging and container verification.

## Original milestone 1 accepted behavior
Complete matches and rematches; private hands; server-enforced legal moves; duplicate/stale command rejection; 120-second disconnect pause followed by match termination without extra points; keyboard/touch controls at 360px; tested build and multiplayer flow.

See [rules](rules.md) for scoring and Hakem rotation, [verification](verification.md) for evidence and remaining release checks, and [README](../README.md) for running and deploying.

## Milestone 2: server-native bots
Approved scope: host-controlled Start with bots fills empty seats for 1-3 humans, with all humans connected and ready. Four-human Start game remains available. Bots disappear on return to the lobby; reconnect grace and match-ending departure behavior are preserved.

RoomManager distinguishes human members (with guest sessions) from bot members (without sessions). Human socket authentication precedes a shared command validator; server-only bot commands use that same validator and are restricted to trump and play. Private projections omit other hands and the undealt deck. The bot strategy receives a BotView containing its own GameView and seat, with no room/session access.

BotRunner owns one delayed action per eligible room. It checks the latest revision and actor before deciding, publishes after each move, and cancels pending work when a room pauses, ends, or is deleted. Server shutdown closes the runner. Default delay: 600ms, configurable through the server factory. Human hosts continue to advance hands and return completed matches to the lobby.

The original milestone-2 strategy chose the longest suit and lowest legal card. It is preserved in benchmarks/baseline.ts for comparison.

## Tactical bot upgrade (approach A)
The approved upgrade uses deterministic tactical rules and public card tracking. It adds no simulation workers, external service, difficulty UI or new dependency. Scheduling, command authorization, scoring and room/departure behavior remain the same.

The pure rules append each accepted card to GameState.playedCards, including the current trick. newGame/nextHand reset that log. It is public information and therefore appears in private GameView projections as well. Recording in the rule transition avoids separate RoomManager memory and keeps simulations and live games consistent.

server/bot-knowledge.ts derives unseen cards, established winners and demonstrated suit voids from the bot's hand and public plays. server/bots.ts scores trump length/honors, evaluates leads, preserves a partner's winning trick, chooses economical captures and considers opponents still to act. Unknown holdings remain uncertain; threat weights are heuristics rather than access to actual hands. The policy is pure and deterministic.

benchmarks/bots.ts runs independent hands with the same deck and Hakem repeated after swapping which team uses the tactical policy. Development uses 200 pairs and seed 539363591; held-out validation uses 1,000 pairs and seed 1592620628. Validation was not used to tune weights. Tests require the identical baseline on both sides to balance at exactly 50%. Browser bot tests own a server on an ephemeral port and use the built frontend, avoiding shared-server lifecycle conflicts; only their pacing is accelerated to 40ms.

## Graphical interface (approach A)

Approved after the tactical bot upgrade: graphical table first, followed by matching lobby and entry screens. Both stages reuse React and CSS without a canvas renderer, image assets or new dependencies. Vacancy/replacement policies remain a separate subsequent milestone.

src/table-layout.ts maps absolute server seats to a viewer-relative compass: self bottom, next seat right, partner top, previous seat left. The lobby reuses the same felt-table and player-card presentation as active play, including avatars, team rings and the bilingual partner label; empty and occupied non-self positions remain native buttons for moving or swapping. Empty seats show their number once in the avatar and the bilingual Choose seat action. Occupied seats show the name and readiness; redundant Empty seat and Seat number rows are omitted. Full seat descriptions remain available to assistive technology. Card.tsx renders cream card faces with mirrored corners and suit symbols; native buttons and accessible names remain the interaction surface.

The scoreboard shows team-labelled match points and trump. Each player box shows its team's current trick count in English and Persian, intentionally repeating the value for both teammates instead of exposing player card counts. The table also shows turn status and a private wrapping hand. Previous-trick cards use a disclosure with the winner always visible. Pending actions and disconnected/paused games suppress the turn highlight and card controls. All visual state derives from RoomView; no server, rule, protocol, bot or useGame changes are needed. Phone cards remain individually exposed, and decorative transitions respect reduced motion.

Regression coverage includes all four seat perspectives, graphical public-play placement, action blocking, keyboard play, responsive sizing and existing room/recovery/match flows. See verification.md for actual results and remaining checks.

## Milestone 3: bot takeover after departure

This supersedes the match-ending departure policy recorded for earlier milestones. Explicit Leave replaces a human immediately during a match. Disconnect retains the existing 120-second paused reservation; expiry replaces that human on the next one-second sweep. Every outstanding reservation must resolve before play continues. Timely resume is checked against that player's own deadline, even if another player's deadline is waiting for the sweep.

RoomManager replaces membership with a fresh bot id and revokes the departed session, retaining the exact GameState. Seat-based hands, teams, trump, turn, public history and scoring need no rule changes. Replacement bots receive only their private projection and use the existing validated bot command path. PlayerView optionally includes replacedPlayerName so the table can explain takeover without exposing private cards or credentials. The Leave confirmation and reconnect notice describe the new behavior.

Host departure selects a connected human. If only disconnected reservations remain, hostId is temporarily empty and the first eligible resume becomes host. Disconnection alone does not transfer hosting. Rooms survive while any human membership remains, including reservations; removing the final human deletes the room. Existing publication after Leave and expiry calls BotRunner.update, cancelling obsolete timers and scheduling from the current revision. No transport events, timing controls, dependencies or bot policy changes were added.

Lobby departures still free seats and reset readiness without adding bots. At handEnd/matchEnd, takeover preserves scores/results and the remaining host can advance or rematch. Rematch removes every bot and its replacement label. New humans cannot join, and old credentials cannot reclaim a seat during the match.

See docs/superpowers/plans/2026-09-07-bot-takeover.md for scope and checks, and verification.md for recorded results.

## Public/private table discovery

This milestone adds immutable `public` or `private` visibility at room creation. `RoomManager.publicTables()` computes the discovery projection from room state rather than exposing a `RoomView`. Each summary contains only the room code, nullable host name, occupied-seat count and reconnecting-seat count. It includes a public waiting lobby only when it has an empty seat and a connected human; private, full, running and completed rooms are absent. The existing authoritative `join` operation still checks room existence, game status, capacity and membership synchronously before allocating a seat, so discovery never reserves capacity and competing final-seat joins yield one success and one full-room response.

`server/index.ts` places home-screen watchers in the Socket.IO `public-table-watchers` group. `watchTables` acknowledges the current full snapshot and `unwatchTables` removes the subscription. After relevant room changes, the server compares a JSON fingerprint before emitting `tables`, suppressing unchanged snapshots such as those caused by card play. Session restoration, regular state publication and bot scheduling remain on their existing paths.

`useGame` holds discovery independently from private room state and game revisions: table list, loading state, request error, subscription generation and watcher status are not stored in `RoomView`. It restores stored credentials before subscribing, ignores late discovery replies, stops watching before entry and refreshes when returning home or reconnecting. Invite parsing accepts only a normalized six-character code from `/?room=ABC234`; it prefills rather than auto-joins, removes the query after successful entry, never contains a session token, and yields to an existing restored session.

On the home screen, connection and room-entry status appears at the bottom of the Take your seat card. A new error scrolls that status block into view and focuses it, including errors caused by joining from the public-table list farther down the page.

Deferred from the accepted specification: permanent website tables, automatic starts, quick-join matchmaking, accounts, rankings, chat, spectators, passwords, approval queues, moderation tools, custom table names, changing visibility after creation, humans taking over bots, persistent storage and multiple server instances. Public deployment is implemented separately through the single-instance VPS workflow described in the README.

## Next milestone
Mid-match human admission or reclaim policies remain separate decisions.

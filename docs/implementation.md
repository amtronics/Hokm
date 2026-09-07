# Hokm MVP implementation

Milestone 1 scope: four humans in private rooms on mobile and PC browsers. Plain text cards and suit symbols, no image generation. English interface. Bots fill seats in milestone 2.

## Architecture
React/TypeScript/Vite client, Node/Express/Socket.IO authoritative server, pure shared rules. Rooms use server memory; restart ends rooms. The initial folder contained only AGENTS.md, with no existing dependencies, code, tests or Git repository. Work remains directly in this project; no branch or remote publication was created.

The shared types and validated protocol define the client/server contract. RoomManager owns membership, ready state, command revisions and reconnect deadlines. Rules receive server-shuffled decks; the frontend receives only its own hand and public information. Seats 0 through 3 go anticlockwise; partners differ by two.

## Completed work
1. Project scripts, configuration, pure rules and rule tests.
2. Secure guest sessions, private rooms, occupied-seat swaps, validated commands, reconnect deadlines and live socket tests.
3. Plain responsive room, seat, ready, trump, card play, next-hand and rematch controls.
4. Four-session browser tests, delayed-response regressions, documentation, production packaging and container verification.

## Accepted behavior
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

## Next milestone
Explicit vacancy/replacement policies: whether and when bots inherit departed human seats, and whether new humans may take over during matches. No automatic replacement is included in milestone 2. Public hosting and persistent room recovery also need separate decisions.

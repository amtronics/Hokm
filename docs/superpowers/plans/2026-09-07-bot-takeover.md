# Bot takeover implementation plan

**Goal:** Keep an existing match playable after a human leaves or their reconnect reservation expires.
**Architecture:** RoomManager replaces membership in place while preserving GameState. BotRunner continues through its existing revision-checked scheduling and private views. No dependencies or new client commands.
**Accepted scope:** The milestone policy accepted in conversation: immediate takeover on Leave; 120-second paused reconnect grace; takeover at expiry; same seat/team/hand/history/scores; revoked departed credentials; human host transfer; room deletion after the last human leaves/expires; no mid-match admission or reclaim; normal lobby/rematch cleanup.

- [x] Add lifecycle tests for leave, expiry, exact deadlines, staggered disconnects, host transfer, privacy, lobby behavior and cleanup. Observe failures before implementation.
- [x] Replace departed human membership with a new bot identity during games, retaining GameState. Permit timely reconnect despite another player's expiry. Prefer connected human hosting when resolving departure/reconnect.
- [x] Show who a takeover bot replaced and explain reconnect/Leave behavior. Preserve paused controls and the existing protocol authorization.
- [x] Verify real bot scheduling after takeover, completion/rematch, timer cleanup and stale revision rejection. Exercise departure through real sockets and browser UI.
- [x] Update README, implementation and verification records. Run unit/socket tests, typecheck, production builds and browser regressions; review the final diff.

Boundary decisions: a disconnected human is still a reserved member until expiry; do not delete such rooms early. A completed match retains its result when someone leaves, with the remaining human host able to return to the lobby. Hosting remains with a disconnected host during their ordinary grace; if the host has departed and only disconnected humans remain, the first eligible returning human takes hosting. Expiry cleanup runs on the existing one-second sweep, and all play stays blocked until outstanding reservations resolve.

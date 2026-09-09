# Find and join a table: public/private rooms MVP

Date: 2026-09-07
Status: Recommended approach accepted; detailed specification ready for review.

## Goal and scope
Visitors can browse player-created public tables, take an available seat, or create a private room for friends. Keep guest nicknames, four seats, existing teams, host-controlled starts and server-authoritative gameplay. No new dependencies are required.

Use the existing React entry screen, RoomManager, Socket.IO transport and guest sessions. The current baseline includes committed bot takeover (38b1a6f): departure or reconnect expiry replaces a human during matches. This milestone preserves that policy and does not allow new humans to join running matches.

## User experience
The home screen shows available public tables without requiring a nickname to browse. A shared nickname field is required for Create or Join. Each row shows room code, host nickname, occupied seats out of four, and Join. Use room codes as table identifiers; custom table names are outside scope.

Creation offers Public and Private with Public selected initially. Explain that public tables appear in the list and private tables require a code or invite link. Visibility is fixed at creation. Requests from older clients that omit visibility default to Private to preserve existing behaviour.

A successful join assigns the first empty seat and opens the existing room lobby. Preserve seat selection/swaps, readiness, host transfer, Start game and Start with bots. A new member starts unready. Both room types show their visibility and offer Copy code and Copy invite link.

Use a root URL with a query parameter, /?room=ABC234, for invitations so the existing static hosting setup needs no new route. The link prefills the code and presents a nickname/join form; opening it never automatically joins or leaves a room. Normalize codes to uppercase and validate them. Existing session restoration takes priority; an invite cannot displace a restored seat. Clear a consumed invitation from the URL after successful entry so Leave returns to a neutral home screen. A failed invite stays editable. Never put session tokens in links.

Private means unlisted and accessible to anyone with the code/link. No password or host approval. Public rooms also accept code/link joins.

## Discovery and availability
A room is discoverable only when it is public, has no game (including no completed-match result awaiting rematch), has fewer than four occupied seats, and has at least one connected human. This avoids advertising tables whose players are all reconnecting. This connected-human requirement filters discovery only; existing code-based join rules remain valid.

Disconnected lobby reservations count as occupied until removed by the existing cleanup sweep. Show occupied seats, with a reconnecting count when nonzero. Sort by occupied seats descending, then room code for stable ties, helping visitors fill existing tables.

Public summaries contain only code, host display name (nullable when there is no host), occupied seat count and reconnecting seat count. Use a neutral Waiting for host label when needed. Never derive discovery by broadcasting a private RoomView. No hands, tokens, session identifiers, game state or private room summaries appear in discovery.

Show loading, empty, connection-lost and request-failed states distinctly. The empty state reports that no public tables are waiting; room creation remains in the main entry form. Disable entry actions while disconnected or pending. Keep failed joins on the home screen with a clear explanation and refresh availability. Clipboard failures leave the visible room code usable.

## Server and client design
Add a visibility type and minimal public summary type in shared/types.ts. Extend create validation separately from join validation in shared/protocol.ts; reject unsupported visibility values. Expose validated discovery subscribe/unsubscribe requests and a public table-list event through the existing socket connection.

RoomManager owns visibility and computes the discovery projection. Joining remains a synchronous authoritative check of room existence, game status, capacity and current membership, followed immediately by seat allocation. A listing is advisory: it never reserves a seat. Two competing joins for the last seat must yield one success and one full-room response. An expired reservation is unavailable until cleanup actually removes it.

The server maintains a Socket.IO subscriber group for visitors viewing the home screen. Subscribe sends a current full snapshot. Publish a new snapshot when its contents change after creation, join, leave, disconnect, resume, expiry, start or rematch. Avoid emitting unchanged discovery snapshots for card plays. The existing 500-room cap bounds snapshot size; retain existing request validation and action limits.

The client keeps discovery state separate from private room state and game revisions. Reuse the shared socket rather than opening another connection. Subscribe when connected on the home screen after session restoration resolves; unsubscribe on entry or unmount. Disconnect automatically drops server subscriptions. Resubscribe for a fresh snapshot after reconnect and on returning home. Handle initial snapshot/event ordering and late acknowledgements so older responses cannot overwrite newer availability or change a recovered membership.

Expected files: shared/types.ts, shared/protocol.ts, server/rooms.ts, server/index.ts, src/useGame.ts, src/App.tsx, src/Lobby.tsx and src/styles.css. A focused public-table-list component is appropriate if it keeps App readable. Reuse existing styles and responsive controls.

## Lifecycle
Starting with humans or bots removes a public room from discovery. Bot takeover does not make running matches joinable. Match completion alone does not reopen admission. Host Play again returns the room to its lobby, removes bots and resets readiness as today; the room reappears if discovery conditions hold. Visibility survives rematch.

A departing player returns to the browser. A room is removed after its last human leaves or expires, as today. Rooms and visibility remain in memory; restart ends them, invalidates old invitations and clears discovery. Public hosting remains a separate release prerequisite, not an implementation deliverable for this milestone.

## Acceptance criteria and verification
1. Independent guest visitors see the same available public table, join it, ready and play through the existing start flow.
2. Private rooms never appear in any discovery response/event; both code and link joins work.
3. Competing joins for one remaining seat yield exactly one success without duplicate seats or sessions.
4. Full rooms and all game phases reject new members; reserved seats cannot be allocated early.
5. Creation, occupancy, reconnecting counts, start, rematch and deletion update discovery. All-disconnected rooms disappear and eligible resumed rooms return.
6. Reconnect and lost/late acknowledgements preserve membership recovery and refresh discovery without stale UI or leaked subscriptions.
7. Invites validate and prefill correctly, never silently switch rooms, and contain no credentials. Missing, deleted, full and started rooms have actionable errors.
8. Public summaries contain only the approved fields. Existing private hand projection, session authorization, bots and takeover behaviour remain covered.
9. Browse/create/join works by keyboard and at 360px width without horizontal overflow. Empty/loading/error states are distinguishable.
10. README and implementation documentation describe visibility, invites, discovery and limitations; verification records actual test outcomes.

Verification during implementation: RoomManager unit tests for visibility, projection and lifecycle; real socket tests for subscription/privacy/concurrent joins; frontend tests for controls and states; browser tests with independent sessions for public and private entry, invites, refresh/reconnect and mobile layout. Run pnpm test, pnpm typecheck, pnpm build and relevant Playwright suites, then record results. No application tests are claimed by this planning document.

## Delivery sequence
1. Room visibility, validation, discovery projection and room-level tests.
2. Socket discovery subscription/publication and real socket lifecycle/race tests.
3. Public browser, creation selector, invitations and UI/browser tests.
4. Regression verification, documentation and final review.

## Deferred
Permanent website tables, automatic starts, quick-join matchmaking, accounts, rankings, chat, spectators, passwords, approval queues, moderation tools, custom table names, visibility changes after creation, human takeover of bots, persistent storage, multiple server instances and public deployment.

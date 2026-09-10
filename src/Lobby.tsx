import type { Action } from '../shared/protocol';
import type { RoomView, Seat } from '../shared/types';
import { tablePosition } from './table-layout';
import { Label } from './Label';
import { TEAM_CLASSES, TEAM_NAMES, teamForSeat } from './teams';

export interface LobbyProps {
  state: RoomView;
  pending: boolean;
  onCommand: (action: Action) => void;
  onLeave: () => void;
  onCopyCode: () => void;
  onCopyInviteLink: () => void;
}

export function Lobby({ state, pending, onCommand, onLeave, onCopyCode, onCopyInviteLink }: LobbyProps) {
  const self = state.players.find((player) => player.id === state.selfId);
  const isHost = state.hostId === state.selfId;
  const humansReady = state.players.length > 0
    && state.players.every((player) => player.connected && player.ready)
    && state.pausedUntil === null;
  const canStart = state.players.length === 4 && humansReady;

  return (
    <main className="shell shell--lobby">
      <header className="room-header">
        <div>
          <p className="eyebrow">{state.visibility === 'public' ? 'Public table' : 'Private room'}</p>
          <h1>Room {state.code}</h1>
        </div>
        <div className="room-share-actions">
          <button type="button" className="secondary" onClick={onCopyCode}>Copy code</button>
          <button type="button" className="secondary" onClick={onCopyInviteLink}>Copy invite link</button>
        </div>
      </header>

      {state.endedReason && <p className="notice notice--error" role="alert">{state.endedReason}</p>}

      <section aria-labelledby="seats-title">
        <div className="lobby-intro">
        <h2 id="seats-title">Choose a seat</h2>
        <p className="hint">Teammates sit opposite: seats 1 and 3 play against seats 2 and 4. Select an occupied seat to swap with that player. Everyone must ready again after seats change.</p>
        </div>
        <div className="seat-grid">
          <div className="lobby-center" aria-hidden="true"><strong><Label text="HOKM" /></strong><span>Four seats. Two teams.</span></div>
          {([0, 1, 2, 3] as Seat[]).map((seat) => {
            const player = state.players.find((candidate) => candidate.seat === seat);
            const isSelf = player?.id === state.selfId;
            const team = teamForSeat(seat);
            return (
              <button
                type="button"
                className={`seat seat--${tablePosition(seat, state.selfSeat)} ${TEAM_CLASSES[team]}${isSelf ? ' seat--self' : ''}`}
                key={seat}
                disabled={pending || isSelf}
                onClick={() => onCommand({ type: 'seat', seat })}
                aria-label={isSelf ? `Seat ${seat + 1}, ${player.name}, your seat` : player ? `Swap seats with ${player.name}` : `Move to empty seat ${seat + 1}`}
              >
                <strong>Seat {seat + 1}</strong>
                <span className="seat-team"><span className="team-dot" aria-hidden="true" />{TEAM_NAMES[team]}{!isSelf && team === teamForSeat(state.selfSeat) ? ' · Partner' : ''} · Seat {seat + 1}</span>
                <span>{player ? `${player.name}${isSelf ? ' (you)' : ''}` : 'Empty'}</span>
                {player && <span className="seat-ready">{player.connected ? (player.ready ? '✓ Ready' : 'Not ready') : 'Disconnected'}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <div className="actions">
        <button
          type="button"
          onClick={() => onCommand({ type: 'ready', ready: !self?.ready })}
          disabled={pending || !self || !self.connected}
        >
          {self?.ready ? 'Not ready' : 'Ready'}
        </button>
        {isHost && (
          <button type="button" onClick={() => onCommand({ type: 'start' })} disabled={pending || !canStart}>
            Start game
          </button>
        )}
        {isHost && state.players.length < 4 && (
          <button type="button" onClick={() => onCommand({ type: 'start', withBots: true })} disabled={pending || !humansReady}>Start with bots</button>
        )}
        <button type="button" className="secondary" onClick={onLeave} disabled={pending}>Leave room</button>
      </div>
      {isHost && !canStart && <p className="hint">All humans must be connected and ready. Start with bots fills empty seats; Start game needs four humans.</p>}
    </main>
  );
}

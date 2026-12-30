import { Icon } from './Icon';
import type { Action } from '../shared/protocol';
import type { RoomView, Seat } from '../shared/types';
import { tablePosition } from './table-layout';
import { type ReactNode, useId } from 'react';
import { Label, Message, AccessibleLabel, LabeledValue, isolate } from './Label';
import { TEAM_CLASSES, TEAM_NAMES, teamForSeat } from './teams';
import { messages } from './messages';
import { LanguageToggle } from './Language';
import { useHokmLanguage } from './hokm-language';

export interface LobbyProps {
  state: RoomView;
  status?: ReactNode;
  pending: boolean;
  onCommand: (action: Action) => void;
  onLeave: () => void;
  onCopyCode: () => void;
  onCopyInviteLink: () => void;
}

export function Lobby({ state, status, pending, onCommand, onLeave, onCopyCode, onCopyInviteLink }: LobbyProps) {
  const labelId = useId();
  const { number, playerName } = useHokmLanguage();
  const self = state.players.find((player) => player.id === state.selfId);
  const isHost = state.hostId === state.selfId;
  const readyCount = state.players.filter((player) => player.connected && player.ready).length;
  const humansReady = readyCount > 0 && readyCount === state.players.length && state.pausedUntil === null;
  const canStart = state.players.length === 4 && humansReady;

  return (
    <main className="shell shell--lobby">
      <header className="room-header">
        <div>
          <p className="eyebrow"><Label text={state.visibility === 'public' ? 'Public table' : 'Private room'} /></p>
          <h1><LabeledValue text="Room" value={state.code} /></h1>
        </div>
        <div className="room-share-actions">
          <LanguageToggle className="secondary" />
          <button type="button" className="secondary" onClick={onCopyCode}><Icon name="copy" /><Label text="Copy code" /></button>
          <button type="button" className="secondary" onClick={onCopyInviteLink}><Icon name="link" /><Label text="Copy invite link" /></button>
        </div>
      </header>
      {status}

      {state.endedReason && <p className="notice notice--error" role="alert"><Message text={state.endedReason} /></p>}

      <section aria-labelledby="seats-title">
        <div className="lobby-intro">
        <h2 id="seats-title"><Label text="Choose a seat" /></h2>
        <p className="hint lobby-instruction">
          <Label text="Select an occupied seat to swap with that player." />
        </p>
        </div>
        <div className="felt-table lobby-table" aria-labelledby={`${labelId}-seats`}>
          <AccessibleLabel id={`${labelId}-seats`} en="Players and seat selection" fa="بازیکنان و انتخاب صندلی" />
          <div className="current-trick lobby-center">
            <strong aria-hidden="true"><Label text="HOKM" /></strong>
            <span className="ready-count" role="status">
              <LabeledValue text="Ready" value={`${number(readyCount)} / ${number(state.players.length)}`} />
            </span>
          </div>
          {([0, 1, 2, 3] as Seat[]).map((seat) => {
            const player = state.players.find((candidate) => candidate.seat === seat);
            const name = player ? playerName(player) : '';
            const seatNumber = number(seat + 1);
            const isSelf = player?.id === state.selfId;
            const team = teamForSeat(seat);
            const isPartner = !isSelf && team === teamForSeat(state.selfSeat);
            return (
              <button
                type="button"
                className={`player player--${tablePosition(seat, state.selfSeat)} ${TEAM_CLASSES[team]} lobby-seat${isSelf ? ' lobby-seat--self' : ''}${player ? '' : ' lobby-seat--empty'}`}
                key={seat}
                data-ready={Boolean(player?.connected && player.ready)}
                disabled={pending || isSelf}
                onClick={() => onCommand({ type: 'seat', seat })}
                aria-labelledby={`${labelId}-seat-${seat}`}
              >
                <AccessibleLabel
                  id={`${labelId}-seat-${seat}`}
                  en={isSelf ? `Seat ${seatNumber}, ${isolate(name)}, your seat` : player ? `Swap seats with ${isolate(name)}` : `Move to empty seat ${seatNumber}`}
                  fa={isSelf ? `صندلی ${seatNumber}، ${isolate(name)}، صندلی شما` : player ? `جابه‌جایی صندلی با ${isolate(name)}` : `رفتن به صندلی خالی ${seatNumber}`}
                />
                <span className="sr-only"><Label text={`${TEAM_NAMES[team]} team, seat ${seatNumber}`} fa={`تیم ${messages[TEAM_NAMES[team]]}، صندلی ${seatNumber}`} /></span>
                <span className="player-avatar" aria-hidden="true">{player ? name.slice(0, 1).toUpperCase() : seatNumber}</span>
                {player && <strong><bdi dir="auto">{name}</bdi>{isSelf && <> <Label text="(you)" fa="(شما)" /></>}</strong>}
                {isPartner && <span className="player-team"><Label text="Partner" /></span>}
                <span className="player-tag">
                  {player?.connected && player.ready && <Icon name="check" />}
                  <Label text={player ? (player.connected ? (player.ready ? 'Ready' : 'Not ready') : 'Disconnected') : 'Choose seat'} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="actions">
        <button
          type="button"
          className={self?.ready ? 'secondary' : undefined}
          onClick={() => onCommand({ type: 'ready', ready: !self?.ready })}
          disabled={pending || !self || !self.connected}
        >
          <Label text={self?.ready ? 'Not ready' : 'Ready'} />
        </button>
        {isHost && (
          <button type="button" onClick={() => onCommand({ type: 'start' })} disabled={pending || !canStart}><Label text="Start game" /></button>
        )}
        {isHost && state.players.length < 4 && (
          <button type="button" onClick={() => onCommand({ type: 'start', withBots: true })} disabled={pending || !humansReady}><Label text="Start with bots" /></button>
        )}
        <button type="button" className="secondary" onClick={onLeave} disabled={pending}><Label text="Leave room" /></button>
      </div>
      <p className="hint" role="status">
        {!self?.ready ? <Label text="Press Ready when you’re happy with your seat." />
          : !humansReady ? <Label text="Waiting for everyone to connect and press Ready." />
          : !isHost ? <Label text="Waiting for the host." />
          : canStart ? <Label text="Everyone is ready. Start the game." />
          : <Label text="Invite more players or start with bots to fill the empty seats." />}
      </p>
    </main>
  );
}

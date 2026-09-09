import { randomUUID } from 'node:crypto';
import { chooseBotAction } from './bots';
import type { RoomManager } from './rooms';

/** Owns timers, while RoomManager remains the authority for every move. */
export class BotRunner {
 private pending = new Map<string, { revision: number; timer: ReturnType<typeof setTimeout> }>();
 private closed = false;
 constructor(private manager: RoomManager, private publish: (code: string) => void, private delayMs = 600) {
  if (!Number.isFinite(delayMs) || delayMs < 0) throw new Error('Bot delay must be nonnegative.');
 }
 update(code: string): void {
  if (this.closed) return;
  const view = this.manager.botTurn(code);
  const pending = this.pending.get(code);
  if (view && pending?.revision === view.revision) return;
  if (pending) { clearTimeout(pending.timer); this.pending.delete(code); }
  if (!view?.game) return;
  const delayMs = Math.max(this.delayMs, this.manager.playPause(code)?.remainingMs ?? 0);
  const timer = setTimeout(() => {
   this.pending.delete(code);
   const current = this.manager.botTurn(code);
    if (!current?.game || current.revision !== view.revision || current.selfId !== view.selfId) {
     this.update(code); return;
    }
    if (this.manager.playPause(code)) { this.update(code); return; }
   const action = chooseBotAction({ selfSeat: current.selfSeat, game: current.game });
   if (!action) return;
   this.manager.botCommand(code, current.selfId, { ...action, revision: current.revision, requestId: randomUUID() });
   this.publish(code);
   this.update(code);
  }, delayMs);
  timer.unref();
  this.pending.set(code, { revision: view.revision, timer });
 }
 close(): void {
  this.closed = true;
  for (const { timer } of this.pending.values()) clearTimeout(timer);
  this.pending.clear();
 }
}

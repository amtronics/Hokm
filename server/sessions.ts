import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createDeck } from '../shared/rules';
import type { Card, Seat } from '../shared/types';
export interface Session { token: string; id: string; browserId: string; code: string; socketId: string | null }
export class Sessions {
 private tokens = new Map<string, Session>();
 private sockets = new Map<string, Session>();
 private browsers = new Map<string, Session>();
 issue(code: string, socketId: string, browserId: string = randomUUID()): Session {
  if (this.sockets.has(socketId)) throw new Error('Leave your current room first.');
  if (this.browsers.has(browserId)) throw new Error('This browser already has a seat. Open that seat or leave it first.');
  const session = {token: randomBytes(32).toString('hex'), id: randomUUID(), browserId, code, socketId};
  this.tokens.set(session.token,session); this.sockets.set(socketId,session); this.browsers.set(browserId,session);
  return session;
 }
 forSocket(socketId: string) { return this.sockets.get(socketId); }
 forToken(token: string) { return this.tokens.get(token); }
 forBrowser(browserId: string) { return this.browsers.get(browserId); }
 bind(session: Session, socketId: string): string | undefined {
  const occupied = this.sockets.get(socketId);
  if (occupied && occupied !== session) throw new Error('Leave your current room first.');
  const old = session.socketId ?? undefined;
  if (old) this.sockets.delete(old);
  session.socketId = socketId; this.sockets.set(socketId,session);
  return old === socketId ? undefined : old;
 }
 disconnect(socketId: string) {
  const session = this.sockets.get(socketId);
  if (session) {session.socketId = null; this.sockets.delete(socketId);}
 }
 revoke(session: Session) {
  if (session.socketId) this.sockets.delete(session.socketId);
  this.tokens.delete(session.token);
  if (this.browsers.get(session.browserId) === session) this.browsers.delete(session.browserId);
 }
}
export function shuffledDeck(): Card[] {
 const deck = createDeck();
 for (let i=deck.length-1;i>0;i--) { const j=randomInt(i+1); [deck[i],deck[j]]=[deck[j],deck[i]]; }
 return deck;
}
export function firstHakem(): Seat {
 // Dealing an independently shuffled pack face-up: first ace chooses Hakem.
 return (shuffledDeck().findIndex(c=>c.rank===14)%4) as Seat;
}
export function roomCode(): string {
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 return Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('');
}

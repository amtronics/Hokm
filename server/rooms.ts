import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { commandSchema, nameSchema, type Credentials } from '../shared/protocol';
import { chooseTrump, legalCards, newGame, nextHand, playCard } from '../shared/rules';
import type { Card, GameState, PublicTableSummary, RoomView, RoomVisibility, Seat } from '../shared/types';
import { firstHakem, roomCode, Sessions, shuffledDeck, type Session } from './sessions';

const GRACE_MS = 120_000;
interface MemberBase { id: string; name: string; seat: Seat; ready: boolean; disconnectedAt: number | null; seen: Set<string> }
type HumanMember = MemberBase & { kind: 'human'; session: Session };
type Member = HumanMember | (MemberBase & { kind: 'bot'; session: null; replacedPlayerName?: string });
const isHuman = (member: Member): member is HumanMember => member.kind === 'human';
interface Room { code: string; visibility: RoomVisibility; revision: number; hostId: string; players: Member[]; game: GameState | null; playPausedUntil: number | null; endedReason: string | null }
interface Options { now?: () => number; deck?: () => Card[]; hakem?: () => Seat; cardPauseMs?: number; trickPauseMs?: number }
export class RoomManager {
 private rooms = new Map<string,Room>();
 private sessions = new Sessions();
 private now: () => number;
 private deck: () => Card[];
 private hakem: () => Seat;
 private cardPauseMs: number;
 private trickPauseMs: number;
 constructor(options: Options = {}) {
  this.now=options.now ?? Date.now; this.deck=options.deck ?? shuffledDeck; this.hakem=options.hakem ?? firstHakem;
  this.cardPauseMs=options.cardPauseMs ?? 0;this.trickPauseMs=options.trickPauseMs ?? 0;
  if(!Number.isFinite(this.cardPauseMs) || this.cardPauseMs<0 || !Number.isFinite(this.trickPauseMs) || this.trickPauseMs<0) throw new Error('Play pauses must be nonnegative.');
 }
 private available(socketId:string) {
  if (this.sessions.forSocket(socketId)) throw new Error('Leave your current room first.');
 }
 private name(value:string) {
  const input = nameSchema.safeParse(value);
  if(!input.success) throw new Error('Enter a name between 1 and 24 characters.');
  return input.data;
}
 private sameName(left:string,right:string) {
  return left.toLowerCase()===right.toLowerCase();
 }
 private botName(room:Room,seat:Seat,replacing?:Member) {
  const base=`Bot ${seat+1}`;
  let candidate=base;
  let suffix=2;
  while(room.players.some(player=>player!==replacing && this.sameName(player.name,candidate))) candidate=`${base} (${suffix++})`;
  return candidate;
 }
 create(socketId:string,name:string,visibility:RoomVisibility='private',browserId?:string) {
  this.available(socketId); const clean=this.name(name);
  if(visibility!=='public' && visibility!=='private') throw new Error('Choose a valid room visibility.');
  if(this.rooms.size>=500) throw new Error('All rooms are busy. Please try again later.');
  let code=roomCode(); while(this.rooms.has(code)) code=roomCode();
  const session=this.sessions.issue(code,socketId,browserId);
  const room:Room={code,visibility,revision:1,hostId:session.id,players:[{id:session.id,kind:'human',session,name:clean,seat:0,ready:false,disconnectedAt:null,seen:new Set()}],game:null,playPausedUntil:null,endedReason:null};
  this.rooms.set(code,room);
  return this.entry(room,room.players[0] as HumanMember);
 }
 join(socketId:string,name:string,code:string,browserId?:string) {
  this.available(socketId); const clean=this.name(name);
  const room=this.rooms.get(code);
  if(!room) throw new Error('Room not found. Check the code or create a new room.');
  if(room.game) throw new Error('This match has already started.');
  if(room.players.length===4) throw new Error('This room is full.');
  if(room.players.some(player=>this.sameName(player.name,clean))) throw new Error('That name is already in use at this table.');
  const seat=([0,1,2,3] as Seat[]).find(s=>!room.players.some(p=>p.seat===s))!;
  const session=this.sessions.issue(code,socketId,browserId);
  const member:HumanMember={id:session.id,kind:'human',session,name:clean,seat,ready:false,disconnectedAt:null,seen:new Set()};
  room.players.push(member);room.revision++;
 return this.entry(room,member);
}
 publicTables():PublicTableSummary[] {
  return [...this.rooms.values()]
   .filter((room) => room.visibility === 'public')
   .filter((room) => room.game === null && room.players.length < 4)
   .filter((room) => room.players.some((player) => isHuman(player) && !!player.session.socketId))
   .map((room) => ({
    code: room.code,
    hostName: room.players.find((player) => isHuman(player) && player.id === room.hostId)?.name ?? null,
    occupiedSeats: room.players.length,
    reconnectingSeats: room.players.filter((player) => isHuman(player) && !player.session.socketId).length,
   }))
   .sort((left, right) => right.occupiedSeats - left.occupiedSeats || left.code.localeCompare(right.code));
 }
 resume(socketId:string,credentials:Credentials,browserId?:string) {
  const parsed=z.object({code:z.string().regex(/^[A-Z2-9]{6}$/),token:z.string().regex(/^[a-f0-9]{64}$/)}).strict().safeParse(credentials);
  if(!parsed.success) throw new Error('Invalid session. Please join again.');
  const session=this.sessions.forToken(parsed.data.token);
  if(!session || session.code!==parsed.data.code) throw new Error('Session expired. Please join again.');
  if(browserId && session.browserId!==browserId) throw new Error('This session belongs to a different browser.');
  return this.restoreSession(socketId,session);
 }
 resumeBrowser(socketId:string,browserId:string) {
  const session=this.sessions.forBrowser(browserId);
  return session ? this.restoreSession(socketId,session) : null;
 }
 private restoreSession(socketId:string,session:Session) {
  const room=this.rooms.get(session.code);
  const player=room?.players.filter(isHuman).find(p=>p.session===session);
  if(!room || !player || (player.disconnectedAt!==null && this.now()>=player.disconnectedAt+GRACE_MS)) throw new Error('Session expired. Please join again.');
  const replacedSocketId=this.sessions.bind(session,socketId);
  player.disconnectedAt=null;
  if(!room.hostId) room.hostId=player.id;
  room.revision++;
  return {...this.entry(room,player),replacedSocketId};
 }
 command(socketId:string,input:unknown):RoomView {
  const {room,player}=this.member(socketId);
  return this.applyCommand(room,player,input);
 }
 // Server-only entry points: no socket event accepts a bot identity.
 botTurn(code:string):RoomView|null {
  const room=this.rooms.get(code);
  if(!room?.game || this.deadline(room)!==null || !['trump','playing'].includes(room.game.phase)) return null;
  const bot=room.players.find(p=>p.kind==='bot' && p.seat===room.game!.turn);
  return bot ? this.view(room,bot) : null;
 }
 botCommand(code:string,botId:string,input:unknown):RoomView {
  const room=this.rooms.get(code);
  const bot=room?.players.find(p=>p.kind==='bot' && p.id===botId);
  if(!room || !bot) throw new Error('Bot seat not found.');
  return this.applyCommand(room,bot,input);
 }
 private applyCommand(room:Room,player:Member,input:unknown):RoomView {
  const parsed=commandSchema.safeParse(input);
  if(!parsed.success) throw new Error('Invalid game command.');
  const command=parsed.data;
  if(player.kind==='bot' && command.type!=='trump' && command.type!=='play') throw new Error('Bots may only choose trump or play cards.');
  if(player.seen.has(command.requestId)) throw new Error('Duplicate command; the action was already applied.');
  if(command.revision!==room.revision) throw new Error('The table changed. Please try again.');
  if(this.deadline(room)!==null) throw new Error('The match is paused while a player reconnects.');
  if(room.playPausedUntil!==null && ['play','next','rematch'].includes(command.type)) throw new Error('Wait for the brief pause between plays.');
  const requireHost=()=>{if(room.hostId!==player.id) throw new Error('Only the host can do that.');};
  const requireLobby=()=>{if(room.game) throw new Error('Seats and readiness can only change in the lobby.');};
  switch(command.type) {
   case 'seat':
    requireLobby();
    const occupant=room.players.find(p=>p!==player && p.seat===command.seat);
    if(occupant) occupant.seat=player.seat;
    player.seat=command.seat as Seat;room.players.forEach(p=>{p.ready=false;});break;
   case 'ready': requireLobby();player.ready=command.ready;break;
   case 'start':
    requireHost();requireLobby();
    if((!command.withBots && room.players.length!==4) || room.players.some(p=>!p.ready || !p.session?.socketId)) throw new Error('All humans must be connected and ready; four are required without bots.');
    const game=newGame(this.deck(),this.hakem());
    if(command.withBots) for(const seat of [0,1,2,3] as Seat[]) {
     if(!room.players.some(p=>p.seat===seat)) room.players.push({id:randomUUID(),kind:'bot',session:null,name:this.botName(room,seat),seat,ready:true,disconnectedAt:null,seen:new Set()});
    }
    room.game=game;room.endedReason=null;break;
   case 'trump':
    if(!room.game) throw new Error('Start a match first.');
    room.game=chooseTrump(room.game,player.seat,command.suit);break;
   case 'play':
    if(!room.game) throw new Error('Start a match first.');
    const completesTrick=room.game.trick.length===3;
    room.game=playCard(room.game,player.seat,command.cardId);
    const pauseMs=completesTrick?this.trickPauseMs:this.cardPauseMs;
    room.playPausedUntil=pauseMs>0?this.now()+pauseMs:null;break;
   case 'next':
    requireHost();
    if(!room.game) throw new Error('Start a match first.');
    room.game=nextHand(room.game,this.deck());break;
   case 'rematch':
    requireHost();
    if(room.game?.phase!=='matchEnd') throw new Error('Finish the match before playing again.');
    room.game=null;room.endedReason=null;room.players=room.players.filter(isHuman);room.players.forEach(p=>{p.ready=false;});break;
  }
  player.seen.add(command.requestId);
  if(player.seen.size>512) player.seen.delete(player.seen.values().next().value!);
  room.revision++;
  return this.view(room,player);
 }
 disconnect(socketId:string):void {
  const session=this.sessions.forSocket(socketId);
  if(!session) return;
  const room=this.rooms.get(session.code);
  const player=room?.players.filter(isHuman).find(p=>p.session===session);
  this.sessions.disconnect(socketId);
  if(room && player) {player.disconnectedAt=this.now();room.revision++;}
 }
 leave(socketId:string):void {
  const {room,player}=this.member(socketId);
  this.remove(room,player);
 }
 expire():string[] {
  const changed:string[]=[];
  for(const room of this.rooms.values()) {
   const expired=room.players.filter(isHuman).filter(p=>p.disconnectedAt!==null && this.now()>=p.disconnectedAt+GRACE_MS);
   if(!expired.length) continue;
   for(const player of expired) this.remove(room,player);
   changed.push(room.code);
  }
  return changed;
 }
 roomCode(socketId:string):string|null { return this.sessions.forSocket(socketId)?.code ?? null; }
 playPause(code:string):{deadline:number;remainingMs:number}|null {
  const room=this.rooms.get(code);
  return room?.playPausedUntil===null || room?.playPausedUntil===undefined ? null : {deadline:room.playPausedUntil,remainingMs:Math.max(0,room.playPausedUntil-this.now())};
 }
 releasePlayPause(code:string,deadline?:number):boolean {
  const room=this.rooms.get(code);
  if(!room || room.playPausedUntil===null || (deadline!==undefined && room.playPausedUntil!==deadline) || this.now()<room.playPausedUntil) return false;
  room.playPausedUntil=null;return true;
 }
 views(code:string):{socketId:string;state:RoomView}[] {
  const room=this.rooms.get(code);
  return room ? room.players.filter(isHuman).filter(p=>p.session.socketId).map(p=>({socketId:p.session.socketId!,state:this.view(room,p)})) : [];
 }
 private member(socketId:string) {
  const session=this.sessions.forSocket(socketId);
  const room=session && this.rooms.get(session.code);
  const player=room?.players.filter(isHuman).find(p=>p.session===session);
  if(!room || !player) throw new Error('Join a room with a valid session first.');
  return {room,player};
 }
 private deadline(room:Room):number|null {
  if(!room.game) return null;
  const deadlines=room.players.filter(p=>p.disconnectedAt!==null).map(p=>p.disconnectedAt!+GRACE_MS);
  return deadlines.length ? Math.min(...deadlines) : null;
 }
 private remove(room:Room,player:HumanMember) {
  this.sessions.revoke(player.session);
  if(room.game) {
   // Cards, teams and the current turn belong to the seat, not its controller.
   room.players=room.players.map(p=>p===player ? {
    id:randomUUID(),kind:'bot',session:null,name:this.botName(room,player.seat,player),seat:player.seat,
    ready:true,disconnectedAt:null,seen:new Set<string>(),replacedPlayerName:player.name,
   } : p);
  } else {
   room.players=room.players.filter(p=>p!==player);
   room.players.forEach(p=>{p.ready=false;});
  }
  if(room.hostId===player.id || !room.hostId) {
   // If only reservations remain, the first returning human becomes host.
   room.hostId=room.players.find(p=>isHuman(p) && p.session.socketId)?.id ?? '';
  }
  room.revision++;
  if(!room.players.some(isHuman)) this.rooms.delete(room.code);
 }
 private entry(room:Room,player:HumanMember) {
  return {credentials:{code:room.code,token:player.session.token},state:this.view(room,player)};
 }
 private view(room:Room,player:Member):RoomView {
  const game=room.game;
  const publicGame=game ? (()=>{const {hands,deck,...visible}=game;return {...visible,hand:hands[player.seat],legalCardIds:room.playPausedUntil===null?legalCards(game,player.seat).map(c=>c.id):[]};})() : null;
  return structuredClone({code:room.code,visibility:room.visibility,revision:room.revision,selfId:player.id,selfSeat:player.seat,hostId:room.hostId,
   players:room.players.map(p=>({id:p.id,name:p.name,seat:p.seat,kind:p.kind,...(p.kind==='bot' && p.replacedPlayerName!==undefined ? {replacedPlayerName:p.replacedPlayerName} : {}),connected:p.kind==='bot' || !!p.session.socketId,ready:p.ready,cardCount:game?.hands[p.seat].length ?? 0})),
   game:publicGame,pausedUntil:this.deadline(room),playPaused:room.playPausedUntil!==null,endedReason:room.endedReason});
 }
}

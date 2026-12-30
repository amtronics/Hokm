// Frozen tactical policy and observations from e4cdc48, for paired comparisons only.
import type { Action } from '../shared/protocol';
import { createDeck, winningPlay } from '../shared/rules';
import { SUITS, type BotView, type Card, type Seat, type GameView, type Suit } from '../shared/types';
export type BotAction = Extract<Action, { type: 'trump' | 'play' }>;
const order=(a:Card,b:Card)=>a.rank-b.rank || SUITS.indexOf(a.suit)-SUITS.indexOf(b.suit);

/** Deterministic partnership tactics using one private hand and public plays. */
export function chooseBotAction({selfSeat,game}:BotView):BotAction|null {
 if(game.turn!==selfSeat) return null;
 if(game.phase==='trump' && game.hakem===selfSeat) {
  const honors:Record<number,number>={14:8,13:5,12:3,11:1.5,10:0.5};
  const candidates=SUITS.map(suit=>{
   const cards=game.hand.filter(c=>c.suit===suit);
   const ranks=new Set(cards.map(c=>c.rank));
   const score=5*cards.length+1.5*cards.length**2
    +cards.reduce((sum,c)=>sum+(honors[c.rank]??0)+c.rank*0.01,0)
    +(ranks.has(14)&&ranks.has(13)?3:0);
   return {suit,score};
  });
  candidates.sort((a,b)=>b.score-a.score);
  return {type:'trump',suit:candidates[0].suit};
 }
 if(game.phase!=='playing') return null;
 const legal=game.hand.filter(c=>game.legalCardIds.includes(c.id)).sort(order);
 if(!legal.length) return null;
 const knowledge=buildKnowledge(game);
 const {unseen,voids,isMaster}=knowledge;
 const trump=game.trump;
 const partner=((selfSeat+2)%4) as Seat;
 const opponents=([0,1,2,3] as Seat[]).filter(s=>s%2!==selfSeat%2);
 const length=(card:Card)=>game.hand.filter(c=>c.suit===card.suit).length;
 const trumpUnseen=unseen.filter(c=>c.suit===trump);
 const canRuff=(seat:Seat,suit:Card['suit'])=>suit!==trump && voids[seat].has(suit) && !voids[seat].has(trump!) && trumpUnseen.length>0;
 const discardCost=(card:Card)=>card.rank+(card.suit===trump?40:0)+(isMaster(card)?20:0)+length(card)*0.5;
 const discard=[...legal].sort((a,b)=>discardCost(a)-discardCost(b)||order(a,b))[0];
 let chosen:Card;
 if(!game.trick.length) {
  const score=(card:Card)=>{
   const suitLength=length(card);
   const ruffDanger=opponents.some(seat=>canRuff(seat,card.suit));
   if(isMaster(card)) {
    if(card.suit===trump) {
     const draw=suitLength>=3 && trumpUnseen.length>0 && opponents.some(s=>!voids[s].has(trump!));
     return (draw?110:55)+card.rank*0.1;
    }
    return 90-(ruffDanger?65:0)+card.rank*0.1;
   }
   if(canRuff(partner,card.suit) && !ruffDanger) return 70-card.rank*0.1;
   if(card.suit===trump) return 5-card.rank*0.1;
   // Develop long side suits, or shed a short low suit to create a ruff later.
   return 25+suitLength*2+(suitLength===1?3:0)-card.rank*0.2-(ruffDanger?15:0);
  };
  chosen=[...legal].sort((a,b)=>score(b)-score(a)||order(a,b))[0];
 } else {
  const winner=winningPlay(game.trick,trump)!;
  const led=game.trick[0].card.suit;
  const later=Array.from({length:3-game.trick.length},(_,i)=>((selfSeat+i+1)%4) as Seat);
  const enemiesLater=later.filter(s=>s%2!==selfSeat%2);
  // Higher unseen cards are threats, not knowledge of who actually holds them.
  const threat=(card:Card)=>enemiesLater.reduce<number>((total,seat)=>total+unseen.reduce((n,other)=>{
   if(voids[seat].has(other.suit)) return n;
   if(other.suit!==led && other.suit!==trump) return n;
   if(winningPlay([{seat:selfSeat,card},{seat,card:other}],trump)?.card.id!==other.id) return n;
   if(other.suit===trump && led!==trump) return n+(voids[seat].has(led)?1:0.1);
   return n+1;
  },0),0);
  const wins=legal.filter(card=>winningPlay([winner,{seat:selfSeat,card}],trump)?.seat===selfSeat);
  const winCost=(card:Card)=>card.rank+(card.suit===trump?40:0);
  wins.sort((a,b)=>threat(a)-threat(b)||winCost(a)-winCost(b)||order(a,b));
  const best=wins[0];
  if(winner.seat===partner) {
   // Spend a winner only when it materially protects our partner from players behind us.
   chosen=best && threat(winner.card)-threat(best)>=1 ? best : discard;
  } else chosen=best??discard;
 }
 return {type:'play',cardId:chosen.id};
}

/** Rebuilt from public observations; no shared bot memory or hidden-state input. */
function buildKnowledge(game: GameView) {
 const voids: Set<Suit>[] = Array.from({length:4},()=>new Set<Suit>());
 for(let offset=0;offset<game.playedCards.length;offset+=4) {
  const trick=game.playedCards.slice(offset,offset+4);
  for(const play of trick) if(play.card.suit!==trick[0].card.suit) voids[play.seat].add(trick[0].card.suit);
 }
 // Also supports a standalone tactical observation with a current trick.
 for(const play of game.trick) if(play.card.suit!==game.trick[0].card.suit) voids[play.seat].add(game.trick[0].card.suit);
 const visible=new Set([...game.hand,...game.playedCards.map(p=>p.card),...game.trick.map(p=>p.card)].map(c=>c.id));
 const unseen=createDeck().filter(card=>!visible.has(card.id));
 const isMaster=(card:Card)=>!unseen.some(other=>other.suit===card.suit && other.rank>card.rank);
 return {voids,unseen,isMaster};
}

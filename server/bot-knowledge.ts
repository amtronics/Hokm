import { createDeck } from '../shared/rules';
import type { Card, GameView, Suit } from '../shared/types';

/** Rebuilt from public observations; no shared bot memory or hidden-state input. */
export function buildKnowledge(game: GameView) {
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

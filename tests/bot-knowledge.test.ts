import { describe,expect,it } from 'vitest';
import { buildKnowledge } from '../server/bot-knowledge';
import type { Card, PlayedCard, GameView } from '../shared/types';
const c=(suit:Card['suit'],rank:number):Card=>({suit,rank,id:`${suit}-${rank}`});
const plays:PlayedCard[]=[{seat:0,card:c('hearts',14)},{seat:1,card:c('clubs',2)},{seat:2,card:c('hearts',2)},{seat:3,card:c('spades',2)}];
function game():GameView {return {phase:'playing',hand:[c('hearts',13),c('clubs',14)],legalCardIds:[],hakem:0,turn:0,trump:'spades',trick:[],lastTrick:null,playedCards:plays,tricks:[0,1],scores:[0,0],handNumber:1,handWinner:null,handPoints:0,winner:null};}
it('infers only demonstrated voids and excludes all visible cards from unseen cards',()=>{
 const state=game();const knowledge=buildKnowledge(state);
 expect(knowledge.voids[1].has('hearts')).toBe(true);expect(knowledge.voids[3].has('hearts')).toBe(true);
 expect(knowledge.voids[0].size).toBe(0);expect(knowledge.voids[2].size).toBe(0);
 expect(knowledge.voids[1].has('spades')).toBe(false);
 expect(knowledge.unseen).toHaveLength(46);
 expect(knowledge.unseen.map(c=>c.id)).not.toContain('hearts-14');
 expect(knowledge.unseen.map(c=>c.id)).not.toContain('hearts-13');
 expect(knowledge.isMaster(c('hearts',13))).toBe(true);
 expect(knowledge.isMaster(c('spades',13))).toBe(false);
});
it('recognizes a fresh lead every four plays, including the current partial trick',()=>{
 const state=game();state.playedCards=[...plays,{seat:3,card:c('diamonds',2)},{seat:0,card:c('clubs',3)}];
 state.trick=state.playedCards.slice(4);
 const k=buildKnowledge(state);
 expect(k.voids[0].has('diamonds')).toBe(true);
 expect(k.voids[0].has('hearts')).toBe(false);
 expect(k.voids[3].has('diamonds')).toBe(false);
 expect(k.unseen).toHaveLength(44);
});

import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chooseBotAction } from '../server/bots';
import { chooseBotAction as baseline } from './baseline';
import { chooseBotAction as previous } from './previous';
import { chooseTrump,createDeck,legalCards,newGame,playCard } from '../shared/rules';
import type { BotView,GameState,Seat,Team } from '../shared/types';

type Policy=typeof chooseBotAction;
export function observe(game:GameState,seat:Seat):BotView {
 const {hands,deck,...publicState}=game;
 return structuredClone({selfSeat:seat,game:{...publicState,hand:hands[seat],legalCardIds:legalCards(game,seat).map(c=>c.id)}});
}
function random(seed:number) {
 let value=seed>>>0;
 return ()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}
export function runBenchmark({
 pairs, seed, policy = chooseBotAction, opponent = baseline,
}: { pairs: number; seed: number; policy?: Policy; opponent?: Policy }) {
 if(!Number.isInteger(pairs)||pairs<1) throw new Error('pairs must be a positive integer');
 const rng=random(seed);const times:number[]=[];const pairedRates:number[]=[];
 let wins=0;let pointAdvantage=0;
 for(let pair=0;pair<pairs;pair++) {
  const deck=createDeck();
  for(let i=deck.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
  const hakem=(pair%4) as Seat;let pairWins=0;
  for(const improvedTeam of [0,1] as Team[]) {
   let game=newGame(deck,hakem);let steps=0;
   while(game.phase==='trump'||game.phase==='playing') {
    if(++steps>53) throw new Error('Hand did not terminate');
    const improved=game.turn%2===improvedTeam;
    const view=observe(game,game.turn);const start=performance.now();
    const action=(improved?policy:opponent)(view);
    if(improved) times.push(performance.now()-start);
    if(!action) throw new Error('Active bot did not return an action');
    game=action.type==='trump'?chooseTrump(game,game.turn,action.suit):playCard(game,game.turn,action.cardId);
   }
   const won=game.handWinner===improvedTeam;
   wins+=Number(won);pairWins+=Number(won);
   pointAdvantage+=won?game.handPoints:-game.handPoints;
  }
  pairedRates.push(pairWins/2);
 }
 const winRate=wins/(pairs*2);
 const variance=pairedRates.reduce((sum,value)=>sum+(value-winRate)**2,0)/Math.max(1,pairs-1);
 const margin=1.96*Math.sqrt(variance/pairs);
 times.sort((a,b)=>a-b);
 return {seed,pairs,hands:pairs*2,wins,winRate,paired95PercentInterval:[Math.max(0,winRate-margin),Math.min(1,winRate+margin)],
  meanPointAdvantage:pointAdvantage/(pairs*2),decisions:times.length,p95DecisionMs:times[Math.floor(times.length*0.95)],maxDecisionMs:times.at(-1)};
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
 const validation = process.argv.includes('--validation');
 const comparePrevious = process.argv.includes('--previous');
 const opponent = comparePrevious ? previous : baseline;
 // Separate fixed sets. The previous-policy validation uses fresh deals.
 const validationSeed = comparePrevious ? 0x5eed3903 : 0x5eed7654;
 const result = runBenchmark({
  pairs: validation ? 1000 : 200, seed: validation ? validationSeed : 0x20260907, opponent,
 });
 console.log(JSON.stringify({
  set: validation ? 'held-out validation' : 'development',
  opponent: comparePrevious ? 'tactical e4cdc48' : 'lowest legal card',
  ...result,
 }, null, 2));
 if (validation && !comparePrevious && result.winRate < 0.65) process.exitCode = 1;
}

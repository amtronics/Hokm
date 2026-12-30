import { expect,it } from 'vitest';
import { chooseTrump,createDeck,newGame } from '../shared/rules';
import { chooseBotAction } from '../server/bots';
import { runBenchmark,observe } from '../benchmarks/bots';
import { chooseBotAction as baseline } from '../benchmarks/baseline';
import { chooseBotAction as previous } from '../benchmarks/previous';

it('uses the selected tactical opponent for both sides of every paired deal', () => {
  const result = runBenchmark({ pairs: 8, seed: 19, policy: previous, opponent: previous });
  expect(result.wins).toBe(8);
  expect(result.paired95PercentInterval).toEqual([0.5, 0.5]);
  expect(result.meanPointAdvantage).toBe(0);
});
it('balances identical policies at exactly fifty percent using swapped-team paired deals',()=>{
 const result=runBenchmark({pairs:8,seed:19,policy:baseline});
 expect(result.hands).toBe(16);expect(result.wins).toBe(8);
 expect(result.winRate).toBe(0.5);expect(result.meanPointAdvantage).toBe(0);
});
it('reproduces outcomes from a fixed seed without timing affecting decisions',()=>{
 const a=runBenchmark({pairs:4,seed:77});const b=runBenchmark({pairs:4,seed:77});
 expect(a.wins).toBe(b.wins);expect(a.meanPointAdvantage).toBe(b.meanPointAdvantage);
 expect(a.hands).toBe(8);expect(a.decisions).toBeGreaterThan(0);
});

it('hides different opponent deals behind the same bot observation',()=>{
 const original=chooseTrump(newGame(createDeck(),0),0,'hearts');
 const changed=structuredClone(original);
 [changed.hands[1][0],changed.hands[2][0]]=[changed.hands[2][0],changed.hands[1][0]];
 const a=observe(original,0);const b=observe(changed,0);
 expect(a).toEqual(b);expect(a.game).not.toHaveProperty('hands');expect(a.game).not.toHaveProperty('deck');
 expect(chooseBotAction(a)).toEqual(chooseBotAction(b));
});

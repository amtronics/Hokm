import { test, expect, type Browser, type Page, type BrowserContext, type TestInfo } from '@playwright/test';
import { openHokm } from '../tests/open-hokm';
import type { AddressInfo } from 'node:net';
import { createHokmServer } from '../server/index';

async function table(browser:Browser,testInfo:TestInfo,baseURL='http://localhost:5173') {
 const contexts:BrowserContext[]=[];const pages:Page[]=[];const errors:string[]=[];
 for(let i=0;i<4;i++){
  const context=await browser.newContext({...testInfo.project.use,baseURL});
  contexts.push(context);const page=await context.newPage();pages.push(page);
  page.on('pageerror',error=>errors.push(error.message));
  await openHokm(page);await page.getByRole('textbox',{name: /^Your name(?: |$)/}).fill('Player '+(i+1));
  if(i===0)await page.getByRole('button',{name: /^Create room(?: |$)/}).click();
  else {
   const heading=await pages[0].getByRole('heading',{name:/^Room /}).innerText();
   const code=heading.match(/\b([A-Z2-9]{6})\b/)![1];
   await page.getByRole('textbox',{name: /^Room code(?: |$)/}).fill(code);
   await page.getByRole('button',{name: /^Join room(?: |$)/}).click();
  }
  await expect(page.getByRole('heading', { name: /^Choose a seat$/ })).toBeVisible();
  await expect(page.locator('.felt-table.lobby-table')).toBeVisible();
  await expect(page.locator('.lobby-seat .player-avatar')).toHaveCount(4);
  await expect(page.locator('.lobby-seat .player-team')).toBeVisible();
  if (i === 0) {
   for (const team of ['blue', 'orange']) {
    const halo = page.locator(`.lobby-seat--empty.team--${team} .player-avatar`).first();
    await expect(halo).toBeVisible();
    expect(await halo.evaluate(element => getComputedStyle(element).borderStyle)).toBe('solid');
   }
  }
 }
 return {contexts,pages,errors};
}
async function readyAndStart(pages:Page[]){
 for(const page of pages){ await page.bringToFront();
  await page.getByRole('button',{name: /^Ready(?: |$)/}).click();
  await expect(page.getByRole('button',{name: /^Not ready(?: |$)/})).toBeEnabled();
 }
 await pages[0].getByRole('button',{name: /^Start game(?: |$)/}).click();
 for(const page of pages)await expect(page.getByRole('heading',{name: /^Hokm table/})).toBeVisible();
}
async function trumpOwner(pages:Page[]){
 for(let i=0;i<4;i++){await pages[i].bringToFront();const button=pages[i].locator('button.trump-choice.suit--hearts:enabled');if(await button.count())return i;}
 return -1;
}
async function turnOwner(pages:Page[]){
 for(let i=0;i<4;i++)if(await pages[i].locator('button[data-card-id]:enabled').count())return i;
 return -1;
}
async function playOne(pages:Page[], key?: 'Enter' | 'Space'){
 let owner=-1;
 await expect.poll(async()=>{owner=await turnOwner(pages);return owner;}).toBeGreaterThanOrEqual(0);
 await pages[owner].bringToFront();const button=pages[owner].locator('button[data-card-id]:enabled').first();
 const id=await button.getAttribute('data-card-id');
 if(key) {
  // With trump chosen, Tab from Leave reaches the first legal card; disabled cards are skipped.
  await pages[owner].getByRole('button',{name: /^Leave room(?: |$)/}).focus();
  await pages[owner].keyboard.press('Tab');
  await expect(button).toBeFocused();
  expect(await button.evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('solid');
  const legal=pages[owner].locator('button[data-card-id]:enabled');
  if(await legal.count()>1){
   await pages[owner].keyboard.press('ArrowRight');
   await expect(legal.nth(1)).toBeFocused();
   await pages[owner].keyboard.press('ArrowLeft');
   await expect(button).toBeFocused();
  }
  await pages[owner].keyboard.press('End');
  await expect(legal.last()).toBeFocused();
  await pages[owner].keyboard.press('Home');
  await expect(button).toBeFocused();
  await pages[owner].keyboard.press(key);
 } else await button.click();
 await expect(pages[owner].locator('button[data-card-id="'+id+'"]')).toHaveCount(0);
}
test('four players can swap partners, deal private hands, reload and play a trick',async({browser},testInfo)=>{
 const {contexts,pages,errors}=await table(browser,testInfo);
 try{
  // Four occupied seats must still allow partner changes.
  await pages[0].getByRole('button',{name: /^Swap seats with \u2068Player 2\u2069(?: |$)/}).click();
  await expect(pages[0].getByRole('button',{name:/Seat 2, \u2068Player 1\u2069, your seat/})).toBeVisible();
  await readyAndStart(pages);
  let owner=-1;await expect.poll(async()=>{owner=await trumpOwner(pages);return owner;}).toBeGreaterThanOrEqual(0);
  for(let i=0;i<4;i++){await pages[i].bringToFront();await expect(pages[i].locator('button[data-card-id]')).toHaveCount(i===owner?5:0);}
  await pages[owner].bringToFront();await pages[owner].getByRole('button',{name: /^Choose hearts as trump(?: |$)/}).click();
  const hands:string[][]=[];
  for(const page of pages){ await page.bringToFront();
   await expect(page.locator('button[data-card-id]')).toHaveCount(13);
   hands.push(await page.locator('button[data-card-id]').evaluateAll(elements=>elements.map(el=>el.getAttribute('data-card-id')!)));
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
   expect(await page.locator('button[data-card-id]').evaluateAll(elements=>elements.every(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44;}))).toBe(true);
  }
  expect(new Set(hands.flat()).size).toBe(52);
  const phone=pages[0];
  for(const width of [320,390,360]){
   await phone.setViewportSize({width,height:800});
   const sizes=await phone.locator('button[data-card-id]').evaluateAll(cards=>cards.map(card=>{
    const {width,height,left,right}=card.getBoundingClientRect();
    return {width,height,left,right,row:(card as HTMLButtonElement).offsetTop};
   }));
   expect(sizes).toHaveLength(13);
   expect(sizes.every(r=>r.width>=44&&r.height>=44&&r.left>=0&&r.right<=width)).toBe(true);
   if(width>=360)expect(new Set(sizes.map(card=>card.row)).size).toBe(2);
   expect(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  }
  await pages[1].reload();
  await expect(pages[1].getByRole('heading',{name: /^Hokm table/})).toBeVisible();
  await expect(pages[1].locator('button[data-card-id]')).toHaveCount(13);
  expect(await pages[1].locator('button[data-card-id]').evaluateAll(elements=>elements.map(el=>el.getAttribute('data-card-id')!))).toEqual(hands[1]);
  for(const page of pages){
   const positions=await page.locator('.player').evaluateAll(players=>players.map(player=>{
    const r=player.getBoundingClientRect();
    return {self:player.textContent!.includes('(you)'),partner:player.textContent!.includes('Partner'),x:r.x+r.width/2,y:r.y+r.height/2};
   }));
   const self=positions.find(p=>p.self)!;const partner=positions.find(p=>p.partner)!;
   expect(self.y).toBeGreaterThan(Math.max(...positions.filter(p=>!p.self).map(p=>p.y)));
   expect(partner.y).toBeLessThan(Math.min(...positions.filter(p=>!p.partner).map(p=>p.y)));
   expect(Math.abs(self.x-partner.x)).toBeLessThan(2);
  }
  for(let i=0;i<4;i++){
   await playOne(pages,i===0?'Enter':i===1?'Space':undefined);
   if(i===0)expect(await turnOwner(pages)).toBe(-1);
   if(i===1){
    await expect(phone.locator('.current-trick [data-winning="true"]')).toHaveCount(1);
    await expect(phone.locator('.trick-leader [lang="en"]')).toBeVisible();
    await phone.getByRole('button', { name: 'فارسی', exact: true }).click();
    await expect(phone.locator('.trick-leader [lang="fa"]')).toBeVisible();
    await expect(phone.locator('.trick-leader [lang="en"]')).toHaveCount(0);
    await phone.getByRole('button', { name: 'EN', exact: true }).click();
   }
  }
  await expect(pages[0].getByText('Resolving trick…',{exact:true})).toBeVisible();
  await expect(pages[0].locator('.current-trick .card')).toHaveCount(4);
  await expect(pages[0].getByText(/^Won by \u2068Player /)).toBeVisible();
  await expect(phone.locator('.trick-history')).toHaveCount(0);
  for(let i=0;i<4;i++)await playOne(pages);
  await expect(phone.getByText(/^Won by /)).toBeVisible();
  const history=phone.locator('.trick-history');
  await history.locator('summary').press('Enter');
  await expect(history.getByRole('img')).toHaveCount(4);
  await expect(history.locator('[data-won="true"]')).toBeVisible();
  expect(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
 } finally {await Promise.all(contexts.map(c=>c.close()));}
});
test('four human browser sessions finish an entire match and return to the lobby for a rematch',async({browser},testInfo)=>{
 test.skip(testInfo.project.name!=='desktop-chromium','Full match once; browser compatibility uses the shared four-player flow.');
 test.setTimeout(300000);
 // The smoke test above checks normal pacing. Keep the complete match on a separate, faster server.
 const app=createHokmServer({cardPauseMs:25,trickPauseMs:60});
 let contexts:BrowserContext[]=[];
 try{
  await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+(app.server.address() as AddressInfo).port;
  const match=await table(browser,testInfo,url);
  contexts=match.contexts;
  const {pages,errors}=match;
  await readyAndStart(pages);
  const host=pages[0];
  const winner=host.getByRole('heading',{name:/wins the match/});
  const next=host.getByRole('button',{name:/^Next hand/});
  const moves=pages.map(page=>page.locator('button.trump-choice.suit--hearts:enabled, button[data-card-id]:enabled').first());
  let steps=0;
  while(steps++<800){
   // Resolving the fourth card can enable the next play, end the hand or end the match.
   await expect.poll(async()=>{
    const actions=await Promise.all([winner.isVisible(),next.isVisible(),...moves.map(move=>move.isVisible())]);
    return actions.some(Boolean);
   },{intervals:[25,50,100]}).toBe(true);
   if(await winner.isVisible())break;
   if(await next.isVisible()){await next.click();await expect(next).toHaveCount(0);continue;}
   const owner=(await Promise.all(pages.map(page=>page.locator('button.trump-choice.suit--hearts:enabled').isVisible()))).indexOf(true);
   if(owner>=0){
    const trump=pages[owner].getByRole('button',{name: /^Choose hearts as trump(?: |$)/});
    await pages[owner].bringToFront();
    await trump.click();
    await expect(trump).toHaveCount(0);
    continue;
   }
   await playOne(pages);
  }
  expect(steps).toBeLessThan(800);
  await expect(winner).toBeVisible();
  await host.getByRole('button',{name:/^Play again/}).click();
  for(const page of pages){ await page.bringToFront();
   await expect(page.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
   await expect(page.getByRole('button',{name: /^Ready(?: |$)/})).toBeEnabled();
  }
  expect(errors).toEqual([]);
 }finally{
  await Promise.all(contexts.map(c=>c.close()));
  await app.close();
 }
});

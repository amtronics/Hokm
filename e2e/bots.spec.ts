import { expect, test, type Page } from '@playwright/test';
import { openHokm } from '../tests/open-hokm';
import type { AddressInfo } from 'node:net';
import { createHokmServer } from '../server/index';

let app:ReturnType<typeof createHokmServer>;
let appUrl:string;
test.beforeAll(async()=>{
 // Own an isolated server and use the built client; fast pacing keeps full matches practical.
 app=createHokmServer({botDelayMs:40});
 await new Promise<void>(resolve=>app.server.listen(0,'127.0.0.1',resolve));
 appUrl='http://127.0.0.1:'+(app.server.address() as AddressInfo).port;
});
test.afterAll(async()=>{await app?.close();});

async function start(page:Page) {
 await openHokm(page, appUrl);
 await page.getByRole('textbox',{name: /^Your name(?: |$)/}).fill('Solo human');
 await page.getByRole('button',{name: /^Create room(?: |$)/}).click();
 await expect(page.getByRole('button',{name: /^Start with bots(?: |$)/})).toBeDisabled();
 await page.getByRole('button',{name: /^Ready(?: |$)/}).click();
 await page.getByRole('button',{name: /^Start with bots(?: |$)/}).click();
 await expect(page.getByRole('heading',{name: /^Hokm table/})).toBeVisible();
 await expect(page.locator('.player strong').filter({hasText:'(bot)'})).toHaveCount(3);
}
async function humanStep(page:Page) {
 const trump=page.locator('button.trump-choice.suit--hearts:enabled');
 if(await trump.count()) {await trump.click();return;}
 const next=page.getByRole('button',{name:/^Next hand/});
 if(await next.isVisible() && await next.isEnabled()) {await next.click();return;}
 const card=page.locator('button[data-card-id]:enabled').first();
 if(await card.count()) await card.click();
}

test('one human plays with three bots, reloads and completes a trick on a narrow screen',async({page},testInfo)=>{
 await page.setViewportSize({width:360,height:800});
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await start(page);
 // Reach the human's first turn so reload can assert an unchanged private hand.
 await expect.poll(async()=>{
  const trump=page.locator('button.trump-choice.suit--hearts:enabled');
  if(await trump.count()) await trump.click();
  return page.locator('button[data-card-id]:enabled').count();
 }).toBeGreaterThan(0);
 const hand=await page.locator('button[data-card-id]').evaluateAll(cards=>cards.map(card=>card.getAttribute('data-card-id')));
 await page.reload();
 await expect(page.getByRole('heading',{name: /^Hokm table/})).toBeVisible();
 await expect.poll(()=>page.locator('button[data-card-id]').evaluateAll(cards=>cards.map(card=>card.getAttribute('data-card-id')))).toEqual(hand);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 expect(await page.locator('button[data-card-id]').evaluateAll(cards=>cards.every(card=>{const r=card.getBoundingClientRect();return r.width>=44&&r.height>=44;}))).toBe(true);
 await expect(page.locator('button[data-card-id]').last()).toBeInViewport({ratio:1});
 await page.screenshot({path:testInfo.outputPath('bots-mobile.png'),fullPage:true});
 // Check intermediate breakpoints as well as both ends; resize never changes a private hand.
 for(const width of [480,600,1280]) {
  await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  expect(await page.locator('button[data-card-id]').evaluateAll(cards=>cards.every(card=>{const r=card.getBoundingClientRect();return r.width>=44&&r.height>=44;}))).toBe(true);
 }
 await page.screenshot({path:testInfo.outputPath('table-desktop.png'),fullPage:true});
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await page.locator('button[data-card-id]').first().evaluate(el=>getComputedStyle(el).transitionDuration)).toBe('0s');
 await page.setViewportSize({width:360,height:800});
 await expect(async()=>{await humanStep(page);await expect(page.getByText(/^Won by /)).toBeVisible();}).toPass({timeout:15000,intervals:[200]});
 expect(errors).toEqual([]);
});

test('one human finishes a bot match and starts another from the lobby',async({page},testInfo)=>{
 test.skip(Boolean(testInfo.project.name) && testInfo.project.name!=='desktop-chromium','Full match once; other projects exercise the smoke flow.');
 test.setTimeout(360000);
 await start(page);
 await expect(async()=>{
  await humanStep(page);
  await expect(page.getByRole('heading',{name:/wins the match/})).toBeVisible({timeout:100});
 }).toPass({timeout:330000,intervals:[100]});
 await page.getByRole('button',{name:/^Play again/}).click();
 await expect(page.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
 await expect(page.getByRole('button',{name: /^Ready(?: |$)/})).toBeEnabled();
 await expect(page.getByRole('button',{name: /^Start with bots(?: |$)/})).toBeDisabled();
 await expect(page.locator('.lobby-seat--empty')).toHaveCount(3);
 await page.getByRole('button',{name: /^Ready(?: |$)/}).click();
 await page.getByRole('button',{name: /^Start with bots(?: |$)/}).click();
 await expect(page.getByRole('heading',{name: /^Hokm table/})).toBeVisible();
});

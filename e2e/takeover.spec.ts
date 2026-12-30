import { expect, test, type Page } from '@playwright/test';
import { openHokm } from '../tests/open-hokm';
import type { AddressInfo } from 'node:net';
import { createHokmServer } from '../server/index';

let app: ReturnType<typeof createHokmServer>;
let url: string;
test.beforeAll(async () => {
 // This suite verifies takeover/rematch, not production animation durations.
 app = createHokmServer({ botDelayMs: 40, cardPauseMs: 40, trickPauseMs: 80 });
 await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
 url = 'http://127.0.0.1:' + (app.server.address() as AddressInfo).port;
});
test.afterAll(async () => { await app?.close(); });
async function enter(host: Page, guest: Page, hostName = 'Departing friend') {
 await openHokm(host, url); await host.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill(hostName);
 await host.getByRole('button', { name: /^Create room(?: |$)/ }).click();
 const code = (await host.getByRole('heading', { name: /^Room / }).innerText()).match(/\b([A-Z2-9]{6})\b/)![1];
 await openHokm(guest, url); await guest.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Remaining friend');
 await guest.getByRole('textbox', { name: /^Room code(?: |$)/ }).fill(code);
 await guest.getByRole('button', { name: /^Join room(?: |$)/ }).click();
 await guest.getByRole('button', { name: /^Ready(?: |$)/ }).click();
 await host.getByRole('button', { name: /^Ready(?: |$)/ }).click();
 await host.getByRole('button', { name: /^Start with bots(?: |$)/ }).click();
 await expect(guest.getByRole('heading', { name: /^Hokm table/ })).toBeVisible();
}
async function step(page: Page) {
 const trump = page.locator('button.trump-choice.suit--hearts:enabled');
 if (await trump.count()) { await trump.click(); return; }
 const next = page.getByRole('button', { name: /^Next hand/ });
 if (await next.isVisible() && await next.isEnabled()) { await next.click(); return; }
 const card = page.locator('button[data-card-id]:enabled').first();
 if (await card.count()) await card.click();
}

test('a second tab in one browser profile restores the same seat instead of joining as a new person', async ({ browser }) => {
 const context = await browser.newContext();
 try {
  const first = await context.newPage();
  await openHokm(first, url);
  await first.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('One browser');
  await first.getByRole('button', { name: /^Create room(?: |$)/ }).click();
  await expect(first.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
  expect(await context.cookies(url)).toContainEqual(expect.objectContaining({
   name: 'hokm-browser', httpOnly: true, sameSite: 'Strict', path: '/',
  }));

  const second = await context.newPage();
  await second.goto(url);

  await expect(second.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
  await expect(second.locator('.lobby-seat').filter({ hasText: 'One browser (you)' })).toHaveCount(1);
  await expect(second.locator('.lobby-seat--empty')).toHaveCount(3);
  await expect(first.getByRole('heading', { name: 'Seat opened elsewhere', exact: true })).toBeVisible();
  await first.getByRole('button', { name: 'فارسی', exact: true }).click();
  await expect(first.getByRole('heading', { name: 'صندلی در برگهٔ دیگری باز است' })).toBeVisible();
  await expect(first.getByRole('heading', { name: /Seat opened elsewhere/ })).toHaveCount(0);
 } finally { await context.close(); }
});

test('host leaves, a bot takes over, and the remaining human finishes and rematches', async ({ browser }) => {
 test.setTimeout(360000);
 const hostContext = await browser.newContext(); const guestContext = await browser.newContext();
 try {
  const host = await hostContext.newPage(); const guest = await guestContext.newPage();
  await enter(host, guest);
  host.once('dialog', async dialog => {
   expect(dialog.message()).toContain('A bot will take over your seat'); await dialog.accept();
  });
  await host.getByRole('button', { name: /^Leave room(?: |$)/ }).click();
  await expect(host.getByRole('button', { name: /^Create room(?: |$)/ })).toBeVisible();
  await expect(guest.getByText('Replaced \u2068Departing friend\u2069', { exact: true })).toBeVisible();
  await expect(guest.locator('.player strong').filter({ hasText: '(bot)' })).toHaveCount(3);
  await expect(async () => {
   await step(guest);
   await expect(guest.getByRole('heading', { name: /wins the match/ })).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 300000, intervals: [100] });
  await guest.getByRole('button', { name: /^Play again/ }).click();
  await expect(guest.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
  await expect(guest.locator('.lobby-seat--empty')).toHaveCount(3);
  await expect(guest.getByRole('button', { name: /^Start with bots(?: |$)/ })).toBeDisabled();
  await guest.getByRole('button', { name: /^Ready(?: |$)/ }).click();
  await guest.getByRole('button', { name: /^Start with bots(?: |$)/ }).click();
  await expect(guest.getByRole('heading', { name: /^Hokm table/ })).toBeVisible();
 } finally { await hostContext.close(); await guestContext.close(); }
});

test('a real two-minute disconnect expires into takeover and the old tab cannot reclaim its seat', async ({ browser }, testInfo) => {
 test.setTimeout(180000);
 test.skip(Boolean(testInfo.project.name) && testInfo.project.name !== 'desktop-chromium', 'Real timeout once; other projects cover the departure flow.');
 const hostContext = await browser.newContext(); const guestContext = await browser.newContext();
 try {
  const host = await hostContext.newPage(); const guest = await guestContext.newPage();
  await guest.setViewportSize({ width: 360, height: 800 });
  await enter(host, guest);
  // Closing the page preserves this context's storage in a captured token, but closes its real socket promptly.
  const credentials = await host.evaluate(() => sessionStorage.getItem('hokm.credentials'));
  await host.close();
  await expect(guest.getByText('Game paused while a player reconnects.', { exact: true })).toBeVisible();
  const hand = await guest.locator('button[data-card-id]').evaluateAll(cards => cards.map(card => card.getAttribute('data-card-id')));
  await expect(guest.locator('button[data-card-id]:enabled')).toHaveCount(0);
  await expect(guest.getByText('Replaced \u2068Departing friend\u2069', { exact: true })).toBeVisible({ timeout: 130000 });
  await expect(guest.getByText('Game paused while a player reconnects.', { exact: true })).toHaveCount(0);
  if (hand.length === 13) expect(await guest.locator('button[data-card-id]').evaluateAll(cards => cards.map(card => card.getAttribute('data-card-id')))).toEqual(hand);
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guest.screenshot({ path: testInfo.outputPath('takeover-mobile.png'), fullPage: true });
  const back = await hostContext.newPage();
  await back.addInitScript(value => sessionStorage.setItem('hokm.credentials', value!), credentials);
  await back.goto(url);
  await expect(back.getByRole('button', { name: /^Create room(?: |$)/ })).toBeVisible();
  await expect(back.getByText(/Session expired/)).toBeVisible();
  await expect(async () => { await step(guest); await expect(guest.getByText(/^Won by /)).toBeVisible({ timeout: 100 }); }).toPass({ timeout: 15000, intervals: [100] });
 } finally { await hostContext.close(); await guestContext.close(); }
});


test('replacement label fits its mobile seat with a maximum-length unbroken name', async ({ browser }, testInfo) => {
 const hostContext = await browser.newContext(); const guestContext = await browser.newContext();
 try {
  const host = await hostContext.newPage(); const guest = await guestContext.newPage();
  await guest.setViewportSize({ width: 360, height: 800 });
  await enter(host, guest, 'W'.repeat(24));
  host.once('dialog', dialog => dialog.accept());
  await host.getByRole('button', { name: /^Leave room(?: |$)/ }).click();
  const label = guest.getByText('Replaced \u2068' + 'W'.repeat(24) + '\u2069', { exact: true });
  await expect(label).toBeVisible();
  const geometry = await label.evaluate(el => {
   const tag = el.getBoundingClientRect(); const seat = el.closest('.player')!.getBoundingClientRect();
   return { tagLeft: tag.left, tagRight: tag.right, seatLeft: seat.left, seatRight: seat.right };
  });
  expect(geometry.tagLeft).toBeGreaterThanOrEqual(geometry.seatLeft);
  expect(geometry.tagRight).toBeLessThanOrEqual(geometry.seatRight);
  await guest.screenshot({ path: testInfo.outputPath('takeover-long-name.png'), fullPage: true });
 } finally { await hostContext.close(); await guestContext.close(); }
});

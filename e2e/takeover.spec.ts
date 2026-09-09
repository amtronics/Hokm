import { expect, test, type Page } from '@playwright/test';
import type { AddressInfo } from 'node:net';
import { createHokmServer } from '../server/index';

let app: ReturnType<typeof createHokmServer>;
let url: string;
test.beforeAll(async () => {
 app = createHokmServer({ botDelayMs: 40 });
 await new Promise<void>(resolve => app.server.listen(0, '127.0.0.1', resolve));
 url = 'http://127.0.0.1:' + (app.server.address() as AddressInfo).port;
});
test.afterAll(async () => { await app?.close(); });
async function enter(host: Page, guest: Page, hostName = 'Departing friend') {
 await host.goto(url); await host.getByRole('textbox', { name: 'Your name', exact: true }).fill(hostName);
 await host.getByRole('button', { name: 'Create room', exact: true }).click();
 const code = (await host.getByRole('heading', { name: /^Room / }).innerText()).replace('Room ', '');
 await guest.goto(url); await guest.getByRole('textbox', { name: 'Your name', exact: true }).fill('Remaining friend');
 await guest.getByRole('textbox', { name: 'Room code', exact: true }).fill(code);
 await guest.getByRole('button', { name: 'Join room', exact: true }).click();
 await guest.getByRole('button', { name: 'Ready', exact: true }).click();
 await host.getByRole('button', { name: 'Ready', exact: true }).click();
 await host.getByRole('button', { name: 'Start with bots', exact: true }).click();
 await expect(guest.getByRole('heading', { name: 'Hokm table', exact: true })).toBeVisible();
}
async function step(page: Page) {
 const trump = page.locator('button[aria-label="Choose hearts as trump"]:enabled');
 if (await trump.count()) { await trump.click(); return; }
 const next = page.getByRole('button', { name: 'Next hand', exact: true });
 if (await next.isVisible() && await next.isEnabled()) { await next.click(); return; }
 const card = page.locator('button[data-card-id]:enabled').first();
 if (await card.count()) await card.click();
}

test('a second tab in one browser profile restores the same seat instead of joining as a new person', async ({ browser }) => {
 const context = await browser.newContext();
 try {
  const first = await context.newPage();
  await first.goto(url);
  await first.getByRole('textbox', { name: 'Your name', exact: true }).fill('One browser');
  await first.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(first.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
  expect(await context.cookies(url)).toContainEqual(expect.objectContaining({
   name: 'hokm-browser', httpOnly: true, sameSite: 'Strict', path: '/',
  }));

  const second = await context.newPage();
  await second.goto(url);

  await expect(second.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
  await expect(second.locator('.seat').filter({ hasText: 'One browser (you)' })).toHaveCount(1);
  await expect(second.locator('.seat').filter({ hasText: 'Empty' })).toHaveCount(3);
  await expect(first.getByRole('heading', { name: 'Seat opened elsewhere', exact: true })).toBeVisible();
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
  await host.getByRole('button', { name: 'Leave room', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Create room', exact: true })).toBeVisible();
  await expect(guest.getByText('Replaced Departing friend', { exact: true })).toBeVisible();
  await expect(guest.locator('.player strong').filter({ hasText: '(bot)' })).toHaveCount(3);
  await expect(async () => {
   await step(guest);
   await expect(guest.getByRole('heading', { name: /wins the match/ })).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 300000, intervals: [100] });
  await guest.getByRole('button', { name: 'Play again', exact: true }).click();
  await expect(guest.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
  await expect(guest.locator('.seat').filter({ hasText: 'Empty' })).toHaveCount(3);
  await expect(guest.getByRole('button', { name: 'Start with bots', exact: true })).toBeDisabled();
  await guest.getByRole('button', { name: 'Ready', exact: true }).click();
  await guest.getByRole('button', { name: 'Start with bots', exact: true }).click();
  await expect(guest.getByRole('heading', { name: 'Hokm table', exact: true })).toBeVisible();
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
  await expect(guest.getByText('Replaced Departing friend', { exact: true })).toBeVisible({ timeout: 130000 });
  await expect(guest.getByText('Game paused while a player reconnects.', { exact: true })).toHaveCount(0);
  if (hand.length === 13) expect(await guest.locator('button[data-card-id]').evaluateAll(cards => cards.map(card => card.getAttribute('data-card-id')))).toEqual(hand);
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guest.screenshot({ path: testInfo.outputPath('takeover-mobile.png'), fullPage: true });
  const back = await hostContext.newPage();
  await back.addInitScript(value => sessionStorage.setItem('hokm.credentials', value!), credentials);
  await back.goto(url);
  await expect(back.getByRole('button', { name: 'Create room', exact: true })).toBeVisible();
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
  await host.getByRole('button', { name: 'Leave room', exact: true }).click();
  const label = guest.getByText('Replaced ' + 'W'.repeat(24), { exact: true });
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

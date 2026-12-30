import { expect, test, type Page } from '@playwright/test';
import { cardsInOrder, expectLanguage, switchTo } from '../tests/interface-language';

async function fitsScreen(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('the three games, Persian navigation and keyboard guide work at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  for (const game of ['Hokm', 'Pasur', 'Shelem']) {
    await expect(page.getByRole('button', { name: new RegExp('^Play ' + game) })).toBeVisible();
  }
  await fitsScreen(page);
  await expectLanguage(page.locator('.posters'), 'en');
  await switchTo(page, 'fa');
  await expectLanguage(page.locator('.posters'), 'fa');
  await expect(page.getByRole('link', { name: 'دربار', exact: true })).toBeVisible();
  await page.locator('.balance').click();
  await expectLanguage(page.getByRole('dialog'), 'fa');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'EN', exact: true })).toBeVisible();
  await expect(page.locator('[dir="rtl"]').first()).toBeVisible();
  await fitsScreen(page);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'راهنمای بازی پاسور' }).click();
  await expect(dialog.getByText(/۱۱/).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  const guide = page.getByRole('button', { name: 'How to play Pasur' });
  await guide.press('Enter');
  await expect(dialog.getByText(/11/).first()).toBeVisible();
  await dialog.getByRole('button', { name: /Shelem/ }).click();
  await expect(dialog).toContainText('165');
  await switchTo(page, 'fa');
  await expect(dialog).toContainText('۱۶۵');
  await expectLanguage(dialog, 'fa');
  await switchTo(page, 'en');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(guide).toBeFocused();
  await page.getByRole('button', { name: /^Play Hokm/ }).press('Enter');
  await expect(page.getByRole('textbox', { name: /Your name/ })).toBeVisible();
  await page.getByRole('button', { name: /Back to lobby/ }).click();
  await expect(page.getByRole('button', { name: /^Play Hokm/ })).toBeVisible();
});

test('a full Pasur deal records one result and restarting or leaving cannot double it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('darbar.club.v1', 'malformed'));
  await page.reload();
  await page.getByRole('button', { name: /^Play Pasur/ }).click();
  const hand = page.locator('.pasur .local-hand button.card');
  await expect(hand).toHaveCount(4);
  await fitsScreen(page);
  await page.getByRole('button', { name: /^Rules/ }).click();
  await expect(page.getByRole('dialog')).toContainText('11');
  const opening = await cardsInOrder(hand);
  await switchTo(page, 'fa');
  await expect(page.getByRole('dialog')).toContainText('۱۱');
  await expectLanguage(page.getByRole('dialog'), 'fa');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'کارت‌های شما' })).toBeVisible();
  await expect(hand.first()).toHaveAccessibleName(/^بازی با /);
  expect(await cardsInOrder(hand)).toEqual(opening);
  await expectLanguage(page.locator('.pasur'), 'fa');
  await fitsScreen(page);
  for (let i = 0; i < 24; i++) {
    await expect(hand.first()).toBeEnabled();
    await hand.first().click();
    const take = page.locator('.pasur-choices button').first();
    if (await take.isVisible()) {
      await expect(take).toHaveAccessibleName(/^برداشت/);
      await take.click();
    }
    if (i === 0) {
      await expect(hand.first()).toBeEnabled();
      await expect(page.locator('.pasur-recap')).toContainText('ربات');
      await expectLanguage(page.locator('.pasur'), 'fa');
    }
  }
  await expect(page.locator('.pasur .local-result')).toBeVisible();
  await expect(page.locator('.pasur-breakdown')).toContainText('مجموع');
  await expectLanguage(page.locator('.pasur'), 'fa');
  await fitsScreen(page);
  const readClub = () => page.evaluate(() => JSON.parse(localStorage.getItem('darbar.club.v1') ?? 'null'));
  await expect.poll(readClub).toMatchObject({ history: [{ game: 'pasur' }] });
  const finished = await readClub();
  await switchTo(page, 'en');
  await expect(page.locator('.pasur-breakdown')).toContainText('Total');
  await expectLanguage(page.locator('.pasur'), 'en');
  expect(await readClub()).toEqual(finished);
  const [you, bot] = finished.history[0].scores;
  expect(finished.chips).toBe(you > bot ? 1100 : 1000);
  await page.getByRole('button', { name: /^Play again/ }).click();
  await expect(hand).toHaveCount(4);
  await page.getByRole('button', { name: /^Leave/ }).click();
  await expect(page.getByRole('button', { name: /^Play Pasur/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'My games' }).click();
  await expect(page.getByRole('dialog')).toContainText('Pasur');
  await switchTo(page, 'fa');
  await expect(page.getByRole('dialog')).toContainText('پاسور');
  await expectLanguage(page.getByRole('dialog'), 'fa');
  expect(await readClub()).toEqual(finished);
});

test('a Shelem declarer can bid, bury, choose trump and lead from a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Play Shelem/ }).click();
  await expect(page.getByRole('button', { name: /Bid 100/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /^Pass/ })).toBeEnabled();
  await fitsScreen(page);
  const raise = page.getByRole('button', { name: /Raise by 5/ });
  for (let bid = 100; bid < 165; bid += 5) await raise.click();
  await expect(page.getByRole('button', { name: /Bid 165/ })).toBeEnabled();
  await switchTo(page, 'fa');
  await expectLanguage(page.locator('.sl-table'), 'fa');
  await page.getByRole('button', { name: 'خواندن ۱۶۵' }).click();
  const choices = page.locator('.sl-hand button.sl-choice');
  await expect(choices).toHaveCount(16);
  await fitsScreen(page);
  const bury = page.locator('.sl-bury button');
  await expect(bury).toHaveAccessibleName(/کنار گذاشتن.*۰ \/ ۴/);
  await expect(bury).toBeDisabled();
  for (let i = 0; i < 4; i++) await choices.nth(i).click();
  const selected = page.locator('.sl-choice[aria-pressed="true"]');
  await expect(selected).toHaveCount(4);
  const before = await cardsInOrder(selected);
  await expect(bury).toHaveAccessibleName(/کنار گذاشتن.*۴ \/ ۴/);
  await switchTo(page, 'en');
  expect(await cardsInOrder(selected)).toEqual(before);
  await expect(bury).toHaveAccessibleName(/^Bury.*4 \/ 4/);
  await bury.click();
  await switchTo(page, 'fa');
  await expect(page.locator('.sl-suits')).toContainText('گشنیز');
  await expectLanguage(page.locator('.sl-table'), 'fa');
  await switchTo(page, 'en');
  await page.locator('.sl-suits').getByRole('button', { name: /^clubs/i }).click();
  const hand = page.locator('.sl-hand button.card');
  await expect(hand).toHaveCount(12);
  await fitsScreen(page);
  const deal = await cardsInOrder(hand);
  await switchTo(page, 'fa');
  await expectLanguage(page.locator('.sl-table'), 'fa');
  expect(await cardsInOrder(hand)).toEqual(deal);
  await hand.first().press('Enter');
  await expect(hand).toHaveCount(11);
  await switchTo(page, 'en');
  await page.getByRole('button', { name: /^Lobby/ }).click();
  await expect(page.getByRole('button', { name: /^Play Shelem/ })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('darbar.club.v1'))).toBeNull();
});

test('a completed Shelem contract and its score stay intact across language changes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'Play one full deal in addition to the shared phone flow.');
  test.setTimeout(150000);
  await page.goto('/');
  await page.getByRole('button', { name: /^Play Shelem/ }).click();
  await page.getByRole('button', { name: /^Rules/ }).click();
  await switchTo(page, 'fa');
  await expectLanguage(page.getByRole('dialog'), 'fa');
  await page.keyboard.press('Escape');
  const raise = page.getByRole('button', { name: '۵ تا بیشتر' });
  for (let bid = 100; bid < 165; bid += 5) await raise.click();
  await page.getByRole('button', { name: 'خواندن ۱۶۵' }).click();
  const choices = page.locator('.sl-hand .sl-choice');
  for (let i = 0; i < 4; i++) await choices.nth(i).click();
  await page.locator('.sl-bury button').click();
  await page.locator('.sl-suits button').first().click();
  for (let remaining = 12; remaining > 0; remaining--) {
    const cards = page.locator('.sl-hand button.card');
    await expect(cards).toHaveCount(remaining);
    await page.locator('.sl-hand button.card:enabled').first().click();
  }
  const result = page.locator('.sl-result');
  await expect(result).toContainText('از ۱۶۵');
  await expectLanguage(page.locator('.sl-table'), 'fa');
  const readClub = () => page.evaluate(() => JSON.parse(localStorage.getItem('darbar.club.v1') ?? 'null'));
  const finished = await readClub();
  expect(finished).toMatchObject({ history: [{ game: 'shelem' }] });
  await switchTo(page, 'en');
  await expect(result).toContainText(/of 165 · Contract (made|missed)/);
  await expectLanguage(page.locator('.sl-table'), 'en');
  expect(await readClub()).toEqual(finished);
});

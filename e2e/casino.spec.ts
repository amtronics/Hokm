import { expect, test, type Page } from '@playwright/test';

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
  await page.getByRole('button', { name: 'فارسی' }).click();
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
  await page.keyboard.press('Escape');
  for (let i = 0; i < 24; i++) {
    await expect(hand.first()).toBeEnabled();
    await hand.first().click();
    const take = page.locator('.pasur-choices button').first();
    if (await take.isVisible()) await take.click();
  }
  await expect(page.locator('.pasur .local-result')).toBeVisible();
  await fitsScreen(page);
  const readClub = () => page.evaluate(() => JSON.parse(localStorage.getItem('darbar.club.v1') ?? 'null'));
  await expect.poll(readClub).toMatchObject({ history: [{ game: 'pasur' }] });
  const finished = await readClub();
  const [you, bot] = finished.history[0].scores;
  expect(finished.chips).toBe(you > bot ? 1100 : 1000);
  await page.getByRole('button', { name: /^Play again/ }).click();
  await expect(hand).toHaveCount(4);
  await page.getByRole('button', { name: /^Leave/ }).click();
  await expect(page.getByRole('button', { name: /^Play Pasur/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'My games' }).click();
  await expect(page.getByRole('dialog')).toContainText('Pasur');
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
  await page.getByRole('button', { name: /Bid 165/ }).click();
  const choices = page.locator('.sl-hand button.sl-choice');
  await expect(choices).toHaveCount(16);
  await fitsScreen(page);
  const bury = page.getByRole('button', { name: /^Bury/ });
  await expect(bury).toBeDisabled();
  for (let i = 0; i < 4; i++) await choices.nth(i).click();
  await bury.click();
  await page.locator('.sl-suits').getByRole('button', { name: /^clubs/i }).click();
  const hand = page.locator('.sl-hand button.card');
  await expect(hand).toHaveCount(12);
  await fitsScreen(page);
  await hand.first().press('Enter');
  await expect(hand).toHaveCount(11);
  await page.getByRole('button', { name: /^Lobby/ }).click();
  await expect(page.getByRole('button', { name: /^Play Shelem/ })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('darbar.club.v1'))).toBeNull();
});

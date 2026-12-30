import { expect, test } from '@playwright/test';
import { openHokm } from '../tests/open-hokm';

test('the bilingual guide opens by keyboard and returns focus without losing entry details', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/?room=ABC234');
  const name = page.getByRole('textbox', { name: /Your name/ });
  await expect(page.locator('#name-hint')).toBeVisible();
  await name.fill('Amin');
  await expect(page.getByRole('button', { name: /^Join room / })).toBeEnabled();
  await expect(page.getByRole('button', { name: /^Join room / })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('mobile-invite.png'), fullPage: true });
  const guide = page.getByRole('button', { name: /How to play.*راهنمای بازی/ });
  await guide.press('Enter');
  const dialog = page.getByRole('dialog', { name: /How to play.*راهنمای بازی/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('listitem')).toHaveCount(5);
  await page.keyboard.press('Escape');
  await expect(guide).toBeFocused();
  await expect(name).toHaveValue('Amin');
  await expect(page.getByRole('textbox', { name: /Room code/ })).toHaveValue('ABC234');
  await name.press('Enter');
  await expect(page.locator('.notice--error')).toContainText('Room not found.');
});

test('English and Persian controls stay readable through home, lobby and game', async ({ page }, testInfo) => {
  await openHokm(page);
  await expect(page).toHaveTitle('Darbar · Persian Card Club | دربار');
  await expect(page.getByRole('textbox', { name: /Your name.*نام شما/ })).toBeVisible();
  for (const width of [320, 360, 600, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await expect(page.getByRole('button', { name: /^Refresh / })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('bilingual-home.png'), fullPage: true });
  await page.getByRole('link', { name: /Public tables.*میزهای عمومی/ }).press('Enter');
  await expect(page.getByRole('heading', { name: /Available public tables/ })).toBeFocused();
  await page.getByRole('textbox', { name: /Your name/ }).fill('امین Test');
  await page.getByRole('textbox', { name: /Room code/ }).fill('۱۲۳۴۵۶');
  await expect(page.getByRole('textbox', { name: /Room code/ })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: /^Join room / })).toBeDisabled();
  await expect(page.locator('#room-code-hint')).toContainText('حروف انگلیسی');
  await page.getByRole('textbox', { name: /Room code/ }).fill('ZZZZZZ');
  await page.getByRole('button', { name: /^Join room / }).click();
  const notice = page.locator('.notice--error').filter({ hasText: 'Room not found.' });
  await expect(notice).toBeVisible();
  const languageRows = await notice.locator('bdi').evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  }));
  expect(languageRows[1].top).toBeGreaterThanOrEqual(languageRows[0].bottom);
  await page.getByRole('button', { name: /Create room.*ساخت اتاق/ }).click();
  await expect(page.getByRole('heading', { name: /Choose a seat.*انتخاب صندلی/ })).toBeVisible();
  await expect(page.locator('.lobby-seat--self strong bdi[dir="auto"]')).toHaveText('امین Test');
  for (const width of [320, 360, 600, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const seats = await page.locator('.lobby-seat').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height, overflow: element.scrollWidth > element.clientWidth + 1 };
    }));
    expect(seats.every(seat => seat.width >= 44 && seat.height >= 44 && !seat.overflow)).toBe(true);
  }
  await page.setViewportSize({ width: 360, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('bilingual-lobby.png'), fullPage: true });
  await page.getByRole('button', { name: /^Copy code / }).click();
  await expect(page.locator('.shell--lobby .status-region .notice')).toBeInViewport();
  await expect(page.locator('.ready-count')).toContainText('0 / 1');
  await page.getByRole('button', { name: /^Ready / }).click();
  await expect(page.locator('.ready-count')).toContainText('1 / 1');
  await expect(page.locator('.lobby-seat--self')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: /Start with bots.*شروع با ربات‌ها/ }).click();
  await expect(page.getByRole('heading', { name: /Hokm table.*میز حکم/ })).toBeVisible();
  await expect(page.locator('.hand .persian')).not.toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('bilingual-game.png'), fullPage: true });
});

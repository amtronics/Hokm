import { expect, test, type Page } from '@playwright/test';
import { openHokm } from '../tests/open-hokm';
import { cardsInOrder, expectLanguage, switchTo } from '../tests/interface-language';

async function checkWidths(page: Page, seats = false) {
  for (const width of [320, 360, 600, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // WebKit can acknowledge a viewport change before it has reflowed the document.
    await expect.poll(() => page.evaluate(expectedWidth => {
      const viewportWidth = window.innerWidth;
      const documentWidth = document.documentElement.scrollWidth;
      if (viewportWidth === expectedWidth && documentWidth <= expectedWidth) return 'fits';
      return { expectedWidth, viewportWidth, documentWidth };
    }, width), { message: 'Waiting for the document to fit a ' + width + 'px viewport' }).toBe('fits');
    if (seats) {
      const sizes = await page.locator('.lobby-seat').evaluateAll(elements => elements.map(element => {
        const rect = element.getBoundingClientRect();
        return { width: rect.width, height: rect.height, overflow: element.scrollWidth > element.clientWidth + 1 };
      }));
      expect(sizes).toHaveLength(4);
      expect(sizes.every(seat => seat.width >= 44 && seat.height >= 44 && !seat.overflow)).toBe(true);
    }
  }
}

test('an invite preserves entry details and keyboard focus when switching in the guide', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/?room=ABC234');
  const name = page.getByRole('textbox', { name: 'Your name' });
  await expect(page.locator('#name-hint')).toBeVisible();
  await name.fill('Amin');
  const join = page.getByRole('button', { name: 'Join room', exact: true });
  await expect(join).toBeEnabled();
  await expect(join).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('mobile-invite.png'), fullPage: true });
  const guide = page.getByRole('button', { name: 'How to play', exact: true });
  await guide.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('How to play');
  await expect(dialog.getByRole('listitem')).toHaveCount(5);
  await expectLanguage(dialog, 'en');
  await switchTo(page, 'fa');
  await expect(dialog).toHaveAccessibleName('راهنمای بازی');
  await expect(dialog.getByRole('listitem')).toHaveCount(5);
  await expectLanguage(dialog, 'fa');
  await switchTo(page, 'en');
  await page.keyboard.press('Escape');
  await expect(guide).toBeFocused();
  await expect(name).toHaveValue('Amin');
  await expect(page.getByRole('textbox', { name: 'Room code' })).toHaveValue('ABC234');
  await name.press('Enter');
  await expect(page.locator('.notice--error')).toContainText('Room not found.');
  await switchTo(page, 'fa');
  await expect(page.locator('.notice--error')).toContainText('اتاق پیدا نشد.');
  await expectLanguage(page.locator('.notice--error'), 'fa');
  await expect(page.getByRole('textbox', { name: 'نام شما' })).toHaveValue('Amin');
  await expect(page.getByRole('textbox', { name: 'کد اتاق' })).toHaveValue('ABC234');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
  await expect(page).toHaveTitle('دربار · باشگاه بازی‌های ورق ایرانی');
  await expect(page.getByRole('textbox', { name: 'کد اتاق' })).toHaveValue('ABC234');
  await expect(page.getByRole('textbox', { name: 'نام شما' })).toHaveAttribute('placeholder', 'نام مستعار');
  await switchTo(page, 'en');
  await page.reload();
  await expect(name).toBeVisible();
});

test('storage denial keeps a session language across the club and games', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await page.goto('/');
  await switchTo(page, 'fa');
  await page.getByRole('button', { name: /^بازی پاسور/ }).click();
  await expect(page.getByRole('heading', { name: 'پاسور' })).toBeVisible();
  await expectLanguage(page.locator('.pasur'), 'fa');
  await page.getByRole('button', { name: 'خروج' }).click();
  await page.getByRole('button', { name: /^بازی حکم/ }).click();
  await expect(page.getByRole('textbox', { name: 'نام شما' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Play Hokm/ })).toBeVisible();
});

test('switching preserves form state, seat, readiness and the live Hokm hand', async ({ page }, testInfo) => {
  await openHokm(page);
  await expect(page).toHaveTitle('Darbar · Persian Card Club');
  const name = page.getByRole('textbox', { name: 'Your name' });
  await expect(name).toBeVisible();
  await checkWidths(page);
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('bilingual-home.png'), fullPage: true });
  await page.getByRole('link', { name: /^Public tables/ }).press('Enter');
  await expect(page.getByRole('heading', { name: /Available public tables/ })).toBeFocused();
  await name.fill('امین Test');
  const code = page.getByRole('textbox', { name: 'Room code' });
  await code.fill('۱۲۳۴۵۶');
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  const join = page.getByRole('button', { name: 'Join room', exact: true });
  await expect(join).toBeDisabled();
  await expect(page.locator('#room-code-hint')).toContainText('English letters');
  await switchTo(page, 'fa');
  await checkWidths(page);
  await expect(page.getByRole('textbox', { name: 'کد اتاق' })).toHaveValue('۱۲۳۴۵۶');
  await expect(page.locator('#room-code-hint')).toContainText('حروف انگلیسی');
  await expectLanguage(page.locator('.entry-forms'), 'fa', ['ABC234']);
  await switchTo(page, 'en');
  await code.fill('ZZZZZZ');
  await join.click();
  const notice = page.locator('.notice--error').filter({ hasText: 'Room not found.' });
  await expect(notice).toBeVisible();
  await expect(notice.locator('bdi')).toHaveCount(1);
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose a seat' })).toBeVisible();
  const room = page.locator('.room-header h1 .labeled-value-content');
  const roomCode = await room.innerText();
  expect(roomCode).toMatch(/^[A-Z2-9]{6}$/);
  const self = page.locator('.lobby-seat--self');
  await expect(self.locator('strong bdi[dir="auto"]')).toHaveText('امین Test');
  await checkWidths(page, true);
  await page.setViewportSize({ width: 360, height: 900 });
  await page.getByRole('button', { name: 'Copy code', exact: true }).click();
  await expect(page.locator('.shell--lobby .status-region .notice')).toBeInViewport();
  await expect(page.locator('.ready-count')).toContainText('0 / 1');
  await page.getByRole('button', { name: 'Ready', exact: true }).click();
  await expect(page.locator('.ready-count')).toContainText('1 / 1');
  await expect(self).toHaveAttribute('data-ready', 'true');
  await switchTo(page, 'fa');
  await expect(page.getByRole('heading', { name: 'انتخاب صندلی' })).toBeVisible();
  await expect(room).toHaveText(roomCode);
  await expect(self).toHaveAttribute('data-ready', 'true');
  await expect(self.locator('strong bdi[dir="auto"]')).toHaveText('امین Test');
  await expect(page.locator('.ready-count')).toContainText('۱ / ۱');
  await expectLanguage(page.locator('.shell--lobby'), 'fa', [roomCode, 'امین Test']);
  await checkWidths(page, true);
  await page.setViewportSize({ width: 360, height: 900 });
  await page.screenshot({ path: testInfo.outputPath('bilingual-lobby.png'), fullPage: true });
  await page.getByRole('button', { name: 'شروع با ربات‌ها', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'میز حکم', exact: true })).toBeVisible();
  const cards = page.locator('.hand button[data-card-id]');
  const trump = page.locator('.trump-choice:enabled').first();
  await page.locator('.trump-choice:enabled, .hand button.card:enabled').first().waitFor();
  if (await trump.isVisible()) await trump.click();
  await expect(page.locator('.hand button.card:enabled').first()).toBeVisible();
  await expect(cards).toHaveCount(13);
  const hand = await cardsInOrder(cards);
  await expect(cards.first()).toHaveAccessibleName(/^بازی با /);
  await expect(page.locator('.player strong').filter({ hasText: '(ربات)' })).toHaveCount(3);
  await expectLanguage(page.locator('.shell--table'), 'fa', [roomCode, 'امین Test']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('bilingual-game.png'), fullPage: true });
  await switchTo(page, 'en');
  await expect(page.getByRole('heading', { name: 'Hokm table', exact: true })).toBeVisible();
  await expect(cards.first()).toHaveAccessibleName(/^Play /);
  expect(await cardsInOrder(cards)).toEqual(hand);
  await expect(page.locator('.room-context')).toContainText(roomCode);
  await expect(page.locator('.player strong').filter({ hasText: '(bot)' })).toHaveCount(3);
  await expectLanguage(page.locator('.shell--table'), 'en', ['امین Test', 'ا']);
  await page.locator('.hand button.card:enabled').first().click();
  await expect(cards).toHaveCount(12);
});

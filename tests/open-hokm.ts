import type { Page } from '@playwright/test';

/** Fresh visitors choose a game. Invitations and returning seats go directly to Hokm. */
export async function openHokm(page: Page, url = '/') {
  await page.goto(url);
  await page.getByRole('button', { name: /^Play Hokm/ }).click();
}

import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';

function independentContext(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
  return browser.newContext({ ...testInfo.project.use, baseURL: 'http://localhost:5173' });
}

async function createPublicTable(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  return (await page.getByRole('heading', { name: /^Room / }).innerText()).replace('Room ', '');
}

async function joinPublicTable(page: Page, name: string, code: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill(name);
  await expect(page.getByRole('button', { name: new RegExp(`Join public table ${code}`) })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`Join public table ${code}`) }).click();
  await expect(page.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
}

function publicTableCode(page: Page, code: string) {
  return page.getByText(`Room ${code}`, { exact: true });
}

test('visitors discover a public table while private tables stay unlisted but accept invite links', async ({ browser }, testInfo) => {
  const publicHostContext = await independentContext(browser, testInfo);
  const privateHostContext = await independentContext(browser, testInfo);
  const visitorContext = await independentContext(browser, testInfo);
  const inviteeContext = await independentContext(browser, testInfo);
  const publicHost = await publicHostContext.newPage();
  const privateHost = await privateHostContext.newPage();
  const visitor = await visitorContext.newPage();
  const invitee = await inviteeContext.newPage();
  try {
    await publicHost.goto('/');
    await publicHost.getByRole('textbox', { name: 'Your name', exact: true }).fill('Public Host');
    await publicHost.getByRole('button', { name: 'Create room', exact: true }).click();
    const publicCode = (await publicHost.getByRole('heading', { name: /^Room / }).innerText()).replace('Room ', '');

    await privateHost.goto('/');
    await privateHost.getByRole('textbox', { name: 'Your name', exact: true }).fill('Private Host');
    await privateHost.getByRole('radio', { name: 'Private', exact: true }).check();
    await privateHost.getByRole('button', { name: 'Create room', exact: true }).click();
    const privateCode = (await privateHost.getByRole('heading', { name: /^Room / }).innerText()).replace('Room ', '');

    await visitor.goto('/');
    await expect(publicTableCode(visitor, publicCode)).toBeVisible();
    await expect(publicTableCode(visitor, privateCode)).toHaveCount(0);
    await visitor.getByRole('textbox', { name: 'Your name', exact: true }).fill('Visitor');
    await visitor.getByRole('button', { name: new RegExp(`Join public table ${publicCode}`) }).click();
    await expect(visitor.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();

    await invitee.goto(`/?room=${privateCode.toLowerCase()}`);
    await expect(invitee.getByText(`Join room ${privateCode}`, { exact: true })).toBeVisible();
    await invitee.getByRole('textbox', { name: 'Your name', exact: true }).fill('Invitee');
    await invitee.getByRole('button', { name: 'Join room', exact: true }).click();
    await expect(invitee.getByText('Private room', { exact: true })).toBeVisible();
    expect(new URL(invitee.url()).search).toBe('');
  } finally {
    await Promise.all([publicHostContext.close(), privateHostContext.close(), visitorContext.close(), inviteeContext.close()]);
  }
});

test('only one visitor claims the final public seat and full tables leave discovery', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'This capacity race runs once in desktop Chromium.');
  const hostContext = await independentContext(browser, testInfo);
  const guestContexts = await Promise.all(Array.from({ length: 5 }, () => independentContext(browser, testInfo)));
  try {
    const host = await hostContext.newPage();
    const [firstGuest, secondGuest, firstContender, secondContender, watcher] = await Promise.all(
      guestContexts.map((context) => context.newPage()),
    );
    const code = await createPublicTable(host, 'Capacity Host');

    await watcher.goto('/');
    await expect(publicTableCode(watcher, code)).toBeVisible();
    await joinPublicTable(firstGuest, 'First guest', code);
    await joinPublicTable(secondGuest, 'Second guest', code);
    await expect(watcher.getByText('3 of 4 seats', { exact: true })).toBeVisible();

    await Promise.all([
      firstContender.goto('/'),
      secondContender.goto('/'),
    ]);
    await Promise.all([
      firstContender.getByRole('textbox', { name: 'Your name', exact: true }).fill('First contender'),
      secondContender.getByRole('textbox', { name: 'Your name', exact: true }).fill('Second contender'),
    ]);
    const finalSeatButtons = [firstContender, secondContender].map((page) =>
      page.getByRole('button', { name: new RegExp(`Join public table ${code}`) }),
    );
    await Promise.all(finalSeatButtons.map((button) => expect(button).toBeVisible()));
    const finalSeatHandles = await Promise.all(finalSeatButtons.map((button) => button.elementHandle()));
    for (const button of finalSeatHandles) expect(button).not.toBeNull();
    await Promise.all(finalSeatHandles.map((button) => button!.click({ force: true, noWaitAfter: true })));

    const contenderSeats = [firstContender, secondContender].map((page) =>
      page.getByRole('heading', { name: 'Choose a seat', exact: true }),
    );
    await expect.poll(async () => {
      const visible = await Promise.all(contenderSeats.map((seat) => seat.isVisible()));
      return visible.filter(Boolean).length;
    }).toBe(1);
    const firstWon = await contenderSeats[0].isVisible();
    const winner = firstWon ? firstContender : secondContender;
    const loser = firstWon ? secondContender : firstContender;
    await expect(winner.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
    await expect(loser.getByRole('heading', { name: 'Hokm', exact: true })).toBeVisible();
    await expect(loser.locator('.notice--error')).toContainText(/full/i);
    await expect(publicTableCode(watcher, code)).toHaveCount(0);
  } finally {
    await Promise.all([hostContext.close(), ...guestContexts.map((context) => context.close())]);
  }
});

test('discovery reports a reconnecting public guest until that guest restores their session', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'This reconnect flow runs once in desktop Chromium.');
  const hostContext = await independentContext(browser, testInfo);
  const guestContext = await independentContext(browser, testInfo);
  const watcherContext = await independentContext(browser, testInfo);
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    const watcher = await watcherContext.newPage();
    const code = await createPublicTable(host, 'Reconnect Host');

    await watcher.goto('/');
    await expect(publicTableCode(watcher, code)).toBeVisible();
    await joinPublicTable(guest, 'Reconnect Guest', code);
    await expect(watcher.getByText('2 of 4 seats', { exact: true })).toBeVisible();

    const credentials = await guest.evaluate(() => sessionStorage.getItem('hokm.credentials'));
    expect(credentials).not.toBeNull();
    await guest.close();
    await expect(watcher.getByText('1 reconnecting', { exact: true })).toBeVisible();

    const restoredGuest = await guestContext.newPage();
    // sessionStorage belongs to a top-level page, so restore this same guest session before App mounts.
    await restoredGuest.addInitScript((storedCredentials) => {
      sessionStorage.setItem('hokm.credentials', storedCredentials);
    }, credentials!);
    await restoredGuest.goto('/');
    await expect(restoredGuest.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
    await expect(watcher.getByText('1 reconnecting', { exact: true })).toHaveCount(0);
  } finally {
    await Promise.all([hostContext.close(), guestContext.close(), watcherContext.close()]);
  }
});

test('public-table controls fit the 360px mobile layout', async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'android-chromium', 'This assertion uses the 360px Chromium mobile project.');
  const hostContext = await independentContext(browser, testInfo);
  try {
    const host = await hostContext.newPage();
    await createPublicTable(host, 'Mobile Host');

    await page.goto('/');
    await expect(page.locator('.public-table button')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.locator('.public-table button').evaluateAll((buttons) => buttons.every((button) => {
      const rect = button.getBoundingClientRect();
      return rect.width >= 44 && rect.height >= 44;
    }))).toBe(true);
  } finally {
    await hostContext.close();
  }
});

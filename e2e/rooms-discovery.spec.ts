import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { openHokm } from '../tests/open-hokm';
import { io as connectSocket, type Socket } from 'socket.io-client';
import { randomUUID } from 'node:crypto';

async function issueBrowserCookie(): Promise<string> {
  const response = await fetch(`http://127.0.0.1:3001/socket.io/?EIO=4&transport=polling&t=${randomUUID()}`);
  await response.text();
  const cookie = response.headers.get('set-cookie')?.match(/hokm-browser=[a-f0-9]{64}\.[a-f0-9]{64}/)?.[0];
  if (!cookie) throw new Error('Socket.IO handshake did not issue a browser cookie.');
  return cookie;
}

async function connectedSocket(): Promise<Socket> {
  const socket = connectSocket('http://127.0.0.1:3001', {
    transports: ['websocket'], forceNew: true, extraHeaders: { Cookie: await issueBrowserCookie() },
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function socketReply(socket: Socket, event: 'create' | 'join', input: object): Promise<any> {
  return new Promise((resolve) => socket.emit(event, input, resolve));
}

async function createSocketTable(name: string): Promise<{ socket: Socket; code: string }> {
  const socket = await connectedSocket();
  const reply = await socketReply(socket, 'create', { name, visibility: 'public' });
  if (!reply.ok) throw new Error(reply.error);
  return { socket, code: reply.state.code };
}

function independentContext(browser: Browser, testInfo: TestInfo): Promise<BrowserContext> {
  return browser.newContext({ ...testInfo.project.use, baseURL: 'http://localhost:5173' });
}

async function createPublicTable(page: Page, name: string): Promise<string> {
  await openHokm(page);
  await page.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill(name);
  await page.getByRole('button', { name: /^Create room(?: |$)/ }).click();
  return (await page.getByRole('heading', { name: /^Room / }).innerText()).match(/\b([A-Z2-9]{6})\b/)![1];
}

async function joinPublicTable(page: Page, name: string, code: string): Promise<void> {
  await openHokm(page);
  await page.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill(name);
  const row = publicTableRow(page, code);
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: new RegExp(`Join public table ${code}`) }).click();
  await expect(page.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
}

function publicTableRow(page: Page, code: string) {
  return page.locator('.public-table').filter({ has: page.getByText(code, { exact: true }) });
}

test('public-table search batches results and keeps live server ordering', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'This high-volume discovery flow runs once in desktop Chromium.');
  test.setTimeout(120000);
  const batchPrefix = `Batch ${randomUUID().slice(0, 8)}`;
  const hosts = await Promise.all(Array.from({ length: 41 }, (_, index) => createSocketTable(`${batchPrefix} Host ${index + 1}`)));
  let guest: Socket | null = null;
  try {
    await openHokm(page);
    const rows = page.locator('.public-table');
    const search = page.getByRole('searchbox', { name: /^Search tables(?: |$)/ });
    await search.fill(batchPrefix);
    await expect(rows).toHaveCount(20);
    await expect(page.locator('.public-table-count .labeled-value-content')).toHaveText('20 / 41');

    await page.getByRole('button', { name: /^Show more(?: |$)/ }).click();
    await expect(rows).toHaveCount(40);
    await expect(page.locator('.public-table-count .labeled-value-content')).toHaveText('40 / 41');

    await search.fill(batchPrefix.toLowerCase());
    await expect(rows).toHaveCount(20);
    const visibleCodes = await rows.locator('.public-table-details .labeled-value-content').allTextContents();
    const hiddenTable = hosts.find(({ code }) => !visibleCodes.includes(code));
    expect(hiddenTable).toBeDefined();

    guest = await connectedSocket();
    const joinReply = await socketReply(guest, 'join', { name: 'Ordering Guest', code: hiddenTable!.code });
    expect(joinReply.ok).toBe(true);
    await expect(rows.first().getByText(hiddenTable!.code, { exact: true })).toBeVisible();
    await expect(rows).toHaveCount(20);
  } finally {
    guest?.disconnect();
    hosts.forEach(({ socket }) => socket.disconnect());
  }
});

async function pauseOutgoingJoin(page: Page) {
  const queuedJoins: Array<() => void> = [];
  let routed = false;
  await page.routeWebSocket('**/socket.io/**', (client) => {
    const server = client.connectToServer();
    routed = true;
    client.onMessage((message) => {
      const packet = typeof message === 'string' ? message : message.toString();
      if (/^42\d*\["join",/.test(packet)) {
        queuedJoins.push(() => server.send(message));
      } else {
        server.send(message);
      }
    });
  });
  return {
    waitUntilRouted: () => expect.poll(() => routed).toBe(true),
    waitUntilQueued: () => expect.poll(() => queuedJoins.length).toBe(1),
    release: async () => {
      expect(queuedJoins).toHaveLength(1);
      queuedJoins.shift()!();
    },
  };
}

async function expectUsableTargets(locator: ReturnType<Page['locator']>) {
  expect(await locator.evaluateAll((elements) => elements.every((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44;
  }))).toBe(true);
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
    await openHokm(publicHost);
    await publicHost.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Public Host');
    await publicHost.getByRole('button', { name: /^Create room(?: |$)/ }).click();
    const publicCode = (await publicHost.getByRole('heading', { name: /^Room / }).innerText()).match(/\b([A-Z2-9]{6})\b/)![1];

    await openHokm(privateHost);
    await privateHost.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Private Host');
    await privateHost.getByRole('radio', { name: /^Private(?: |$)/ }).check();
    await privateHost.getByRole('button', { name: /^Create room(?: |$)/ }).click();
    const privateCode = (await privateHost.getByRole('heading', { name: /^Room / }).innerText()).match(/\b([A-Z2-9]{6})\b/)![1];

    await openHokm(visitor);
    await expect(publicTableRow(visitor, publicCode)).toBeVisible();
    await expect(publicTableRow(visitor, privateCode)).toHaveCount(0);
    await visitor.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Visitor');
    await visitor.getByRole('button', { name: new RegExp(`Join public table ${publicCode}`) }).click();
    await expect(visitor.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();

    await invitee.goto(`/?room=${privateCode.toLowerCase()}`);
    await expect(invitee.getByRole('textbox', { name: /^Room code(?: |$)/ })).toHaveValue(privateCode);
    await invitee.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Invitee');
    await invitee.getByRole('button', { name: /^Join room(?: |$)/ }).click();
    await expect(invitee.getByText('Private room', { exact: true })).toBeVisible();
    expect(new URL(invitee.url()).search).toBe('');
    await invitee.getByRole('button', { name: /^Leave room(?: |$)/ }).click();
    await expect(invitee.getByRole('heading', { name: /^Hokm(?: |$)/ })).toBeVisible();
    await expect(invitee.getByRole('textbox', { name: /^Room code(?: |$)/ })).toHaveValue('');
    await expect(invitee.getByRole('button', { name: /^Join room(?: |$)/ })).toBeDisabled();

    // A failed invitation stays editable until membership is acquired.
    await privateHost.getByRole('button', { name: /^Leave room(?: |$)/ }).click();
    await expect(privateHost.getByRole('heading', { name: /^Hokm(?: |$)/ })).toBeVisible();
    await invitee.goto(`/?room=${privateCode}`);
    await invitee.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Invitee');
    await invitee.getByRole('button', { name: /^Join room(?: |$)/ }).click();
    await expect(invitee.locator('.notice--error')).toContainText(/not found/i);
    await expect(invitee.getByRole('textbox', { name: /^Room code(?: |$)/ })).toHaveValue(privateCode);
    expect(new URL(invitee.url()).searchParams.get('room')).toBe(privateCode);
  } finally {
    await Promise.all([publicHostContext.close(), privateHostContext.close(), visitorContext.close(), inviteeContext.close()]);
  }
});

test('a public-table entry error is revealed at the bottom of the seat card', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'android-chromium', 'The narrow-screen flow verifies that no manual scroll is needed.');
  const hostContext = await independentContext(browser, testInfo);
  const guestContext = await independentContext(browser, testInfo);
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  try {
    const code = await createPublicTable(host, 'Duplicate Host');
    await openHokm(guest);
    await expect(publicTableRow(guest, code)).toBeVisible();
    await guest.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('duplicate host');

    await publicTableRow(guest, code).getByRole('button', { name: new RegExp(`Join public table ${code}`) }).click();

    const status = guest.locator('.entry-forms .status-region');
    await expect(status).toContainText('That name is already in use at this table.');
    await expect(status).toBeInViewport();
    await expect(status).toBeFocused();
  } finally {
    await Promise.all([hostContext.close(), guestContext.close()]);
  }
});

test('keyboard users select private visibility, create a room and join it by code', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'This keyboard entry flow runs once in desktop Chromium.');
  const hostContext = await independentContext(browser, testInfo);
  const guestContext = await independentContext(browser, testInfo);
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    await openHokm(host);
    await host.getByRole('textbox', { name: /^Your name(?: |$)/ }).focus();
    await host.keyboard.type('Keyboard Host');
    await host.getByRole('radio', { name: /^Private(?: |$)/ }).focus();
    await host.keyboard.press('Space');
    await expect(host.getByRole('radio', { name: /^Private(?: |$)/ })).toBeChecked();
    await expect(host.getByRole('button', { name: /^Create room(?: |$)/ })).toBeEnabled();
    await host.getByRole('button', { name: /^Create room(?: |$)/ }).focus();
    await host.keyboard.press('Enter');
    const code = (await host.getByRole('heading', { name: /^Room / }).innerText()).match(/\b([A-Z2-9]{6})\b/)![1];

    await openHokm(guest);
    await guest.getByRole('textbox', { name: /^Your name(?: |$)/ }).focus();
    await guest.keyboard.type('Keyboard Guest');
    await guest.getByRole('textbox', { name: /^Room code(?: |$)/ }).focus();
    await guest.keyboard.type(code);
    await expect(guest.getByRole('button', { name: /^Join room(?: |$)/ })).toBeEnabled();
    await guest.getByRole('button', { name: /^Join room(?: |$)/ }).focus();
    await guest.keyboard.press('Enter');
    await expect(guest.getByText('Private room', { exact: true })).toBeVisible();
    await expect(guest.getByRole('heading', { name: new RegExp(`^Room .*${code}$`) })).toBeVisible();
  } finally {
    await Promise.all([hostContext.close(), guestContext.close()]);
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

    await openHokm(watcher);
    const watcherRow = publicTableRow(watcher, code);
    await expect(watcherRow).toBeVisible();
    await joinPublicTable(firstGuest, 'First guest', code);
    await joinPublicTable(secondGuest, 'Second guest', code);
    await expect(watcherRow.getByText('3 / 4', { exact: true })).toBeVisible();

    const [firstJoinBoundary, secondJoinBoundary] = await Promise.all([
      pauseOutgoingJoin(firstContender),
      pauseOutgoingJoin(secondContender),
    ]);

    await Promise.all([
      openHokm(firstContender),
      openHokm(secondContender),
    ]);
    await Promise.all([firstJoinBoundary.waitUntilRouted(), secondJoinBoundary.waitUntilRouted()]);
    await Promise.all([
      firstContender.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('First contender'),
      secondContender.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Second contender'),
    ]);
    const finalSeatButtons = [firstContender, secondContender].map((page) =>
      publicTableRow(page, code).getByRole('button', { name: new RegExp(`Join public table ${code}`) }),
    );
    await Promise.all(finalSeatButtons.map((button) => expect(button).toBeVisible()));
    await Promise.all(finalSeatButtons.map((button) => button.click()));
    await Promise.all([firstJoinBoundary.waitUntilQueued(), secondJoinBoundary.waitUntilQueued()]);
    await Promise.all([firstJoinBoundary.release(), secondJoinBoundary.release()]);

    const contenderSeats = [firstContender, secondContender].map((page) =>
      page.getByRole('heading', { name: /Choose a seat/ }),
    );
    await expect.poll(async () => {
      const visible = await Promise.all(contenderSeats.map((seat) => seat.isVisible()));
      return visible.filter(Boolean).length;
    }).toBe(1);
    const firstWon = await contenderSeats[0].isVisible();
    const winner = firstWon ? firstContender : secondContender;
    const loser = firstWon ? secondContender : firstContender;
    await expect(winner.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
    await expect(loser.getByRole('heading', { name: /^Hokm(?: |$)/ })).toBeVisible();
    await expect(loser.locator('.notice--error')).toContainText(/full/i);
    await expect(watcherRow).toHaveCount(0);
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

    await openHokm(watcher);
    const watcherRow = publicTableRow(watcher, code);
    await expect(watcherRow).toBeVisible();
    await joinPublicTable(guest, 'Reconnect Guest', code);
    await expect(watcherRow.getByText('2 / 4', { exact: true })).toBeVisible();
    const originalGuestSeat = await guest.getByRole('button', { name: /Reconnect Guest\u2069, your seat/ }).locator('.sr-only[id]').textContent();
    expect(originalGuestSeat).toMatch(/^Seat [1-4], \u2068Reconnect Guest\u2069, your seat$/);

    const credentials = await guest.evaluate(() => sessionStorage.getItem('hokm.credentials'));
    expect(credentials).not.toBeNull();
    await guest.close();
    await expect(watcherRow).toBeVisible();
    await expect(watcherRow.getByText('2 / 4', { exact: true })).toBeVisible();
    await expect(watcherRow.locator('.reconnecting-count .labeled-value-content')).toHaveText('1');

    const restoredGuest = await guestContext.newPage();
    // sessionStorage belongs to a top-level page, so restore this same guest session before App mounts.
    await restoredGuest.addInitScript((storedCredentials) => {
      sessionStorage.setItem('hokm.credentials', storedCredentials);
    }, credentials!);
    await restoredGuest.goto('/');
    await expect(restoredGuest.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
    await expect(restoredGuest.getByRole('heading', { name: new RegExp(`^Room .*${code}$`) })).toBeVisible();
    await expect(restoredGuest.getByRole('button', { name: originalGuestSeat! })).toBeDisabled();
    await expect(watcherRow).toBeVisible();
    await expect(watcherRow.getByText('2 / 4', { exact: true })).toBeVisible();
    await expect(watcherRow.locator('.reconnecting-count')).toHaveCount(0);
  } finally {
    await Promise.all([hostContext.close(), guestContext.close(), watcherContext.close()]);
  }
});

test('public-table controls fit the 360px mobile layout', async ({ browser, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'android-chromium', 'This assertion uses the 360px Chromium mobile project.');
  const hostContext = await independentContext(browser, testInfo);
  try {
    const host = await hostContext.newPage();
    const code = await createPublicTable(host, 'Mobile Host');

    await openHokm(page);
    const row = publicTableRow(page, code);
    const entryControls = page.locator('.entry-forms input:not([type="radio"]), .entry-forms form > button');
    await expect(entryControls).toHaveCount(4);
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: new RegExp(`Join public table ${code}`) })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectUsableTargets(entryControls);
    await expectUsableTargets(row.getByRole('button', { name: new RegExp(`Join public table ${code}`) }));
    await page.getByRole('textbox', { name: /^Your name(?: |$)/ }).fill('Mobile visitor');
    await row.getByRole('button', { name: new RegExp(`Join public table ${code}`) }).click();
    await expect(page.getByRole('heading', { name: /Choose a seat/ })).toBeVisible();
  } finally {
    await hostContext.close();
  }
});

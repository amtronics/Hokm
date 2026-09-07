import { expect, test, type Page } from '@playwright/test';

const ACK_DELAY_MS = 5_500;

async function delayedAcknowledgement(page: Page) {
  let armed = false;
  let delayedCount = 0;
  let routed = false;

  await page.routeWebSocket('**/socket.io/**', (client) => {
    const server = client.connectToServer();
    routed = true;
    server.onMessage((message) => {
      const packet = typeof message === 'string' ? message : message.toString();
      if (armed && delayedCount === 0 && packet.startsWith('43')) {
        delayedCount += 1;
        setTimeout(() => client.send(message), ACK_DELAY_MS);
      } else {
        client.send(message);
      }
    });
  });

  return {
    arm: () => { armed = true; },
    waitUntilRouted: async () => expect.poll(() => routed).toBe(true),
    waitUntilDelayed: async () => expect.poll(() => delayedCount).toBe(1),
  };
}

async function openHome(page: Page, delay: Awaited<ReturnType<typeof delayedAcknowledgement>>) {
  await page.goto('/');
  await delay.waitUntilRouted();
  await expect(page.getByRole('button', { name: 'Create room', exact: true })).toBeVisible();
}

test('ack recovery preserves late create credentials and reloads the room', async ({ page }) => {
  const delay = await delayedAcknowledgement(page);
  await openHome(page, delay);
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill('Delayed create');
  delay.arm();
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await delay.waitUntilDelayed();

  await expect(page.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('hokm.credentials'))).not.toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();
});

test('ack recovery reconciles a leave that completed before its delayed acknowledgement', async ({ page }) => {
  const delay = await delayedAcknowledgement(page);
  await openHome(page, delay);
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill('Delayed leave');
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Choose a seat', exact: true })).toBeVisible();

  delay.arm();
  await page.getByRole('button', { name: 'Leave room', exact: true }).click();
  await delay.waitUntilDelayed();

  await expect(page.getByText('Create a private four-player room or join friends with their six-character code.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('hokm.credentials'))).toBeNull();
});

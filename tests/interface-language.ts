import { expect, type Locator, type Page } from '@playwright/test';

export async function switchTo(page: Page, language: 'en' | 'fa') {
  const fa = language === 'fa';
  const dialog = page.getByRole('dialog');
  const scope = await dialog.isVisible() ? dialog : page;
  await scope.getByRole('button', { name: fa ? 'فارسی' : 'EN', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  await expect(page.locator('html')).toHaveAttribute('dir', fa ? 'rtl' : 'ltr');
  await expect(scope.getByRole('button', { name: fa ? 'EN' : 'فارسی', exact: true })).toBeVisible();
}

export function cardsInOrder(cards: Locator) {
  return cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-card-id')));
}

// Include screen-reader text and attributes. Names, room IDs and the switch destination are intentional exceptions.
export async function expectLanguage(container: Locator, language: 'en' | 'fa', preserve: string[] = []) {
  const text = await container.evaluate(root => {
    const words: string[] = [];
    for (const node of [root, ...root.querySelectorAll('*')]) {
      if (node.closest('[data-language-toggle], script, style')) continue;
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) words.push(child.textContent ?? '');
      }
      for (const key of ['aria-label', 'aria-description', 'placeholder', 'alt', 'title']) {
        if (node.hasAttribute(key)) words.push(node.getAttribute(key)!);
      }
    }
    return words.join('\n');
  });
  const labels = preserve.reduce((result, value) => result.replaceAll(value, ''), text);
  expect(labels).not.toMatch(language === 'fa' ? /[a-zA-Z0-9]/ : /[\u0600-\u06ff]/);
}

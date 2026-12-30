import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App, ConnectionStatus } from '../src/App';
import { Label, Message } from '../src/Label';
import { LanguageProvider } from '../src/Language';
import { Card } from '../src/Card';

function persian(child: ReactElement) {
  return renderToStaticMarkup(createElement(LanguageProvider, { initialLanguage: 'fa' }, child));
}

describe('selected interface language', () => {
  it.each([
    [10, '10', '10', '۱۰', '۱۰'],
    [11, 'Jack', 'J', 'سرباز', 'س'],
    [12, 'Queen', 'Q', 'بی‌بی', 'ب'],
    [13, 'King', 'K', 'شاه', 'ش'],
    [14, 'Ace', 'A', 'آس', 'آ'],
  ] as const)('localizes the accessible name and both corners for rank %i', (rank, en, mark, fa, faMark) => {
    const id = 'spades-' + rank;
    const card = createElement(Card, { card: { id, rank, suit: 'spades' } });
    const english = renderToStaticMarkup(card);
    const farsi = persian(card);
    expect(english).toContain('lang="en" dir="ltr">Play ' + en + ' of spades');
    expect(english).not.toContain('بازی با');
    expect(farsi).toContain('lang="fa" dir="rtl">بازی با ' + fa + ' پیک');
    expect(farsi).not.toContain('Play ');
    for (const [html, face] of [[english, mark], [farsi, faMark]]) {
      expect(html.split('class="card-rank">' + face + '</span>')).toHaveLength(3);
      expect(html).toContain('aria-labelledby=');
      expect(html).not.toContain('aria-label=');
      expect(html).toContain('data-card-id="' + id + '"');
    }
  });

  it('shows Persian entry controls and placeholders without English labels', () => {
    const html = renderToStaticMarkup(createElement(App, { initialGame: 'hokm', initialLanguage: 'fa' }));
    for (const translation of ['نام شما', 'ساخت اتاق', 'ورود به اتاق', 'کد اتاق', 'placeholder="نام مستعار"']) {
      expect(html).toContain(translation);
    }
    expect(html).not.toMatch(/Your name|Create room|Join room|Room code|Nickname/);
  });

  it('renders reconnect errors and recovery actions only in the selected language', () => {
    const status = createElement(ConnectionStatus, {
      error: 'Could not reach the server. Check your connection and retry.',
      notice: null, connection: 'disconnected', onRetry: () => undefined,
    });
    const en = renderToStaticMarkup(status);
    expect(en).toContain('Could not reach the server.');
    expect(en).toContain('Retry connection');
    expect(en).not.toContain('اتصال دوباره');
    const fa = persian(status);
    expect(fa).toContain('اتصال دوباره');
    expect(fa).toContain('دسترسی به سرور ممکن نشد');
    expect(fa).not.toMatch(/Could not reach|Retry connection/);
  });

  it('distinguishes a trick from a dealt hand in Persian', () => {
    const trick = persian(createElement(Label, { text: 'Previous trick' }));
    const hand = persian(createElement(Label, { text: 'Next hand' }));
    expect(trick).toContain('دور قبل');
    expect(hand).toContain('دست بعد');
    expect(trick).toContain('lang="fa" dir="rtl"');
  });

  it('translates nested restore errors and keeps the room code isolated', () => {
    const html = persian(createElement(Message, {
      text: 'Could not restore room ABC234: Session expired. Please join again.',
    }));
    expect(html).toContain('بازیابی اتاق ⁨ABC234⁩ ممکن نشد');
    expect(html).toContain('مهلت نشست تمام شده است. دوباره وارد شوید.');
    expect(html).not.toContain('Session expired');
  });

  it('escapes unknown server details in English and uses a Persian fallback even in nested errors', () => {
    const text = '<script>unexpected</script>';
    const message = createElement(Message, { text });
    const html = renderToStaticMarkup(message);
    expect(html).toContain('&lt;script&gt;unexpected&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    const nested = createElement(Message, { text: 'Could not restore room ABC234: ' + text });
    for (const output of [persian(message), persian(nested)]) {
      expect(output).toContain('انجام این کار ممکن نشد.');
      expect(output).not.toContain('unexpected');
    }
    expect(persian(nested)).toContain('⁨ABC234⁩');
  });

  it.each([
    ['Room code ABC234 copied.', 'کد اتاق ⁨ABC234⁩ کپی شد.'],
    ['Invite link for room ABC234 copied.', 'پیوند دعوت اتاق ⁨ABC234⁩ کپی شد.'],
    ['Could not copy automatically. Room code: ABC234', 'کپی خودکار ممکن نشد. کد اتاق: ⁨ABC234⁩'],
  ])('translates the dynamic feedback %s', (text, fa) => {
    const message = createElement(Message, { text });
    expect(renderToStaticMarkup(message)).toContain(text);
    expect(persian(message)).toContain(fa);
    expect(persian(message)).not.toContain(text);
  });
});

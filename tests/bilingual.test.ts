import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App, ConnectionStatus } from '../src/App';
import { Label, Message } from '../src/Label';
import { Card } from '../src/Card';

describe('bilingual interface', () => {
  it('keeps language metadata on the accessible card name', () => {
    const html = renderToStaticMarkup(createElement(Card, { card: { id: 'spades-14', rank: 14, suit: 'spades' } }));
    expect(html).toContain('lang="fa" dir="rtl">بازی با آس پیک');
    expect(html).toContain('aria-labelledby=');
    expect(html).not.toContain('aria-label=');
  });
  it('offers Persian text for the home entry controls', () => {
    const html = renderToStaticMarkup(createElement(App, { initialGame: 'hokm' }));
    for (const translation of ['نام شما', 'ساخت اتاق', 'ورود به اتاق', 'کد اتاق']) {
      expect(html).toContain(translation);
    }
  });

  it('renders reconnect errors and recovery actions in both languages', () => {
    const html = renderToStaticMarkup(createElement(ConnectionStatus, {
      error: 'Could not reach the server. Check your connection and retry.',
      notice: null, connection: 'disconnected', onRetry: () => undefined,
    }));
    expect(html).toContain('Could not reach the server.');
    expect(html).toContain('اتصال دوباره');
    expect(html).toContain('دسترسی به سرور ممکن نشد');
  });

  it('distinguishes a trick from a dealt hand in Persian', () => {
    const trick = renderToStaticMarkup(createElement(Label, { text: 'Previous trick' }));
    const hand = renderToStaticMarkup(createElement(Label, { text: 'Next hand' }));
    expect(trick).toContain('دور قبل');
    expect(hand).toContain('دست بعد');
    expect(trick).toContain('lang="fa" dir="rtl"');
  });

  it('translates nested restore errors and keeps the room code isolated', () => {
    const html = renderToStaticMarkup(createElement(Message, {
      text: 'Could not restore room ABC234: Session expired. Please join again.',
    }));
    expect(html).toContain('بازیابی اتاق ⁨ABC234⁩ ممکن نشد');
    expect(html).toContain('مهلت نشست تمام شده است. دوباره وارد شوید.');
  });

  it('preserves unexpected server details without interpreting them as markup', () => {
    const html = renderToStaticMarkup(createElement(Message, { text: '<script>unexpected</script>' }));
    expect(html).toContain('&lt;script&gt;unexpected&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });

  it.each([
    ['Room code ABC234 copied.', 'کد اتاق ⁨ABC234⁩ کپی شد.'],
    ['Invite link for room ABC234 copied.', 'پیوند دعوت اتاق ⁨ABC234⁩ کپی شد.'],
    ['Could not copy automatically. Room code: ABC234', 'کپی خودکار ممکن نشد. کد اتاق: ⁨ABC234⁩'],
  ])('translates the dynamic feedback %s', (text, fa) => {
    expect(renderToStaticMarkup(createElement(Message, { text }))).toContain(fa);
  });
});

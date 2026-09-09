import { describe, expect, it } from 'vitest';
import { Sessions } from '../server/sessions';

describe('browser-bound guest sessions', () => {
 it('allows only one live player session per browser and releases it on revoke', () => {
  const sessions = new Sessions();
  const first = sessions.issue('ABC234', 'socket-a', 'browser-a');

  expect(sessions.forBrowser('browser-a')).toBe(first);
  expect(() => sessions.issue('DEF567', 'socket-b', 'browser-a')).toThrow(/already has a seat/i);

  sessions.revoke(first);
  expect(sessions.forBrowser('browser-a')).toBeUndefined();
  expect(() => sessions.issue('DEF567', 'socket-b', 'browser-a')).not.toThrow();
 });
});

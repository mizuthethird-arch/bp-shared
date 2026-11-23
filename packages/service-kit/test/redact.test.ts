import { describe, expect, it } from 'vitest';
import { REDACTED_KEYS, redact } from '../src/redact.js';

describe('redact', () => {
  it.each(REDACTED_KEYS)('replaces the value of %s', (key) => {
    expect(redact({ [key]: 'secret-value' })).toEqual({ [key]: '[REDACTED]' });
  });

  it.each(['refreshToken', 'refresh_token', 'Pin_Code', 'session-cookie', 'Authorization'])(
    'replaces the value of %s whatever its case or separator',
    (key) => {
      expect(redact({ [key]: 'secret-value' })[key]).toBe('[REDACTED]');
    },
  );

  it('keeps keys that only contain a secret word inside another word', () => {
    const data = { pinned: 'yes', sessionId: 's1', duration: '15m', encoded: 'x' };
    expect(redact(data)).toEqual(data);
  });

  it('returns a new object and leaves the input alone', () => {
    const input = { token: 'abc', reason: 'invalid_credentials' };
    const output = redact(input);
    expect(input.token).toBe('abc');
    expect(output).toEqual({ token: '[REDACTED]', reason: 'invalid_credentials' });
  });
});

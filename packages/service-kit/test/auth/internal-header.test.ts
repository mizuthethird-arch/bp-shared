import { describe, expect, it } from 'vitest';
import { signInternalHeader, verifyInternalHeader } from '../../src/auth/internal-header.js';

const KEY = 'k'.repeat(32);
const identity = { userId: 'user-1', venueId: 'venue-1', role: 'waiter', permissions: ['orders.view'] };

describe('T015.04 verifyInternalHeader', () => {
  it('returns the identity when the signature matches', () => {
    const header = signInternalHeader(identity, 'req-1', KEY);
    expect(verifyInternalHeader(header, 'req-1', KEY)).toEqual(identity);
  });

  it.each([
    ['a missing header', undefined, 'req-1', KEY],
    ['an empty header', '', 'req-1', KEY],
    ['a header without a dot', 'abc', 'req-1', KEY],
    ['a different request id', signInternalHeader(identity, 'req-1', KEY), 'req-2', KEY],
    ['a different key', signInternalHeader(identity, 'req-1', 'z'.repeat(32)), 'req-1', KEY],
    ['a signature of another length', `${signInternalHeader(identity, 'req-1', KEY)}aa`, 'req-1', KEY],
  ])('returns null for %s', (_name, header, requestId, key) => {
    expect(verifyInternalHeader(header, requestId, key)).toBeNull();
  });

  it('returns null when the identity was changed after signing', () => {
    const [, signature] = signInternalHeader(identity, 'req-1', KEY).split('.');
    const forged = Buffer.from(JSON.stringify({ ...identity, role: 'owner' })).toString('base64url');
    expect(verifyInternalHeader(`${forged}.${signature}`, 'req-1', KEY)).toBeNull();
  });

  it('returns null when the signed payload is not a valid identity', () => {
    const header = signInternalHeader({ nope: true } as never, 'req-1', KEY);
    expect(verifyInternalHeader(header, 'req-1', KEY)).toBeNull();
  });
});

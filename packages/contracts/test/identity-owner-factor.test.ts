import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  const?: string;
  enum?: string[];
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
};
type Response = { $ref?: string; description?: string; content?: Record<string, { schema?: unknown }> };
type Operation = { 'x-access': string; 'x-skeleton'?: boolean; responses: Record<string, Response> };
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema>; responses: Record<string, Response> };
};

const identity = loadYaml('openapi/identity.yaml') as unknown as Spec;
const { schemas, responses } = identity.components;
const SECOND_FACTOR = '/staff/auth/second-factor';

function answerOf(method: string, path: string, status: string): Response | undefined {
  const answer = identity.paths[path]?.[method]?.responses[status];
  return answer?.$ref ? responses[answer.$ref.split('/').at(-1) ?? ''] : answer;
}

const schemaOf = (method: string, path: string, status: string) =>
  JSON.stringify(answerOf(method, path, status)?.content?.['application/json']?.schema);

describe('the second step of an owner', () => {
  it.each([
    ['get', SECOND_FACTOR, ['200', '401']],
    ['post', SECOND_FACTOR, ['200', '400', '401', '403', '429']],
    ['post', `${SECOND_FACTOR}/totp`, ['200', '401', '403', '409']],
    ['post', `${SECOND_FACTOR}/totp/confirm`, ['200', '400', '401', '403', '409', '429']],
    ['post', `${SECOND_FACTOR}/passkey/options`, ['200', '401', '403', '409']],
    ['post', `${SECOND_FACTOR}/passkey`, ['200', '400', '401', '403', '409']],
  ])('%s %s is ready, public and says how it answers', (method, path, statuses) => {
    const operation = identity.paths[path]?.[method];
    expect(operation?.['x-access']).toBe('pub');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(expect.arrayContaining(statuses));
  });

  it('answers like the sign-in and the enrolment it stands for', () => {
    expect(schemaOf('post', SECOND_FACTOR, '200')).toContain('StaffSessionResponse');
    expect(schemaOf('post', `${SECOND_FACTOR}/totp`, '200')).toContain('TotpEnrolment');
    for (const path of ['/totp/confirm', '/passkey']) {
      const schema = schemaOf('post', `${SECOND_FACTOR}${path}`, '200');
      expect(schema).toContain('StaffSessionResponse');
      expect(schema).toContain('RecoveryCodes');
    }
  });

  it('has the error with the step and the methods', () => {
    const error = schemas['SecondFactorRequiredError']?.properties?.['error'];
    expect(error?.required).toEqual(expect.arrayContaining(['code', 'step', 'methods']));
    expect(error?.properties?.['code']?.const).toBe('second_factor_required');
    expect(error?.properties?.['step']?.enum).toEqual(['setup', 'verify']);
    expect(error?.properties?.['methods']?.items?.enum).toEqual(['totp', 'passkey', 'recovery_code']);
  });

  it.each(['/staff/auth/login', '/staff/auth/magic-link/verify', '/auth/google'])(
    'is asked for by %s with a 403',
    (path) => {
      expect(schemaOf('post', path, '403')).toContain('SecondFactorRequiredError');
    },
  );

  it.each([
    ['post', '/me/mfa/totp/disable'],
    ['delete', '/me/passkeys/{id}'],
  ])('%s %s says that the last factor stays', (method, path) => {
    expect(answerOf(method, path, '409')?.description).toContain('last_factor');
  });
});

/** Words that never leave a service: a key that holds one of them has its value replaced. */
export const REDACTED_KEYS = ['password', 'pin', 'token', 'code', 'cookie', 'authorization'];

const words = (key: string): string[] =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[_\-\s]+/);

/**
 * Returns a copy of the details where the value of every key that has a secret word in its name
 * (password, pin, token, code, cookie, authorization; in any case, snake_case, kebab-case or camelCase)
 * is replaced by [REDACTED].
 */
export function redact(details: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(details).map(([key, value]) => [
      key,
      words(key).some((word) => REDACTED_KEYS.includes(word)) ? '[REDACTED]' : value,
    ]),
  );
}

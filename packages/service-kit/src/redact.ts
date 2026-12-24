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

const REDACTED = '[REDACTED]';
const SECRET_WORDS = ['password', 'pin', 'token', 'cookie', 'authorization', 'csrf', 'identity', 'signature', 'secret'];
const SECRET_NAMES = ['code', 'x-api-key', 'x-forwarded-for', 'x-real-ip'];

const SECRET_PATH = /(\/(?:qr|share|share-links|data-exports)\/)[^/?#\s"']+/g;
const SECRET_QUERY = /([?&](?:[\w-]*token|code|csrf|signature)=)[^&#\s"']+/gi;
const BEARER = /(Bearer )[\w.~+/=-]+/gi;

const isSecret = (name: unknown): boolean =>
  typeof name === 'string' &&
  (SECRET_NAMES.includes(name.toLowerCase()) || words(name).some((word) => SECRET_WORDS.includes(word)));

const scrubText = (text: string): string =>
  text
    .replace(SECRET_PATH, `$1${REDACTED}`)
    .replace(SECRET_QUERY, `$1${REDACTED}`)
    .replace(BEARER, `$1${REDACTED}`);

/**
 * Returns a copy of a log line without secrets, at any depth: the values of secret fields and headers, the item
 * after a secret name in a list (rawHeaders), and the tokens in URLs and messages.
 */
export function scrub(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.map((item, index) => (isSecret(value[index - 1]) ? REDACTED : scrub(item)));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, isSecret(key) && item !== null ? REDACTED : scrub(item)]),
  );
}

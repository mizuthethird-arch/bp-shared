import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadConfig } from '../src/config.js';

const valid = {
  SERVICE_NAME: 'bp-ordering',
  DB_HOST: 'db',
  DB_NAME: 'ordering',
  DB_USER: 'ordering',
  DB_PASSWORD: 'super-secret-password',
  RABBITMQ_URL: 'amqp://guest:guest@rabbit:5672',
};

describe('loadConfig', () => {
  it('reads the common variables and applies defaults', () => {
    const config = loadConfig({}, valid);
    expect(config).toMatchObject({
      SERVICE_NAME: 'bp-ordering',
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      DB_HOST: 'db',
      DB_PORT: 3306,
      DB_CONNECTION_LIMIT: 10,
      RABBITMQ_URL: 'amqp://guest:guest@rabbit:5672',
    });
  });

  it('coerces numbers from strings', () => {
    const config = loadConfig({}, { ...valid, PORT: '8080', DB_PORT: '3307' });
    expect(config.PORT).toBe(8080);
    expect(config.DB_PORT).toBe(3307);
  });

  it('adds the service own variables', () => {
    const config = loadConfig({ PANEL_URL: z.url() }, { ...valid, PANEL_URL: 'http://panel.local' });
    expect(config.PANEL_URL).toBe('http://panel.local');
  });

  it('lists only variable names when a value is missing', () => {
    const { DB_HOST: _omit, ...rest } = valid;
    expect(() => loadConfig({}, rest)).toThrow('Invalid environment configuration: DB_HOST');
  });

  it('never puts a value in the error message', () => {
    const source = { ...valid, PORT: 'not-a-port', DB_PASSWORD: '', RABBITMQ_URL: 'not a url secret' };
    let message = '';
    try {
      loadConfig({}, source);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toContain('PORT');
    expect(message).toContain('DB_PASSWORD');
    expect(message).toContain('RABBITMQ_URL');
    expect(message).not.toContain('not-a-port');
    expect(message).not.toContain('secret');
  });

  it('rejects a port outside 1-65535', () => {
    expect(() => loadConfig({}, { ...valid, PORT: '70000' })).toThrow('PORT');
  });

  it('reads process.env when no source is given', () => {
    expect(() => loadConfig()).toThrow('Invalid environment configuration');
  });
});

describe('loadConfig with <VAR>_FILE', () => {
  let dir = '';
  const secretFile = (name: string, content: string) => {
    const path = join(dir, name);
    writeFileSync(path, content);
    return path;
  };
  const { DB_PASSWORD: _omit, ...withoutPassword } = valid;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'kit-config-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reads DB_PASSWORD from DB_PASSWORD_FILE and drops a trailing newline', () => {
    const config = loadConfig({}, { ...withoutPassword, DB_PASSWORD_FILE: secretFile('db', 'from-file\n') });
    expect(config.DB_PASSWORD).toBe('from-file');
  });

  it('reads the service own variables from files too', () => {
    const config = loadConfig(
      { JWT_ACTIVE_KID: z.string() },
      { ...valid, JWT_ACTIVE_KID_FILE: secretFile('kid', 'kid-1') },
    );
    expect(config.JWT_ACTIVE_KID).toBe('kid-1');
  });

  it('reports only the variable name when the file cannot be read', () => {
    const source = { ...withoutPassword, DB_PASSWORD_FILE: join(dir, 'missing') };
    expect(() => loadConfig({}, source)).toThrow('Invalid environment configuration: DB_PASSWORD_FILE (unreadable)');
    expect(() => loadConfig({}, source)).not.toThrow(dir);
  });

  it('rejects a variable set both directly and by file', () => {
    expect(() => loadConfig({}, { ...valid, DB_PASSWORD_FILE: secretFile('db', 'x') })).toThrow(
      'DB_PASSWORD (set twice)',
    );
  });
});

describe('T037 TRUST_PROXY', () => {
  it('defaults to one hop', () => {
    expect(loadConfig({}, valid).TRUST_PROXY).toBe(1);
  });

  it('reads a hop count', () => {
    expect(loadConfig({}, { ...valid, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
  });

  it('reads a list of addresses and CIDR ranges', () => {
    expect(loadConfig({}, { ...valid, TRUST_PROXY: '10.0.0.0/8, 172.18.0.5,::1' }).TRUST_PROXY).toEqual([
      '10.0.0.0/8',
      '172.18.0.5',
      '::1',
    ]);
  });

  it.each(['', 'caddy', '10.0.0.0/33', '10.0.0.1/x', '::1/129', '10.0.0.0/8/1'])('rejects %j', (value) => {
    expect(() => loadConfig({}, { ...valid, TRUST_PROXY: value })).toThrow('TRUST_PROXY');
  });
});

import { describe, expect, it } from 'vitest';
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

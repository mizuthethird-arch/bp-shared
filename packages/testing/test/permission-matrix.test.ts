import { createAuth, createService, createLogger } from '@barpraza/service-kit';
import type { Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkPermissionMatrix, permissionCases, routesMissingFromContract, startTestJwks, type TestJwks } from '../src/index.js';

let jwks: TestJwks;

beforeAll(async () => {
  jwks = await startTestJwks();
});
afterAll(() => jwks.close());

function opsApp(options: { leakAuditLog?: boolean } = {}): Express {
  const auth = createAuth({ jwksUrl: `${jwks.url}/jwks`, issuer: jwks.issuer });
  return createService({
    serviceName: 'ops-test',
    ping: () => Promise.resolve(true),
    logger: createLogger('silent'),
    routes: (app) => {
      const ok = (_req: unknown, res: { json: (body: unknown) => void }) => res.json({});
      app.get('/api/v1/audit-log', ...(options.leakAuditLog ? [] : [auth.requireStaff('audit.view')]), ok);
      app.get('/api/v1/feature-flags', auth.requireStaff(), ok);
      app.patch('/api/v1/feature-flags/:key', auth.requireStaff('settings.manage'), ok);
      app.get('/api/v1/jobs', auth.requireStaff('settings.manage'), ok);
      app.post('/api/v1/jobs/close-business-day', auth.requireStaff('settings.manage'), ok);
      app.post('/api/v1/ops/exports', auth.requireService('exports.write'), ok);
      app.get('/api/v1/ops/exports/:id', auth.requireStaff('reports.view'), ok);
      app.post('/api/v1/share-links', auth.requireStaff('stock.manage'), ok);
      app.post('/internal/jobs/close-business-day', auth.requireService('jobs.run'), ok);
      app.post('/internal/job-runs', auth.requireService('jobs.run'), ok);
      app.get('/internal/feature-flags', auth.requireService('flags.read'), ok);
      app.get('/api/v1/approvals', auth.requireStaff('audit.view'), ok);
      app.post('/api/v1/approvals', auth.requireStaff('orders.take'), ok);
      app.post('/api/v1/approvals/:id/decide', auth.requireStaff('orders.take'), ok);
      app.post('/api/v1/sync', auth.requireStaff('console.status'), ok);
    },
  });
}

describe('permissionCases', () => {
  it('lists every caller each built ops route must reject, skipping pub and skeleton routes', () => {
    const cases = permissionCases('ops').map((c) => `${c.method} ${c.url} ${c.caller} ${c.statuses.join('|')}`);
    expect(cases).toEqual([
      'GET /api/v1/audit-log anonymous 401',
      'GET /api/v1/audit-log customer 401',
      'GET /api/v1/audit-log staff-without-permission 403',
      'GET /api/v1/feature-flags anonymous 401',
      'PATCH /api/v1/feature-flags/x anonymous 401',
      'PATCH /api/v1/feature-flags/x customer 401',
      'PATCH /api/v1/feature-flags/x staff-without-permission 403',
      'GET /api/v1/jobs anonymous 401',
      'GET /api/v1/jobs customer 401',
      'GET /api/v1/jobs staff-without-permission 403',
      'POST /api/v1/jobs/close-business-day anonymous 401',
      'POST /api/v1/jobs/close-business-day customer 401',
      'POST /api/v1/jobs/close-business-day staff-without-permission 403',
      'POST /api/v1/ops/exports anonymous 401',
      'POST /api/v1/ops/exports staff 401|403',
      'POST /api/v1/ops/exports service-without-scope 403',
      'GET /api/v1/ops/exports/x anonymous 401',
      'GET /api/v1/ops/exports/x customer 401',
      'GET /api/v1/ops/exports/x staff-without-permission 403',
      'POST /api/v1/share-links anonymous 401',
      'POST /api/v1/share-links customer 401',
      'POST /api/v1/share-links staff-without-permission 403',
      'POST /internal/jobs/close-business-day anonymous 401',
      'POST /internal/jobs/close-business-day staff 401|403',
      'POST /internal/jobs/close-business-day service-without-scope 403',
      'POST /internal/job-runs anonymous 401',
      'POST /internal/job-runs staff 401|403',
      'POST /internal/job-runs service-without-scope 403',
      'GET /internal/feature-flags anonymous 401',
      'GET /internal/feature-flags staff 401|403',
      'GET /internal/feature-flags service-without-scope 403',
      'GET /api/v1/approvals anonymous 401',
      'GET /api/v1/approvals customer 401',
      'GET /api/v1/approvals staff-without-permission 403',
      'POST /api/v1/approvals anonymous 401',
      'POST /api/v1/approvals customer 401',
      'POST /api/v1/approvals staff-without-permission 403',
      'POST /api/v1/approvals/x/decide anonymous 401',
      'POST /api/v1/approvals/x/decide customer 401',
      'POST /api/v1/approvals/x/decide staff-without-permission 403',
      'POST /api/v1/sync anonymous 401',
      'POST /api/v1/sync customer 401',
      'POST /api/v1/sync staff-without-permission 403',
    ]);
  });

  it('expects an unsigned webhook call to be refused', () => {
    expect(permissionCases('channels', { includeSkeletons: true }).filter((c) => c.access === 'hook')[0]).toMatchObject({
      caller: 'anonymous',
      statuses: [401],
    });
  });

  it('fails for a service with no contract', () => {
    expect(() => permissionCases('nope')).toThrow('no OpenAPI contract for service nope');
  });
});

describe('checkPermissionMatrix', () => {
  it('finds no gap when every route uses the guard its contract asks for', async () => {
    expect(await checkPermissionMatrix(opsApp(), 'ops', jwks)).toEqual([]);
  });

  it('reports each caller a route lets through', async () => {
    expect(await checkPermissionMatrix(opsApp({ leakAuditLog: true }), 'ops', jwks)).toEqual([
      'GET /api/v1/audit-log anonymous: expected 401, got 200',
      'GET /api/v1/audit-log customer: expected 401, got 200',
      'GET /api/v1/audit-log staff-without-permission: expected 403, got 200',
    ]);
  });
});

describe('routesMissingFromContract', () => {
  it('finds nothing when every route is in the contract', () => {
    expect(routesMissingFromContract(opsApp(), 'ops')).toEqual([]);
  });

  it('lists a route the contract does not declare', () => {
    const app = opsApp();
    app.delete('/api/v1/audit-log/:id', (_req, res) => res.json({}));
    expect(routesMissingFromContract(app, 'ops')).toEqual(['DELETE /api/v1/audit-log/:id']);
  });

  it('skips the health routes every service gets from service-kit', () => {
    const app = createService({
      serviceName: 'payments-test',
      ping: () => Promise.resolve(true),
      logger: createLogger('silent'),
      routes: () => undefined,
    });
    expect(routesMissingFromContract(app, 'payments')).toEqual([]);
  });
});

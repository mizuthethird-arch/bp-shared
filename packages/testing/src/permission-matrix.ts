import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadSpec } from './contracts.js';
import type { TestJwks } from './fixtures.js';

export type Caller = 'anonymous' | 'customer' | 'staff' | 'staff-without-permission' | 'service-without-scope';

export interface PermissionCase {
  method: string;
  url: string;
  access: string;
  caller: Caller;
  /** Statuses that count as refused. */
  statuses: number[];
}

function rejectedCallers(access: string): { caller: Caller; statuses: number[] }[] {
  if (access === 'auth' || access === 'hook') return [{ caller: 'anonymous', statuses: [401] }];
  if (access === 'sys') {
    return [
      { caller: 'anonymous', statuses: [401] },
      { caller: 'staff', statuses: [401, 403] },
      { caller: 'service-without-scope', statuses: [403] },
    ];
  }
  if (access.startsWith('admin:')) {
    return [
      { caller: 'anonymous', statuses: [401] },
      { caller: 'customer', statuses: [401] },
      { caller: 'staff-without-permission', statuses: [403] },
    ];
  }
  return [];
}

function toUrl(path: string): string {
  const url = path.replace(/\{[^}]+\}/g, 'x');
  return url.startsWith('/internal/') ? url : `/api/v1${url}`;
}

/**
 * Every caller the contract of a service says each route must refuse, read from its x-access field.
 * Skeleton routes are left out unless asked, since they are not built yet.
 */
export function permissionCases(service: string, options: { includeSkeletons?: boolean } = {}): PermissionCase[] {
  const spec = loadSpec(service);
  return Object.entries(spec.paths).flatMap(([path, operations]) =>
    Object.entries(operations)
      .filter(([, operation]) => options.includeSkeletons || !operation['x-skeleton'])
      .flatMap(([method, operation]) =>
        rejectedCallers(operation['x-access']).map((rejected) => ({
          method: method.toUpperCase(),
          url: toUrl(path),
          access: operation['x-access'],
          ...rejected,
        })),
      ),
  );
}

async function headersFor(caller: Caller, jwks: TestJwks): Promise<Record<string, string>> {
  if (caller === 'customer') return { cookie: `bp_customer=${await jwks.signCustomerToken()}` };
  if (caller === 'staff' || caller === 'staff-without-permission') {
    return { cookie: `bp_staff=${await jwks.signStaffToken({ role: 'floor', perms: [] })}` };
  }
  if (caller === 'service-without-scope') {
    return { authorization: `Bearer ${await jwks.signServiceToken({ sub: 'matrix', scope: 'none' })}` };
  }
  return {};
}

/** Calls every case of permissionCases against the app and returns one line per caller that was not refused as expected. */
export async function checkPermissionMatrix(app: RequestListener, service: string, jwks: TestJwks): Promise<string[]> {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const gaps: string[] = [];
  try {
    for (const item of permissionCases(service)) {
      const res = await fetch(`${base}${item.url}`, {
        method: item.method,
        headers: { 'content-type': 'application/json', ...(await headersFor(item.caller, jwks)) },
        body: item.method === 'GET' ? null : '{}',
      });
      if (!item.statuses.includes(res.status)) {
        gaps.push(`${item.method} ${item.url} ${item.caller}: expected ${item.statuses.join(' or ')}, got ${String(res.status)}`);
      }
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  return gaps;
}

interface RouterLayer {
  route?: { path: string | string[]; methods: Record<string, boolean> };
}

const SERVICE_KIT_ROUTES = new Set(['GET /healthz', 'GET /readyz', 'GET /api/health-check']);

const shape = (url: string) => url.replace(/\{[^}]+\}|:[^/]+/g, '{}');

/** Lists every route the app registers that the service contract does not declare, as "METHOD /path". */
export function routesMissingFromContract(app: { router: { stack: RouterLayer[] } }, service: string): string[] {
  const spec = loadSpec(service);
  const declared = new Set(
    Object.entries(spec.paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method.toUpperCase()} ${toUrl(shape(path))}`),
    ),
  );
  const declaredAsIs = new Set(
    Object.entries(spec.paths).flatMap(([path, operations]) =>
      Object.keys(operations).map((method) => `${method.toUpperCase()} ${shape(path)}`),
    ),
  );
  return app.router.stack.flatMap(({ route }) =>
    route === undefined
      ? []
      : [route.path]
          .flat()
          .flatMap((path) => Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${path}`))
          .filter((key) => !SERVICE_KIT_ROUTES.has(key))
          .filter((key) => {
            const [method, path] = key.split(' ');
            const shaped = `${String(method)} ${shape(String(path))}`;
            return !declared.has(shaped) && !declaredAsIs.has(shaped);
          }),
  );
}

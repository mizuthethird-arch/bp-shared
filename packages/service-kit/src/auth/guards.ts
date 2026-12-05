import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../errors.js';
import type { CustomerIdentity, ServiceIdentity, StaffIdentity } from './identity.js';
import { verifyInternalHeader } from './internal-header.js';
import { createTokenVerifier } from './jwks.js';
import type { PermissionCache } from './permission-cache.js';
import { createServiceTokenClient } from './service-token.js';
import type { SessionDenylist } from './session-denylist.js';

export interface AuthOptions {
  jwksUrl: string;
  issuer: string;
  clockSkewSeconds?: number;
  /** Shared secret with the gateway (GATEWAY_INTERNAL_KEY). Needed only for verifyInternalHeader. */
  gatewayKey?: string;
  permissionCache?: PermissionCache;
  /** Identity base URL and this service's client credentials. Needed only for getServiceToken. */
  identityUrl?: string;
  clientId?: string;
  clientSecret?: string;
  staffCookie?: string;
  customerCookie?: string;
  /** Revoked sessions. With it, their staff and customer tokens are refused at once. */
  denylist?: Pick<SessionDenylist, 'has'>;
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [cookieName, ...value] = part.trim().split('=');
    if (cookieName === name) return value.join('=');
  }
  return undefined;
}

function readBearer(req: Request): string | undefined {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  return scheme === 'Bearer' ? token : undefined;
}

const notSignedIn = () => new AppError('session_expired', 'Session expired');

/**
 * Builds the route guards of one service. Staff and customer tokens come from their own cookies,
 * service tokens from the bearer header. Each guard verifies the JWT itself and never trusts the gateway header alone.
 */
export function createAuth(options: AuthOptions) {
  const verifier = createTokenVerifier(options);
  const tokenClient =
    options.identityUrl && options.clientId && options.clientSecret
      ? createServiceTokenClient({ identityUrl: options.identityUrl, clientId: options.clientId, clientSecret: options.clientSecret })
      : undefined;

  async function refuseRevoked(sessionId: unknown): Promise<void> {
    if (typeof sessionId === 'string' && (await options.denylist?.has(sessionId))) throw notSignedIn();
  }

  async function staffIdentity(req: Request): Promise<StaffIdentity> {
    const token = readCookie(req, options.staffCookie ?? 'bp_staff');
    if (!token) throw notSignedIn();
    const claims = await verifier.verify(token, 'staff');
    await refuseRevoked(claims['sid']);
    const { sub, venue_id: venueId, role, permissions } = claims;
    const validPermissions = Array.isArray(permissions) && permissions.every((p) => typeof p === 'string');
    if (!sub || typeof venueId !== 'string' || typeof role !== 'string' || !validPermissions) throw notSignedIn();
    const cached = await options.permissionCache?.get(venueId, role);
    if (!cached) await options.permissionCache?.set(venueId, role, permissions as string[]);
    return { userId: sub, venueId, role, permissions: cached ?? (permissions as string[]) };
  }

  return {
    /** Lets a staff token through and sets `res.locals.staff`. With a permission key the token must hold it. 401 session_expired or 403 forbidden otherwise. */
    requireStaff(permission?: string): RequestHandler {
      return async (req: Request, res: Response, next: NextFunction) => {
        const staff = await staffIdentity(req);
        if (permission !== undefined && !staff.permissions.includes(permission)) throw new AppError('forbidden', 'Forbidden');
        res.locals.staff = staff;
        res.locals.requestId = req.id;
        next();
      };
    },

    /** Lets a customer token through and sets `res.locals.customer`. */
    requireCustomer(): RequestHandler {
      return async (req: Request, res: Response, next: NextFunction) => {
        const token = readCookie(req, options.customerCookie ?? 'bp_customer');
        if (!token) throw notSignedIn();
        const claims = await verifier.verify(token, 'customer');
        if (!claims.sub) throw notSignedIn();
        await refuseRevoked(claims['sid']);
        res.locals.customer = { userId: claims.sub } satisfies CustomerIdentity;
        next();
      };
    },

    /** Lets a service token that holds the scope through and sets `res.locals.service`. */
    requireService(scope: string): RequestHandler {
      return async (req: Request, res: Response, next: NextFunction) => {
        const token = readBearer(req);
        if (!token) throw notSignedIn();
        const claims = await verifier.verify(token, 'service');
        const scopes = typeof claims.scope === 'string' ? claims.scope.split(' ') : [];
        if (!claims.sub) throw notSignedIn();
        if (!scopes.includes(scope)) throw new AppError('forbidden', 'Forbidden');
        res.locals.service = { clientId: claims.sub, scopes } satisfies ServiceIdentity;
        next();
      };
    },

    /** Checks X-BP-Identity against GATEWAY_INTERNAL_KEY. Null when the key is not set or the signature is wrong. */
    verifyInternalHeader(header: string | undefined, requestId: string): StaffIdentity | null {
      return options.gatewayKey ? verifyInternalHeader(header, requestId, options.gatewayKey) : null;
    },

    /** A token to call a requireService(scope) route of another service. */
    async getServiceToken(scope: string): Promise<string> {
      if (!tokenClient) throw new Error('service token client is not configured');
      return tokenClient.getServiceToken(scope);
    },
  };
}

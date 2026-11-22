export type TokenAudience = 'staff' | 'customer' | 'service';

/** The staff identity the guards put on `res.locals.staff` and the gateway signs in X-BP-Identity. */
export interface StaffIdentity {
  userId: string;
  venueId: string;
  role: string;
  permissions: string[];
}

export interface CustomerIdentity {
  userId: string;
}

export interface ServiceIdentity {
  clientId: string;
  scopes: string[];
}

/** The Bar Praza venue id and the three system role ids, as the monolith seed writes them. */
export const BAR_PRAZA_VENUE_ID = '11111111-1111-1111-1111-111111111111';

export const ROLE_IDS = {
  owner: '22222222-2222-2222-2222-222222222222',
  floor: '33333333-3333-3333-3333-333333333333',
  kitchen: '44444444-4444-4444-4444-444444444444',
} as const;

export type RoleKey = keyof typeof ROLE_IDS;

import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  required?: string[];
  properties?: Record<string, { maxLength?: number; minLength?: number; minimum?: number }>;
};
type Operation = {
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: { $ref: string }[];
  responses: Record<string, unknown>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;
const schemas = payments.components.schemas;

describe('T133 payments shifts', () => {
  it('has payments.yaml at 0.5.0 or later', () => {
    expect(Number(payments.info.version.split('.')[1])).toBeGreaterThanOrEqual(5);
  });

  it.each([
    ['/shifts/current', 'get'],
    ['/shifts', 'post'],
    ['/shifts/{id}/close', 'post'],
  ])('has %s %s for shifts.manage, no longer a skeleton', (path, method) => {
    const operation = payments.paths[path]?.[method];
    expect(operation?.['x-access']).toBe('admin:shifts.manage');
    expect(operation?.['x-skeleton']).toBeUndefined();
  });

  it('asks an Idempotency-Key to open and to close a shift', () => {
    for (const operation of [payments.paths['/shifts']?.post, payments.paths['/shifts/{id}/close']?.post]) {
      expect(operation?.parameters?.map((parameter) => parameter.$ref)).toContain(
        '#/components/parameters/IdempotencyKey',
      );
    }
  });

  it('answers the refusals a caller must handle', () => {
    expect(Object.keys(payments.paths['/shifts']?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '409', '422']),
    );
    expect(Object.keys(payments.paths['/shifts/{id}/close']?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404', '409', '422']),
    );
    expect(Object.keys(payments.paths['/shifts/current']?.get?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403']),
    );
  });

  it('opens with a float and closes with counted cash and an optional note', () => {
    expect(schemas.ShiftOpenInput?.required).toEqual(['float_cents']);
    expect(schemas.ShiftCloseInput?.required).toEqual(['counted_cash_cents']);
    expect(schemas.ShiftCloseInput?.properties?.note?.maxLength).toBe(200);
  });

  it('shows the float, the totals by method and the cash count of a shift', () => {
    expect(schemas.Shift?.required).toEqual([
      'id', 'business_date', 'status', 'opened_by', 'opened_by_name', 'opened_at', 'float_cents', 'totals',
      'expected_cash_cents', 'closed_by', 'closed_by_name', 'closed_at', 'counted_cash_cents', 'difference_cents', 'note',
    ]);
    expect(schemas.ShiftTotals?.required).toEqual([
      'cash_cents', 'card_terminal_cents', 'comped_cents', 'cash_refunded_cents', 'card_terminal_refunded_cents',
    ]);
    expect(schemas.CurrentShift?.required).toEqual(['shift']);
  });
});

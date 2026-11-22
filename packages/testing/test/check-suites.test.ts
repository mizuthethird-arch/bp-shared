import { describe, expect, it } from 'vitest';
import { checkSuites, type SuiteReport } from '../src/index.js';

const clean: SuiteReport = {
  testResults: [{ name: 'a.test.ts' }, { name: 'b.test.ts' }],
  numFailedTestSuites: 0,
  numPendingTestSuites: 0,
  numPendingTests: 0,
  numTodoTests: 0,
};

describe('checkSuites', () => {
  it('passes a clean run', () => {
    expect(checkSuites(clean, 2)).toEqual({ ok: true, problems: [] });
  });

  it('fails when a test file did not run', () => {
    expect(checkSuites(clean, 3).problems).toEqual(['expected 3 test files, ran 2']);
  });

  it('fails on skipped, todo and failed tests', () => {
    const report = { ...clean, numFailedTestSuites: 1, numPendingTestSuites: 2, numPendingTests: 1, numTodoTests: 4 };
    expect(checkSuites(report, 2).problems).toEqual([
      '1 test suite failed',
      '2 test suites skipped',
      '1 test skipped',
      '4 tests marked todo',
    ]);
  });
});

/** The fields of the vitest JSON report that the gate reads. One testResults entry per file. */
export interface SuiteReport {
  testResults: { name: string }[];
  numFailedTestSuites: number;
  numPendingTestSuites: number;
  numPendingTests: number;
  numTodoTests: number;
}

export interface SuiteCheck {
  ok: boolean;
  problems: string[];
}

function plural(count: number, word: string): string {
  return count === 1 ? `${String(count)} ${word}` : `${String(count)} ${word}s`;
}

/** The suite gate: lists every reason the run is not clean; an empty list means it passes. */
export function checkSuites(report: SuiteReport, expectedFiles: number): SuiteCheck {
  const problems: string[] = [];
  if (report.numFailedTestSuites > 0) problems.push(`${plural(report.numFailedTestSuites, 'test suite')} failed`);
  if (report.numPendingTestSuites > 0) problems.push(`${plural(report.numPendingTestSuites, 'test suite')} skipped`);
  if (report.numPendingTests > 0) problems.push(`${plural(report.numPendingTests, 'test')} skipped`);
  if (report.numTodoTests > 0) problems.push(`${plural(report.numTodoTests, 'test')} marked todo`);
  const ran = report.testResults.length;
  if (ran !== expectedFiles) problems.push(`expected ${String(expectedFiles)} test files, ran ${String(ran)}`);
  return { ok: problems.length === 0, problems };
}

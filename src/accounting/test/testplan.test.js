'use strict';

// Acceptance tests for docs/TESTPLAN.md. Each case runs index.js in a fresh
// process with scripted stdin, mirroring the plan's "fresh process" convention.

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const APP = path.join(__dirname, '..', 'index.js');

// Runs the app with one input per prompt. The input always ends with the
// caller's choices; EOF exits the app as well, so cases can omit the final 4.
function run(inputs) {
  const result = spawnSync(process.execPath, [APP], {
    input: `${inputs.join('\n')}\n`,
    encoding: 'utf8',
    timeout: 5000,
  });
  return { stdout: result.stdout, status: result.status };
}

// Every balance the app reports, in order: views and transaction results.
function reportedBalances(stdout) {
  return [...stdout.matchAll(/(?:Current balance|New balance): (\d+\.\d{2})/g)].map((m) => m[1]);
}

function countOf(text, needle) {
  return text.split(needle).length - 1;
}

const CREDIT_PROMPT = 'Enter credit amount: ';
const DEBIT_PROMPT = 'Enter debit amount: ';
const INSUFFICIENT = 'Insufficient funds for this debit.';
const CREDITED = 'Amount credited. New balance:';
const DEBITED = 'Amount debited. New balance:';
const GOODBYE = 'Exiting the program. Goodbye!';
const INVALID = 'Invalid choice, please select 1-4.';

describe('Business behavior (BUS)', () => {
  test('BUS-01 opening balance is 1000.00', () => {
    const { stdout } = run(['1', '4']);
    expect(stdout).toContain('Current balance: 1000.00');
  });

  test('BUS-02 viewing does not change the balance', () => {
    const { stdout } = run(['1', '1', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['1000.00', '1000.00', '1000.00']);
    expect(stdout).not.toContain(CREDIT_PROMPT);
    expect(stdout).not.toContain(DEBIT_PROMPT);
  });

  test('BUS-03 credits a whole-number amount', () => {
    const { stdout } = run(['2', '250', '1', '4']);
    expect(stdout).toContain(CREDIT_PROMPT);
    expect(stdout).toContain(`${CREDITED} 1250.00`);
    expect(reportedBalances(stdout)).toEqual(['1250.00', '1250.00']);
  });

  test('BUS-04 credits an amount containing cents', () => {
    const { stdout } = run(['2', '12.34', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['1012.34', '1012.34']);
  });

  test('BUS-05 credits the smallest positive amount', () => {
    const { stdout } = run(['2', '0.01', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['1000.01', '1000.01']);
  });

  test('BUS-06 credit of zero succeeds and leaves the balance unchanged', () => {
    const { stdout } = run(['2', '0.00', '1', '4']);
    expect(stdout).toContain(`${CREDITED} 1000.00`);
    expect(reportedBalances(stdout)).toEqual(['1000.00', '1000.00']);
  });

  test('BUS-07 consecutive credits accumulate', () => {
    const { stdout } = run(['2', '100.25', '2', '49.75', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['1100.25', '1150.00', '1150.00']);
  });

  test('BUS-08 credit reaches the maximum representable balance', () => {
    // The plan expects 999999.99, but legacy GnuCOBOL truncates the input to
    // eight characters and stores 999999.90. Asserting legacy behavior per stakeholder decision.
    const { stdout } = run(['2', '998999.99', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['999999.90', '999999.90']);
  });

  test('BUS-09 debits a whole-number amount', () => {
    const { stdout } = run(['3', '250', '1', '4']);
    expect(stdout).toContain(DEBIT_PROMPT);
    expect(stdout).toContain(`${DEBITED} 750.00`);
    expect(reportedBalances(stdout)).toEqual(['750.00', '750.00']);
  });

  test('BUS-10 debits an amount containing cents', () => {
    const { stdout } = run(['3', '12.34', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['987.66', '987.66']);
  });

  test('BUS-11 debits the smallest positive amount', () => {
    const { stdout } = run(['3', '0.01', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['999.99', '999.99']);
  });

  test('BUS-12 debits the exact available balance', () => {
    const { stdout } = run(['3', '1000.00', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['0.00', '0.00']);
  });

  test('BUS-13 debits one cent less than available', () => {
    const { stdout } = run(['3', '999.99', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['0.01', '0.01']);
  });

  test('BUS-14 rejects a debit one cent above available', () => {
    const { stdout } = run(['3', '1000.01', '1', '4']);
    expect(stdout).toContain(INSUFFICIENT);
    expect(stdout).not.toContain(DEBITED);
    expect(reportedBalances(stdout)).toEqual(['1000.00']);
  });

  test('BUS-15 rejects a substantially excessive debit', () => {
    const { stdout } = run(['3', '999999.99', '1', '4']);
    expect(stdout).toContain(INSUFFICIENT);
    expect(reportedBalances(stdout)).toEqual(['1000.00']);
  });

  test('BUS-16 debit of zero succeeds and leaves the balance unchanged', () => {
    const { stdout } = run(['3', '0.00', '1', '4']);
    expect(stdout).toContain(`${DEBITED} 1000.00`);
    expect(reportedBalances(stdout)).toEqual(['1000.00', '1000.00']);
  });

  test('BUS-17 rejects a positive debit from zero', () => {
    const { stdout } = run(['3', '1000.00', '3', '0.01', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['0.00', '0.00']);
    expect(stdout).toContain(INSUFFICIENT);
  });

  test('BUS-18 debit of zero from zero succeeds and leaves zero', () => {
    const { stdout } = run(['3', '1000.00', '3', '0.00', '1', '4']);
    expect(stdout).toContain(`${DEBITED} 0.00`);
    expect(reportedBalances(stdout)).toEqual(['0.00', '0.00', '0.00']);
  });

  test('BUS-19 credits an empty account', () => {
    const { stdout } = run(['3', '1000.00', '2', '0.01', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['0.00', '0.01', '0.01']);
  });

  test('BUS-20 refused debit neither changes state nor blocks later valid debits', () => {
    const { stdout } = run(['3', '600.00', '3', '400.01', '1', '3', '400.00', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['400.00', '400.00', '0.00', '0.00']);
    expect(stdout).toContain(INSUFFICIENT);
  });

  test('BUS-21 mixed operations share one account', () => {
    const { stdout } = run(['2', '100.25', '3', '50.10', '2', '0.05', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['1100.25', '1050.15', '1050.20', '1050.20']);
    expect(stdout).not.toMatch(/account (id|number)/i);
  });

  test('BUS-22 debits the maximum balance', () => {
    // Input is truncated to 999999.90 by legacy behavior; see BUS-08.
    const { stdout } = run(['2', '998999.99', '3', '999999.99', '1', '4']);
    expect(reportedBalances(stdout)).toEqual(['999999.90', '0.00', '0.00']);
  });

  test('BUS-23 balance resets between runs', () => {
    const first = run(['2', '50.00', '1', '4']);
    expect(reportedBalances(first.stdout)).toEqual(['1050.00', '1050.00']);

    const second = run(['1', '4']);
    expect(reportedBalances(second.stdout)).toEqual(['1000.00']);
  });
});

describe('Menu integration (UI)', () => {
  test('UI-01 shows the menu and maps each choice to its operation', () => {
    const { stdout } = run(['1', '2', '1.00', '3', '1.00', '4']);
    expect(stdout).toContain('Account Management System');
    expect(stdout).toContain('1. View Balance');
    expect(stdout).toContain('2. Credit Account');
    expect(stdout).toContain('3. Debit Account');
    expect(stdout).toContain('4. Exit');
    expect(stdout).toContain('Enter your choice (1-4): ');
    expect(reportedBalances(stdout)).toEqual(['1000.00', '1001.00', '1000.00']);
  });

  test('UI-02 menu returns after every non-exit action, including a refused debit', () => {
    const { stdout } = run(['1', '2', '1.00', '3', '1.00', '3', '1000.01', '4']);
    // One prompt at start, then after each of the four actions before exit.
    expect(countOf(stdout, 'Enter your choice (1-4): ')).toBe(5);
    expect(countOf(stdout, CREDIT_PROMPT)).toBe(1);
    expect(countOf(stdout, DEBIT_PROMPT)).toBe(2);
    expect(stdout).toContain(INSUFFICIENT);
  });

  test('UI-03 rejects out-of-range single-digit choices', () => {
    const { stdout } = run(['0', '5', '9', '1', '4']);
    expect(countOf(stdout, INVALID)).toBe(3);
    expect(stdout).not.toContain(CREDIT_PROMPT);
    expect(stdout).not.toContain(DEBIT_PROMPT);
    expect(reportedBalances(stdout)).toEqual(['1000.00']);
  });

  test('UI-04 exits immediately', () => {
    const { stdout, status } = run(['4']);
    expect(stdout).toContain(GOODBYE);
    expect(countOf(stdout, 'Enter your choice (1-4): ')).toBe(1);
    expect(stdout).not.toContain(CREDIT_PROMPT);
    expect(stdout).not.toContain(DEBIT_PROMPT);
    expect(status).toBe(0);
  });

  test('UI-05 exits after transactions and prints goodbye once', () => {
    const { stdout, status } = run(['2', '10.00', '3', '5.00', '4']);
    expect(reportedBalances(stdout)).toEqual(['1010.00', '1005.00']);
    expect(countOf(stdout, GOODBYE)).toBe(1);
    expect(status).toBe(0);
  });
});

// INT cases require a direct-call harness for DataProgram/Operations. index.js
// does not export its storage or service functions, so these cannot be run yet.
describe('Internal contracts (INT)', () => {
  test.todo('INT-01 storage READ returns the initial state without writing');
  test.todo('INT-02 storage WRITE replaces state');
  test.todo('INT-03 unknown storage operation is ignored');
  test.todo('INT-04 unknown business operation is ignored');
  test.todo('INT-05 view reads storage rather than its local initial value');
});

// CHAR cases document legacy behavior that stakeholders have not yet approved.
// Per docs/TESTPLAN.md, they must be resolved before acceptance tests are written.
describe('Characterization and validation gaps (CHAR)', () => {
  test.todo('CHAR-01 negative amounts (awaiting stakeholder decision)');
  test.todo('CHAR-02 nonnumeric and empty amounts (awaiting stakeholder decision)');
  test.todo('CHAR-03 more than two fractional digits (awaiting stakeholder decision)');
  test.todo('CHAR-04 amount exceeds field capacity (awaiting stakeholder decision)');
  test.todo('CHAR-05 credit overflows the balance (awaiting stakeholder decision)');
  test.todo('CHAR-06 nonnumeric, blank, and multi-character menu input (awaiting stakeholder decision)');
});

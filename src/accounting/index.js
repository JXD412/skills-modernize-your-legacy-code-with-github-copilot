#!/usr/bin/env node
'use strict';

// Node.js port of the COBOL Account Management System in src/cobol/.
// The sections mirror the original programs: DataProgram (storage),
// Operations (business logic), and MainProgram (menu loop).

const readline = require('node:readline/promises');

// Money is held as integer cents so additions and subtractions are exact.
// PIC 9(6)V99 holds eight digits, so results wrap at 1,000,000.00.
const CENTS_PER_UNIT = 100;
const FIELD_CAPACITY_CENTS = 100000000;
const OPENING_BALANCE_CENTS = 1000 * CENTS_PER_UNIT;

// DataProgram: in-memory storage. The balance resets on every run.
const storage = { balanceCents: OPENING_BALANCE_CENTS };

function readBalance() {
  return storage.balanceCents;
}

function writeBalance(balanceCents) {
  storage.balanceCents = balanceCents;
}

// Operations: business logic.

const AMOUNT_PATTERN = /^[+-]?(\d*)(?:\.(\d*))?$/;
// The COBOL ACCEPT reads at most this many raw characters, decimal point included.
const AMOUNT_INPUT_WIDTH = 8;

// Matches the COBOL ACCEPT into PIC 9(6)V99. Input is cut to the first eight
// raw characters before parsing, so long amounts lose their trailing digits.
// Spaces and commas are ignored, the sign is dropped, extra decimals are
// truncated (not rounded), only the low-order six integer digits are kept, and
// any other non-numeric input counts as zero.
function parseAmountToCents(input) {
  const accepted = input.slice(0, AMOUNT_INPUT_WIDTH).replace(/[ ,]/g, '');
  const match = AMOUNT_PATTERN.exec(accepted);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) {
    return 0;
  }
  const integerDigits = (match[1] || '0').slice(-6);
  const fractionDigits = ((match[2] ?? '') + '00').slice(0, 2);
  return Number(integerDigits) * CENTS_PER_UNIT + Number(fractionDigits);
}

function formatBalance(balanceCents) {
  const units = Math.floor(balanceCents / CENTS_PER_UNIT);
  const cents = String(balanceCents % CENTS_PER_UNIT).padStart(2, '0');
  return `${units}.${cents}`;
}

function viewBalance() {
  console.log(`Current balance: ${formatBalance(readBalance())}`);
}

async function credit(ask) {
  const amountCents = parseAmountToCents(await ask('Enter credit amount: '));
  const newBalanceCents = (readBalance() + amountCents) % FIELD_CAPACITY_CENTS;
  writeBalance(newBalanceCents);
  console.log(`Amount credited. New balance: ${formatBalance(newBalanceCents)}`);
}

async function debit(ask) {
  const amountCents = parseAmountToCents(await ask('Enter debit amount: '));
  const balanceCents = readBalance();
  // No overdraft: a debit equal to the full balance is allowed.
  if (balanceCents >= amountCents) {
    const newBalanceCents = balanceCents - amountCents;
    writeBalance(newBalanceCents);
    console.log(`Amount debited. New balance: ${formatBalance(newBalanceCents)}`);
  } else {
    console.log('Insufficient funds for this debit.');
  }
}

// MainProgram: menu loop.

function showMenu() {
  console.log('--------------------------------');
  console.log('Account Management System');
  console.log('1. View Balance');
  console.log('2. Credit Account');
  console.log('3. Debit Account');
  console.log('4. Exit');
  console.log('--------------------------------');
}

// PIC 9 keeps only the first character of the input; non-digits become zero.
function parseChoice(input) {
  const first = input.charAt(0);
  return /^\d$/.test(first) ? Number(first) : 0;
}

async function main() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  const lines = rl[Symbol.asyncIterator]();

  // Reads one line per prompt. Lines are buffered so piped input is not lost.
  // End of input behaves like Ctrl+D and exits the program.
  const ask = async (prompt) => {
    process.stdout.write(prompt);
    const { value, done } = await lines.next();
    if (done) {
      process.stdout.write('\n');
      process.exit(0);
    }
    return value;
  };

  let running = true;
  while (running) {
    showMenu();
    const choice = parseChoice(await ask('Enter your choice (1-4): '));
    switch (choice) {
      case 1:
        viewBalance();
        break;
      case 2:
        await credit(ask);
        break;
      case 3:
        await debit(ask);
        break;
      case 4:
        running = false;
        break;
      default:
        console.log('Invalid choice, please select 1-4.');
    }
  }

  console.log('Exiting the program. Goodbye!');
  rl.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

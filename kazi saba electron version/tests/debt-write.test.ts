import assert from "node:assert/strict";
import test from "node:test";
import { openInMemoryDatabase } from "../src/db/database.js";
import { LocalStore } from "../src/db/store.js";
import {
  accountBalance,
  accountRowFromInput,
  DebtWriteError,
  parseDebtorAccountInput,
  parseDebtorAccountUpdateInput,
  parseDebtTransactionInput,
  parseDebtTransactionUpdateInput,
  repaymentCapacity,
  transactionClearanceRow,
  transactionRowFromInput,
} from "../src/desktop/debt-write.js";

const account = {
  type: "MINER",
  name: "John Mwita",
  phone: "0712 000 000",
  email: "",
  notes: "  ",
};

const transaction = {
  accountId: "account-1234",
  type: "ADVANCE",
  amount: "250000.456",
  transactionDate: "2026-12-01",
  reference: " AD-1 ",
  notes: "",
};

test("a debtor account keeps the website's validation", () => {
  const parsed = parseDebtorAccountInput({ ...account, type: "miner", email: "" });
  assert.equal(parsed.type, "MINER");
  assert.equal(parsed.notes, null);
  assert.equal(parsed.email, null);

  try {
    parseDebtorAccountInput({ ...account, type: "BANK", name: "J" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof DebtWriteError);
    assert.ok(error.fieldErrors.type);
    assert.ok(error.fieldErrors.name);
  }

  const row = accountRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.name, "John Mwita");
  assert.equal(row.createdById, "user-1");

  assert.equal(parseDebtorAccountUpdateInput({ accountId: "account-1234", name: "John Mwita" }).name, "John Mwita");
  assert.throws(() => parseDebtorAccountUpdateInput({ accountId: "x", name: "John" }), DebtWriteError);
});

test("a debt transaction is rounded and starts as a pending draft", () => {
  const parsed = parseDebtTransactionInput({ ...transaction, amount: "250000.456" });
  assert.equal(parsed.amount, 250000.46);
  assert.equal(parsed.type, "ADVANCE");
  assert.equal(parsed.reference, "AD-1");

  const row = transactionRowFromInput(parsed, { createdById: "user-1" });
  assert.equal(row.status, "PENDING");
  assert.equal(row.amount, "250000.46");

  try {
    parseDebtTransactionInput({ ...transaction, type: "LOAN", amount: 0, transactionDate: "nope" });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof DebtWriteError);
    assert.ok(error.fieldErrors.type);
    assert.ok(error.fieldErrors.amount);
    assert.ok(error.fieldErrors.transactionDate);
  }

  assert.throws(
    () => parseDebtTransactionUpdateInput({ ...transaction, transactionId: "x" }),
    DebtWriteError,
  );
});

test("balances and repayment capacity follow the server's effect table", () => {
  const rows = [
    { id: "t1", type: "ADVANCE", amount: 500000, status: "APPROVED" },
    { id: "t2", type: "CHARGE", amount: 100000, status: "APPROVED" },
    { id: "t3", type: "REPAYMENT", amount: 50000, status: "APPROVED" },
    { id: "t4", type: "CREDIT", amount: 25000, status: "PENDING" },
    { id: "t5", type: "ADVANCE", amount: 900000, status: "PENDING" },
    { id: "t6", type: "REPAYMENT", amount: 100000, status: "REJECTED" },
  ];
  assert.equal(accountBalance(rows), 550000, "only approved rows move the balance");
  assert.equal(repaymentCapacity(rows), 525000, "pending credits are reserved, rejected rows are not");
  assert.equal(
    repaymentCapacity(rows, "t4"),
    550000,
    "editing a row ignores its own reservation",
  );
  // A repayment above what is still available is refused by the same check the
  // ledger uses before a draft is written.
  assert.equal(600000 > repaymentCapacity(rows) + 0.005, true);
});

test("an offline draft queues the transaction and its clearance", () => {
  const db = openInMemoryDatabase();
  try {
    const store = new LocalStore(db);
    const parsedAccount = parseDebtorAccountInput(account);
    const created = store.create("DebtorAccount", accountRowFromInput(parsedAccount, { createdById: "user-1" }), {
      userId: "user-1",
    });
    const parsed = parseDebtTransactionInput({ ...transaction, accountId: String(created.id) });
    const draft = store.create("DebtTransaction", transactionRowFromInput(parsed, { createdById: "user-1" }), {
      userId: "user-1",
    });
    const clearance = transactionClearanceRow(String(draft.id), parsed, {
      accountName: "John Mwita",
      requestedById: "user-1",
    });
    store.create("FinanceClearance", clearance, { userId: "user-1" });

    assert.equal(store.pendingCount(), 3, "account, draft and claim");
    assert.equal(store.get("DebtTransaction", String(draft.id))?.status, "PENDING");
    assert.equal(store.get("FinanceClearance", `fc-${String(draft.id)}`)?.status, "PENDING");
    assert.equal(clearance.description, "ADVANCE for John Mwita");
    assert.equal(clearance.amount, "250000.46");
  } finally {
    db.close();
  }
});

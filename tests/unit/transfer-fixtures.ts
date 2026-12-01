import type { TransactionView } from "@/lib/db/transactions";
import type { TransferView } from "@/lib/db/transfers";

// Shared fixtures for the transfer render and merge tests (unit 2.5). No data access.

export const CASH = { id: "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c", name: "Cash", archived: false, deleted: false };
export const BANK = { id: "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d", name: "BDO debit", archived: false, deleted: false };
export const WALLET = { id: "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2", name: "GCash", archived: false, deleted: false };

export function transferView(overrides: Partial<TransferView> = {}): TransferView {
  return {
    id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
    sent: { account: CASH, amount: "100.00", currency: "SGD" },
    received: { account: BANK, amount: "100.00", currency: "SGD" },
    fee: null,
    occurredOn: "2026-11-27",
    note: null,
    createdAt: "2026-11-27T10:00:00.000Z",
    ...overrides,
  };
}

export function transactionView(overrides: Partial<TransactionView> = {}): TransactionView {
  return {
    id: "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a",
    type: "expense",
    amount: "45.00",
    currency: "SGD",
    occurredOn: "2026-11-27",
    description: "Groceries",
    category: null,
    tags: [],
    account: CASH,
    transferId: null,
    createdAt: "2026-11-27T09:00:00.000Z",
    ...overrides,
  };
}

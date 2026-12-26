import { wholePercent } from "@/lib/budgets/usage";
import { monthLabel } from "@/lib/dashboard/period";
import { formatDateTime } from "@/lib/dates";
import type { NotificationRecord } from "@/lib/db/notifications";
import { shareOf } from "@/lib/money/convert";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";
import type { NotificationView } from "@/lib/validation/notification";

// A stored notification's words and address (unit 6.2). The table keeps facts; the words are made here, each time
// it is shown. Pure, and only used on the server: client files get the finished text (it pulls in the budgets'
// usage code). See context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Wording.

// A stored code no longer in the list (only if the list shrinks) prints as the code and the digits.
function money(amount: string, currency: string): string {
  return isSupportedCurrency(currency) ? formatMoney(amount, currency) : `${currency} ${amount}`;
}

export function notificationView(record: NotificationRecord): NotificationView {
  const shared = { id: record.id, time: formatDateTime(record.createdAt), read: record.read };
  if (record.kind === "significant_transaction") {
    const expense = record.type === "expense";
    return {
      ...shared,
      icon: record.type,
      title: `Large ${record.type}: ${record.subject}`,
      detail: money(expense ? `-${record.amount}` : record.amount, record.currency),
      href: `/transactions/${record.transactionId}`,
    };
  }
  const over = record.kind === "budget_over";
  const percent = wholePercent(record.amount, record.limit, shareOf(record.amount, record.limit));
  const spent = `${money(record.amount, record.currency)} of ${money(record.limit, record.currency)}`;
  return {
    ...shared,
    icon: over ? "over" : "nearing",
    title: over ? `${record.subject} is over budget` : `${record.subject} is nearing its limit`,
    // No-break spaces, so a narrow row never leaves the percentage alone on a line.
    detail: `${spent} spent in ${monthLabel(record.month)}\u00a0·\u00a0${percent}`,
    href: `/budgets/${record.budgetId}`,
  };
}

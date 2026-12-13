import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createFrankfurterProvider, FRANKFURTER_SOURCE, MAX_RESPONSE_CHARS } from "@/lib/fx/frankfurter";
import { FxProviderError, isRateString } from "@/lib/fx/provider";
import { SUPPORTED_CURRENCIES } from "@/lib/money/currencies";

// The Frankfurter adapter (unit 3.1). Answers recorded from Frankfurter's v2 API (ECB only) on
// 2026-12-05 are replayed through an injected fetch; no test calls the real API (Question E). See
// context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md.

const FIXTURES = join(process.cwd(), "tests/unit/fixtures/frankfurter");

function fixture(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

const NOW = new Date("2026-12-05T12:00:00.000Z");

interface Call {
  url: URL;
  init: RequestInit;
}

function providerAnswering(answer: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  const provider = createFrankfurterProvider({
    now: () => NOW,
    fetch: async (input, init) => {
      calls.push({ url: new URL(input), init });
      return answer();
    },
  });
  return { provider, calls };
}

function json(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "content-type": "application/json", ...headers } });
}

function rows(...items: Array<{ date: string; quote: string; rate: string; base?: string }>): string {
  return `[${items
    .map((r) => `{"date":"${r.date}","base":"${r.base ?? "EUR"}","quote":"${r.quote}","rate":${r.rate}}`)
    .join(",")}]`;
}

async function failure(promise: Promise<unknown>): Promise<FxProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(FxProviderError);
    return error as FxProviderError;
  }
  throw new Error("expected a failure");
}

describe("requests", () => {
  test("latest asks v2 for the ECB's rates against the base, for every other supported currency", async () => {
    const { provider, calls } = providerAnswering(() => json(fixture("latest-2026-12-04.json")));
    await provider.latest("EUR");

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(`${url.origin}${url.pathname}`).toBe("https://api.frankfurter.dev/v2/rates");
    expect(url.searchParams.get("base")).toBe("EUR");
    expect(url.searchParams.get("providers")).toBe("ecb");
    expect(url.searchParams.get("quotes")?.split(",")).toEqual(SUPPORTED_CURRENCIES.filter((c) => c !== "EUR"));
    expect(url.searchParams.has("date")).toBe(false);
    expect(init.cache).toBe("no-store");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init.headers).get("accept")).toBe("application/json");
  });

  test("onDate sends the date; between sends from and to", async () => {
    const { provider, calls } = providerAnswering(() => json(fixture("date-2026-11-28-saturday.json")));
    await provider.onDate("2026-11-28", "EUR");
    expect(calls[0].url.searchParams.get("date")).toBe("2026-11-28");

    const range = providerAnswering(() => json(fixture("range-2026-11-21-to-2026-11-25.json")));
    await range.provider.between("2026-11-21", "2026-11-25", "EUR");
    expect(range.calls[0].url.searchParams.get("from")).toBe("2026-11-21");
    expect(range.calls[0].url.searchParams.get("to")).toBe("2026-11-25");
  });

  test("a non-EUR base asks for EUR among its quotes", async () => {
    const { provider, calls } = providerAnswering(() => json(fixture("date-2026-11-27-usd-base.json")));
    const day = await provider.onDate("2026-11-27", "USD");
    expect(calls[0].url.searchParams.get("quotes")?.split(",")).toContain("EUR");
    expect(day).toEqual({ date: "2026-11-27", base: "USD", rates: { JPY: "159.54", SGD: "1.2898" } });
  });

  test("names its source", () => {
    expect(providerAnswering(() => json("[]")).provider.source).toBe(FRANKFURTER_SOURCE);
  });
});

describe("answers", () => {
  test("latest returns the publication's date and 29 exact rate strings, without the base", async () => {
    const { provider } = providerAnswering(() => json(fixture("latest-2026-12-04.json")));
    const day = await provider.latest("EUR");

    expect(day.date).toBe("2026-12-04");
    expect(day.base).toBe("EUR");
    expect(Object.keys(day.rates)).toHaveLength(29);
    expect(day.rates.EUR).toBeUndefined();
    expect(day.rates.USD).toBe("1.0801");
    expect(day.rates.GBP).toBe("0.83413");
    expect(day.rates.IDR).toBe("19880.54");
    for (const rate of Object.values(day.rates)) {
      expect(typeof rate).toBe("string");
      expect(isRateString(rate)).toBe(true);
    }
  });

  test("a Saturday answers with Friday's publication and Friday's date", async () => {
    const { provider } = providerAnswering(() => json(fixture("date-2026-11-28-saturday.json")));
    expect((await provider.onDate("2026-11-28", "EUR")).date).toBe("2026-11-27");
  });

  test("a holiday answers with the day before", async () => {
    const { provider } = providerAnswering(() => json(fixture("date-2025-12-25-holiday.json")));
    expect((await provider.onDate("2025-12-25", "EUR")).date).toBe("2025-12-24");
  });

  test("whole-number rates keep the provider's digits", async () => {
    const { provider } = providerAnswering(() => json(rows({ date: "2026-12-04", quote: "ISK", rate: "137.0" })));
    expect((await provider.latest("EUR")).rates).toEqual({ ISK: "137.0" });
  });

  test("the first day of ECB data has fewer quotes, and the missing ones are simply absent", async () => {
    const { provider } = providerAnswering(() => json(fixture("date-1999-01-04-first.json")));
    const day = await provider.onDate("1999-01-04", "EUR");
    expect(day.date).toBe("1999-01-04");
    expect(Object.keys(day.rates)).toHaveLength(25);
    expect(day.rates.EUR).toBeUndefined();
  });

  test("unknown quotes are dropped", async () => {
    const { provider } = providerAnswering(() =>
      json(
        rows(
          { date: "2026-12-04", quote: "USD", rate: "1.0801" },
          { date: "2026-12-04", quote: "BGN", rate: "1.9558" },
          { date: "2026-12-04", quote: "EUR", rate: "1.0" },
        ),
      ),
    );
    expect((await provider.latest("EUR")).rates).toEqual({ USD: "1.0801" });
  });

  test("between groups publications by date, oldest first, starting before a weekend `from`", async () => {
    const { provider } = providerAnswering(() => json(fixture("range-2026-11-21-to-2026-11-25.json")));
    const days = await provider.between("2026-11-21", "2026-11-25", "EUR");

    expect(days.map((day) => day.date)).toEqual(["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25"]);
    for (const day of days) {
      expect(Object.keys(day.rates)).toHaveLength(29);
    }
  });

  test("between sorts publications even when the rows arrive out of order", async () => {
    const { provider } = providerAnswering(() =>
      json(
        rows(
          { date: "2026-11-24", quote: "USD", rate: "1.1" },
          { date: "2026-11-23", quote: "USD", rate: "1.2" },
        ),
      ),
    );
    const days = await provider.between("2026-11-23", "2026-11-24", "EUR");
    expect(days).toEqual([
      { date: "2026-11-23", base: "EUR", rates: { USD: "1.2" } },
      { date: "2026-11-24", base: "EUR", rates: { USD: "1.1" } },
    ]);
  });
});

describe("refused answers (invalid)", () => {
  const day = (rate = "1.0801", date = "2026-12-04", extra = {}) => ({ date, quote: "USD", rate, ...extra });

  test.each([
    ["a wrong base", rows({ ...day(), base: "USD", quote: "SGD" })],
    ["a rate of zero", rows(day("0.0"))],
    ["a negative rate", rows(day("-1.0801"))],
    ["a rate with 11 decimal places", rows(day("1.08010000001"))],
    ["a rate with 19 digits before the point", rows(day("1000000000000000000"))],
    ["a rate in exponent form", rows(day("1e2"))],
    ["a rate sent as a string", '[{"date":"2026-12-04","base":"EUR","quote":"USD","rate":"1.0801"}]'],
    ["an impossible date", rows(day("1.0801", "2026-02-30"))],
    ["a lower-case quote", '[{"date":"2026-12-04","base":"EUR","quote":"usd","rate":1.0801}]'],
    ["a missing field", '[{"date":"2026-12-04","base":"EUR","quote":"USD"}]'],
    ["a duplicate", rows(day(), day("1.0802"))],
    ["two dates", rows(day(), day("1.0801", "2026-12-03"))],
    ["a date after today", rows(day("1.0801", "2026-12-06"))],
    ["an object body", '{"amount":1.0,"base":"EUR","rates":{}}'],
    ["invalid JSON", "[{"],
  ])("latest refuses %s", async (_name, body) => {
    const { provider } = providerAnswering(() => json(body));
    expect((await failure(provider.latest("EUR"))).kind).toBe("invalid");
  });

  test("onDate refuses a date after the one asked for, or more than 14 days before it", async () => {
    const later = providerAnswering(() => json(rows(day("1.1", "2026-11-29"))));
    expect((await failure(later.provider.onDate("2026-11-28", "EUR"))).kind).toBe("invalid");

    const tooOld = providerAnswering(() => json(rows(day("1.1", "2026-11-13"))));
    expect((await failure(tooOld.provider.onDate("2026-11-28", "EUR"))).kind).toBe("invalid");

    const fourteen = providerAnswering(() => json(rows(day("1.1", "2026-11-14"))));
    expect((await fourteen.provider.onDate("2026-11-28", "EUR")).date).toBe("2026-11-14");
  });

  test("between refuses a date after `to`, or more than one publication before `from`", async () => {
    const after = providerAnswering(() => json(rows(day("1.1", "2026-11-26"))));
    expect((await failure(after.provider.between("2026-11-23", "2026-11-25", "EUR"))).kind).toBe("invalid");

    const twoBefore = providerAnswering(() =>
      json(rows(day("1.1", "2026-11-19"), day("1.1", "2026-11-20"), day("1.1", "2026-11-23"))),
    );
    expect((await failure(twoBefore.provider.between("2026-11-21", "2026-11-25", "EUR"))).kind).toBe("invalid");
  });

  test("an answer over the size limit is refused, by its header or its length", async () => {
    const byHeader = providerAnswering(() =>
      json(rows(day()), 200, { "content-length": String(MAX_RESPONSE_CHARS + 1) }),
    );
    expect((await failure(byHeader.provider.latest("EUR"))).kind).toBe("invalid");

    const byLength = providerAnswering(() => json(`${rows(day())}${" ".repeat(MAX_RESPONSE_CHARS)}`));
    expect((await failure(byLength.provider.latest("EUR"))).kind).toBe("invalid");
  });
});

describe("failures", () => {
  test("an empty answer is no-rates", async () => {
    const { provider } = providerAnswering(() => json("[]"));
    const error = await failure(provider.onDate("1998-12-31", "EUR"));
    expect(error.kind).toBe("no-rates");
    expect(error.status).toBeUndefined();
  });

  test("an answer with no supported quote is no-rates", async () => {
    const { provider } = providerAnswering(() => json(rows({ date: "2026-12-04", quote: "BGN", rate: "1.9558" })));
    expect((await failure(provider.latest("EUR"))).kind).toBe("no-rates");
  });

  test("404 is no-rates", async () => {
    const { provider } = providerAnswering(() => json('{"status":404,"message":"not found"}', 404));
    const error = await failure(provider.latest("EUR"));
    expect(error.kind).toBe("no-rates");
    expect(error.status).toBe(404);
  });

  test.each([422, 429, 500, 503, 301])("%i is http with its status", async (status) => {
    const { provider } = providerAnswering(() => json(fixture("error-422-invalid-currency.json"), status));
    const error = await failure(provider.latest("EUR"));
    expect(error.kind).toBe("http");
    expect(error.status).toBe(status);
  });

  test("a thrown fetch is network", async () => {
    const { provider } = providerAnswering(() => Promise.reject(new TypeError("fetch failed")));
    expect((await failure(provider.latest("EUR"))).kind).toBe("network");
  });

  test("a request that outlasts the timeout is timeout", async () => {
    const provider = createFrankfurterProvider({
      now: () => NOW,
      timeoutMs: 10,
      fetch: (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    });
    expect((await failure(provider.latest("EUR"))).kind).toBe("timeout");
  });

  test("an error's message holds only its kind and status, never the URL or the body", async () => {
    const { provider } = providerAnswering(() => json('{"status":422,"message":"invalid currency: XXX"}', 422));
    const error = await failure(provider.latest("EUR"));
    expect(error.message).toBe("Exchange rate provider: http (422)");
    expect(error.name).toBe("FxProviderError");
    expect(error.message).not.toMatch(/frankfurter|invalid currency|https?:/i);
  });
});

describe("bad arguments", () => {
  test.each([
    ["onDate", (p: ReturnType<typeof providerAnswering>["provider"]) => p.onDate("2026-2-1", "EUR")],
    ["onDate", (p: ReturnType<typeof providerAnswering>["provider"]) => p.onDate("2026-02-30", "EUR")],
    ["onDate", (p: ReturnType<typeof providerAnswering>["provider"]) => p.onDate("2026-12-06", "EUR")],
    ["between", (p: ReturnType<typeof providerAnswering>["provider"]) => p.between("2026-11-25", "2026-11-21", "EUR")],
    ["between", (p: ReturnType<typeof providerAnswering>["provider"]) => p.between("2025-01-01", "2026-01-02", "EUR")],
    ["between", (p: ReturnType<typeof providerAnswering>["provider"]) => p.between("2026-11-01", "2026-12-06", "EUR")],
  ])("%s throws a TypeError and makes no request", async (_name, call) => {
    const { provider, calls } = providerAnswering(() => json("[]"));
    await expect(call(provider)).rejects.toBeInstanceOf(TypeError);
    expect(calls).toHaveLength(0);
  });

  test("a 366-day range and today are allowed", async () => {
    const { provider, calls } = providerAnswering(() => json(rows({ date: "2025-01-02", quote: "USD", rate: "1.03" })));
    await provider.between("2025-01-01", "2026-01-01", "EUR");
    expect(calls).toHaveLength(1);

    const today = providerAnswering(() => json(rows({ date: "2026-12-04", quote: "USD", rate: "1.0801" })));
    await today.provider.onDate("2026-12-05", "EUR");
    expect(today.calls).toHaveLength(1);
  });
});

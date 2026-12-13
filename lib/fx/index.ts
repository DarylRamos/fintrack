import "server-only";

import { getLatestRates, getRatesOnOrBefore } from "@/lib/db/fx-rates";

import { createFrankfurterProvider } from "./frankfurter";
import type { ExchangeRateProvider } from "./provider";
import type { RateLookup } from "./rates";
import { FX_BASE } from "./sync";

// The app's exchange rate provider (unit 3.1). The one place that picks it: swapping providers later
// changes only this function. See context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md.

let provider: ExchangeRateProvider | undefined;

export function getExchangeRateProvider(): ExchangeRateProvider {
  provider ??= createFrankfurterProvider({ fetch: (input, init) => fetch(input, init) });
  return provider;
}

// The stored rates, for lib/fx/rates.ts and lib/fx/conversion.ts (unit 3.3): EUR-based rows from `fx_rates`,
// read through lib/db/fx-rates.ts. Not cached: each page reads one or two indexed rows per currency.
const rateLookup: RateLookup = {
  latest: (quotes) => getLatestRates(FX_BASE, quotes),
  onOrBefore: (quotes, dates, maxAgeDays) => getRatesOnOrBefore(FX_BASE, quotes, dates, maxAgeDays),
};

export function getRateLookup(): RateLookup {
  return rateLookup;
}

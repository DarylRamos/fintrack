import "server-only";

import { createFrankfurterProvider } from "./frankfurter";
import type { ExchangeRateProvider } from "./provider";

// The app's exchange rate provider (unit 3.1). The one place that picks it: swapping providers later
// changes only this function. See context/feature-specs/3.1-fx-provider-frankfurter-adapter.md.

let provider: ExchangeRateProvider | undefined;

export function getExchangeRateProvider(): ExchangeRateProvider {
  provider ??= createFrankfurterProvider({ fetch: (input, init) => fetch(input, init) });
  return provider;
}

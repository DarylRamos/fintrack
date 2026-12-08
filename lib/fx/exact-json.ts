// JSON with exact numbers (unit 3.1, Question C). Every JSON number comes back as an `ExactNumber`
// holding the exact text the provider sent ("1.0801", "137.0"), taken from JSON.parse's reviver source
// text (`context.source`, V8 and Node 22 and later), so a rate never becomes a float, not even briefly.
// A wrapper, not a plain string, so a schema can still tell a JSON number from a JSON string. Strings,
// booleans and null are untouched. No secrets; not server-only.

export class ExactNumber {
  constructor(readonly source: string) {}
}

interface ReviverContext {
  source?: string;
}

// TypeScript 5.9's lib types the reviver with two parameters; the runtime passes a third.
type ParseWithContext = (
  text: string,
  reviver: (this: unknown, key: string, value: unknown, context?: ReviverContext) => unknown,
) => unknown;

const parseWithContext = JSON.parse as ParseWithContext;

// Throws a SyntaxError for invalid JSON, and an Error when the runtime gives no source text (fail
// closed rather than fall back to a float).
export function parseJsonExactNumbers(text: string): unknown {
  return parseWithContext(text, (_key, value, context) => {
    if (typeof value !== "number") {
      return value;
    }
    const source = context?.source;
    if (typeof source !== "string") {
      throw new Error("JSON number source text is not available in this runtime.");
    }
    return new ExactNumber(source);
  });
}

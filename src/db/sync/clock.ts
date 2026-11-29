let lastIssuedAt = 0;

/**
 * Monotonic ISO timestamp for local mutations and queue bookkeeping. Two
 * writes in the same millisecond still get distinct values, so a queue row
 * written during a push can never be mistaken for the version being pushed.
 */
export function nextTimestamp(): string {
  const current = Date.now();
  lastIssuedAt = current > lastIssuedAt ? current : lastIssuedAt + 1;
  return new Date(lastIssuedAt).toISOString();
}

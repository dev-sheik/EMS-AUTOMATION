/**
 * Small helpers for data that is worked out rather than written down. With 800 students the same rolls, sheets and numbers
 * are asked for thousands of times in a run, so each is worked out once.
 */

/**
 * What `make` gives for a key, worked out the first time only. The caller gets a list of its own, which it may sort or cut
 * without changing anyone else's.
 */
export function remember<T>(known: Map<string, T[]>, key: string, make: () => T[]): T[] {
  let found = known.get(key);
  if (found === undefined) {
    found = make();
    known.set(key, found);
  }
  return [...found];
}

/** Text in the app's order: as people read it, and with numbers inside compared as numbers (CS2 before CS10). */
const plain = new Intl.Collator();
const numeric = new Intl.Collator(undefined, { numeric: true });
export const byText = (a: string, b: string): number => plain.compare(a, b);
export const byNumber = (a: string, b: string): number => numeric.compare(a, b);

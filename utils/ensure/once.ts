/**
 * Remembers which ensure steps already succeeded in this run, so a long chain does not verify the same data again
 * and again. Without it, every semester step re-checks its whole chain of prerequisites (the ~100 subjects, the
 * students, ...), and a semester never fits its time limit.
 *
 * Off by default: module specs change data on purpose and rely on an ensure call to verify or restore it, so they must
 * always really run it. The full flow switches it on (tests/full-flow). Only successes are remembered: a step that
 * failed or refused runs again next time. A restarted worker (after a failed test) starts with an empty memory, so it
 * verifies everything again once.
 */
let enabled = false;
const done = new Map<string, unknown>();

export function rememberEnsures(on = true): void {
  enabled = on;
  if (!on) done.clear();
}

export async function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  if (!enabled) return run();
  if (done.has(key)) return done.get(key) as T;
  const result = await run();
  done.set(key, result);
  return result;
}

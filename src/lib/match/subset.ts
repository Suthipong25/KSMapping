/**
 * Index sets of positive integer `values` whose sum is exactly `target`, sizes minSize..maxSize.
 * Stops after `limit` solutions so callers can tell "unique" from "ambiguous".
 */
export function findSubsets(values: number[], target: number, maxSize: number, limit = 2, minSize = 1): number[][] {
  const order = values.map((v, i) => i).filter((i) => values[i] > 0).sort((a, b) => values[b] - values[a]);
  // suffix sums let us prune branches that can no longer reach the target
  const suffix = new Array(order.length + 1).fill(0);
  for (let k = order.length - 1; k >= 0; k--) suffix[k] = suffix[k + 1] + values[order[k]];
  const out: number[][] = [];
  const pick: number[] = [];
  const walk = (start: number, remaining: number) => {
    if (out.length >= limit) return;
    if (remaining === 0) {
      if (pick.length >= minSize) out.push([...pick].sort((a, b) => a - b));
      return;
    }
    if (pick.length >= maxSize || suffix[start] < remaining) return;
    for (let k = start; k < order.length && out.length < limit; k++) {
      const v = values[order[k]];
      if (v > remaining) continue;
      pick.push(order[k]);
      walk(k + 1, remaining - v);
      pick.pop();
    }
  };
  walk(0, target);
  return out;
}

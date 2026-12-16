import type { JobPart, Voucher } from '../types';

const JOB_REF = /(?:SH)?(?:SI|AI|SE|AE|TS)\d{8}/g;
const SHORT_LIST = /(?:SI|AI|SE|AE|TS)\d{8}\s*,\s*\d/;

/** Net amount per job ref: Σ(debit − credit) of the non-KS lines; lines citing 0 or >1 refs go to `null`. */
export function jobParts(v: Voucher): JobPart[] {
  const groups = new Map<string | null, number>();
  for (const l of v.lines) {
    const refs = l.description.match(JOB_REF) ?? [];
    // "SHSI26060033,41,43" lists several jobs in short form → not a single job
    const ref = refs.length === 1 && !SHORT_LIST.test(l.description) ? refs[0] : null;
    groups.set(ref, (groups.get(ref) ?? 0) + l.debit - l.credit);
  }
  return [...groups].filter(([, amount]) => amount !== 0).map(([jobRef, amount]) => ({ voucherKey: v.key, jobRef, amount }));
}

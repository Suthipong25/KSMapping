# KSMapping — KS-S/A Bank Reconciliation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web app where accounting uploads 5 journal CSVs + the Krungsri statement PDF for a month, the app matches every `KS-S/A` credit to statement withdrawals, lets a person resolve the rest, and exports Excel.

**Architecture:** One Next.js (App Router) app. Parsing, matching and Excel building are pure TypeScript modules under `src/lib/` with no DB access, tested by Vitest against the real June 2569 files. Route handlers call those modules and persist to Supabase (Postgres + private Storage + invite-only Auth).

**Tech Stack:** Next.js latest (TypeScript, App Router, `src/`), Tailwind CSS, Vitest, `pdfjs-dist`, `exceljs`, `@supabase/supabase-js` + `@supabase/ssr`, Supabase CLI for migrations, Vercel.

**Spec:** `docs/superpowers/specs/2026-12-16-ks-bank-reconcile-design.md`

## Global Constraints

- Money is integer **satang** everywhere in code (`toSatang("76,227.00") === 7622700`); DB columns `numeric(14,2)`; display `#,##0.00`.
- Dates in code are ISO CE `yyyy-mm-dd`; journal dates are Buddhist Era (`02/06/2569` → `2026-06-02`).
- CSV decoding: `new TextDecoder('windows-874')`.
- Book from report header `รายวันจาก  NN จ่าย`: `09`=TAX, `10`=SHIPPING, `11`=DO, `12`=BL, `13`=DEM — never from filename.
- KS line = account name starts with `KS-S/A`. Voucher `ksAmount` = KS credits − KS debits; only vouchers with `ksAmount > 0` are matched.
- Job ref regex: `/(?:SH)?(?:SI|AI|SE|AE|TS)\d{8}/g`; a line with 0 or >1 refs belongs to group `null`.
- Only statement **withdrawals** (`direction: 'out'`) are match targets; deposits are used only for `found_as_deposit`.
- Default `maxWindowDays = 7`; bank subset ≤ 6 txns; multi-voucher ≤ 4 vouchers.
- A bank txn may belong to at most one match.
- Bank account: `284-1-35535-3` (ledger spells it `284-1355-35-3`).
- UI: direction C tokens from spec §6.1 (bg `#EEF1F5`, surface `#FFFFFF`, ink `#14325C`, muted `#5B6B82`, ok `#0F766E`, split `#2563EB`, ambiguous `#B45309`, missing `#B91C1C`), font Noto Sans Thai, tabular numerals, status always has text/symbol not only color.
- Copy is Thai, sentence-style, buttons say exactly what they do ("จับคู่", "ยกเลิกคู่", "Export Excel").
- Real June files are financial data: keep them in `fixtures/2569-06/` which is **git-ignored**; tests that need them use `describe.skipIf(!existsSync(...))`.

## Review Focus

1. Uploading a statement for another account or another month than chosen → refuse before matching, saying which (Task 8, `validateUpload` tests).
2. A CSV that is not a journal report (wrong export, UTF-8 re-saved by Excel, missing header) → clear error naming the file, never a silent empty book (Task 2 test `rejects non-journal csv`).
3. Same book uploaded twice, or a book missing → duplicate blocked; missing book shown as a warning but run allowed (Task 8 tests).
4. Manual match using a bank txn already in another match, or with a non-zero difference → refused with a message; statuses stay consistent after unmatch → rematch (Task 9 tests).
5. A PDF that yields 0 transactions or whose totals disagree with its footer (scanned/locked/other bank) → error, no run created (Task 3 test `throws when summary disagrees`).

---

## File Structure

```
src/lib/money.ts                 toSatang, formatBaht
src/lib/types.ts                 shared domain types (below)
src/lib/parse/ledger.ts          parseLedgerCsv
src/lib/parse/statement.ts       parseStatementPdf
src/lib/match/jobs.ts            jobParts
src/lib/match/engine.ts          reconcile (stages, tie-breakers, statuses)
src/lib/match/subset.ts          findSubsets (satang DP/backtracking)
src/lib/excel/export.ts          buildWorkbook
src/lib/db/*.ts                  Supabase access (runs, save, load, carry-forward, manual match)
src/app/(auth)/login/page.tsx
src/app/runs/page.tsx            run list
src/app/runs/new/page.tsx        upload
src/app/runs/[id]/page.tsx       results (direction C)
src/app/api/runs/route.ts        POST create run
src/app/api/runs/[id]/matches/route.ts         POST manual match
src/app/api/runs/[id]/matches/[matchId]/route.ts DELETE unmatch
src/app/api/runs/[id]/export/route.ts          GET xlsx
src/components/*                 MatchRow, StatusTabs, ManualMatchBar
supabase/migrations/0001_init.sql
fixtures/2569-06/                (git-ignored) the 6 real files
tests/**/*.test.ts
```

### Shared types (`src/lib/types.ts`, created in Task 1, used by all)

```ts
export type Book = 'TAX' | 'SHIPPING' | 'DO' | 'BL' | 'DEM';
export interface VoucherLine { accountCode: string; accountName: string; description: string; debit: number; credit: number } // satang
export interface Voucher { key: string /* `${book}:${docNo}` */; book: Book; docNo: string; docDate: string; ksAmount: number; lines: VoucherLine[]; carriedFromRunId?: string }
export interface LedgerFile { book: Book; vouchers: Voucher[] /* all, incl. ksAmount<=0 */; reportTotal: { debit: number; credit: number; docCount: number } }
export interface BankTxn { seq: number; date: string; time: string; amount: number; direction: 'out' | 'in'; balance: number; code: string; counterparty: string; counterpartyAcct: string }
export interface Statement { account: string; from: string; to: string; openingBalance: number; txns: BankTxn[]; summary: { outCount: number; outTotal: number; inCount: number; inTotal: number } }
export interface JobPart { voucherKey: string; jobRef: string | null; amount: number }
export type Method = 'whole' | 'split' | 'subset' | 'multi' | 'manual';
export interface MatchItem { voucherKey: string; jobRef: string | null; bankSeq: number; amount: number }
export interface Match { method: Method; items: MatchItem[] }
export type VoucherStatus = 'matched' | 'ambiguous' | 'found_as_deposit' | 'outstanding' | 'missing';
export interface PayeeHint { book: Book; counterpartyIncludes: string; mode: 'require' | 'forbid' }
export interface ReconcileOptions { maxWindowDays: number; periodEnd: string; payeeHints: PayeeHint[] }
export interface ReconcileResult { matches: Match[]; status: Record<string, VoucherStatus>; ambiguousCandidates: Record<string, number[][]>; depositHits: Record<string, number>; unmatchedBankSeqs: number[] }
```

Default payee hints: `{book:'TAX',counterpartyIncludes:'CUSTOMS',mode:'require'}` and the same text with `mode:'forbid'` for each of SHIPPING, DO, BL, DEM.

---

### Task 1: Scaffold, money helpers, fixtures

**Files:**
- Create: Next.js app at repo root, `src/lib/money.ts`, `src/lib/types.ts`, `vitest.config.ts`, `.gitignore` additions, `tests/money.test.ts`

**Interfaces:**
- Produces: `toSatang(s: string | number): number`, `formatBaht(satang: number): string`, all types above.

- [ ] **Step 1:** `git init`; `npx create-next-app@latest . --ts --app --tailwind --src-dir --eslint --use-npm` (folder already holds `docs/` and `.superpowers/`; move them aside if the CLI refuses, then back). `npm i -D vitest`; add `"test": "vitest run"`.
- [ ] **Step 2:** Append `.superpowers/`, `fixtures/`, `.env*.local` to `.gitignore`. Copy the 6 files from `C:\Users\User\Downloads` into `fixtures/2569-06/` named `TAX.csv`, `SHIPPING.csv`, `DO.csv`, `BL.csv`, `DEM.csv`, `statement.pdf`.
- [ ] **Step 3: Failing test** `tests/money.test.ts`:
```ts
expect(toSatang('76,227.00')).toBe(7622700);
expect(toSatang('1,900,000.00')).toBe(190000000);
expect(toSatang('0.1')).toBe(10);
expect(toSatang(3890.95)).toBe(389095);
expect(formatBaht(2406420)).toBe('24,064.20');
expect(formatBaht(-24142)).toBe('-241.42');
```
- [ ] **Step 4:** `npm test -- tests/money.test.ts` → FAIL (not defined).
- [ ] **Step 5:** Implement in `src/lib/money.ts` (strip commas, `Math.round(x*100)`), create `src/lib/types.ts` as above.
- [ ] **Step 6:** `npm test -- tests/money.test.ts` → PASS.
- [ ] **Step 7:** Commit `chore: scaffold next app, money helpers, shared types`.

### Task 2: Journal CSV parser

**Files:** Create `src/lib/parse/ledger.ts`, `tests/parse/ledger.test.ts`

**Interfaces:**
- Consumes: `toSatang`, types.
- Produces: `parseLedgerCsv(bytes: ArrayBuffer | Uint8Array, fileName: string): LedgerFile`; `class LedgerParseError extends Error { fileName: string }`.

Rules (spec §3): voucher header row has col1 matching `\d\d/\d\d/\d{4}`, col2 doc no, col3 description; line rows have col4 matching `^\d{4}-`; skip `รวม`, `---`, column-header and repeated page-header rows (a voucher may continue after a page header); zero-line vouchers are kept with `ksAmount = 0`. Footer row with `รวมทั้งสิ้น` gives `docCount` (col1) and totals (col11/col12). After parsing, throw `LedgerParseError` if Σdebit ≠ footer debit, Σcredit ≠ footer credit, or voucher count ≠ docCount; also throw if no `รายวันจาก NN` header or NN unknown.

- [ ] **Step 1: Failing tests** (skip if fixtures missing):
```ts
const tax = parseLedgerCsv(read('TAX.csv'), 'TAX.csv');
expect(tax.book).toBe('TAX');
expect(tax.vouchers).toHaveLength(45);
expect(tax.reportTotal.debit).toBe(785239200);
const v = tax.vouchers.find(v => v.docNo === 'PT690529001')!;
expect(v).toMatchObject({ key: 'TAX:PT690529001', docDate: '2026-06-02', ksAmount: 7622700 });
// spans page break: PT690604003 header on page 1, KS line on page 2
expect(tax.vouchers.find(v => v.docNo === 'PT690604003')!.ksAmount).toBe(3804900);

const dO = parseLedgerCsv(read('DO.csv'), 'x.csv');
expect(dO.book).toBe('DO');
const d = dO.vouchers.find(v => v.docNo === 'DD690602003')!;
expect(d.ksAmount).toBe(2406420);
expect(d.lines).toHaveLength(8); // lines = non-KS lines only
expect(dO.vouchers.find(v => v.docNo === 'DD690602002')!.ksAmount).toBe(0);

const dem = parseLedgerCsv(read('DEM.csv'), 'x.csv');
expect(dem.vouchers.find(v => v.docNo === 'DM690616001')!.ksAmount).toBeLessThanOrEqual(0); // KS debit reversal

const all = ['TAX','SHIPPING','DO','BL','DEM'].flatMap(b => parseLedgerCsv(read(`${b}.csv`), b).vouchers).filter(v => v.ksAmount > 0);
expect(all).toHaveLength(176);
expect(all.reduce((s, v) => s + v.ksAmount, 0)).toBe(1265279238);
```
  Plus `rejects non-journal csv`: `parseLedgerCsv(new TextEncoder().encode('a,b\n1,2'), 'bad.csv')` throws `LedgerParseError` with `fileName === 'bad.csv'`; and a fixture copy with one footer total altered throws.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: parse journal csv reports`.

### Task 3: Statement PDF parser

**Files:** Create `src/lib/parse/statement.ts`, `tests/parse/statement.test.ts`

**Interfaces:**
- Produces: `parseStatementPdf(bytes: Uint8Array): Promise<Statement>`; `class StatementParseError extends Error`.

Approach: `pdfjs-dist/legacy/build/pdf.mjs`, `getTextContent()` per page, join items in stream order breaking on `hasEOL` (equivalent to `pdftotext -raw`). Row pattern = line `dd/mm/yyyy`, next line `hh:mm:ss`, next line `amount balance code`; following lines up to the channel line hold counterparty name and `: X######`/`: ##########` account. Opening balance from `<amount> B/F`. Direction: `prevBalance − balance === amount` → `out`, `balance − prevBalance === amount` → `in`, else throw. Thai text is unreadable in this PDF — use only ASCII fields. Summary: the footer totals/counts on the last page. Throw `StatementParseError` if 0 txns or counts/totals ≠ summary.

- [ ] **Step 1: Failing tests:**
```ts
const st = await parseStatementPdf(read('statement.pdf'));
expect(st.account).toBe('284-1-35535-3');
expect([st.from, st.to]).toEqual(['2026-06-01', '2026-06-30']);
expect(st.openingBalance).toBe(48945750);
const out = st.txns.filter(t => t.direction === 'out');
expect(out).toHaveLength(619);
expect(out.reduce((s, t) => s + t.amount, 0)).toBe(2265685221);
expect(st.txns.filter(t => t.direction === 'in')).toHaveLength(305);
expect(st.txns[0]).toMatchObject({ seq: 1, date: '2026-06-02', time: '08:49:22', amount: 7622700, direction: 'out', code: 'TW' });
expect(st.txns[0].counterparty).toContain('CUSTOMS');
expect(st.txns.find(t => t.amount === 58069476)!.direction).toBe('in');
```
  Plus `throws when summary disagrees`: call the internal `assembleStatement(lines: string[])` (export it) with the fixture's lines minus one txn block → throws `StatementParseError`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: parse krungsri statement pdf`.

### Task 4: Job parts + matcher stages `whole` and `split`

**Files:** Create `src/lib/match/jobs.ts`, `src/lib/match/engine.ts`, `tests/match/engine.test.ts`

**Interfaces:**
- Consumes: types, parsers (fixture tests only).
- Produces: `jobParts(v: Voucher): JobPart[]` (groups non-KS lines by job ref, amount = Σ(debit−credit), drops 0-amount groups); `reconcile(vouchers: Voucher[], txns: BankTxn[], opts: ReconcileOptions): ReconcileResult`; `DEFAULT_PAYEE_HINTS: PayeeHint[]`.

Engine skeleton (later tasks add stages inside the same loop):
```
for w in 0..opts.maxWindowDays:
  stage whole(w); stage split(w)        // Task 5 adds multi(w), subset(w)
then statuses
```
Candidate for (amount, docDate, w): unused `out` txn, equal amount, `|date − docDate| ≤ w`, passes payee hints (`require` → counterparty includes text; `forbid` → must not). Carried vouchers (`carriedFromRunId` set) ignore the window: any date ≥ docDate, earliest first.
Tie-break when one amount has several candidates within the same w: gather all unresolved vouchers/parts needing that amount on that date; if counts equal, pair in doc-no order with txns in time order; otherwise leave for later and, if still unresolved after w = max, status `ambiguous` with `ambiguousCandidates[key]` = candidate seq sets.
`split`: only if no `null` group, ≥2 groups, Σ = ksAmount, and every group finds a candidate; else release all.

- [ ] **Step 1: Failing tests** (synthetic, always run):
```ts
// whole, same day beats ±1
reconcile([V('TAX:A','2026-06-02',7622700)], [T(1,'2026-06-01',7622700,'THE CUSTOMS D'), T(2,'2026-06-02',7622700,'THE CUSTOMS D')], opts)
  → matches[0] = {method:'whole', items:[{voucherKey:'TAX:A', bankSeq:2, ...}]}
// payee forbid: SHIPPING 5,000 never matches a CUSTOMS txn
// tie-break by order: vouchers SH:1, SH:2 (5,000 each, same day) + txns at 09:00 and 10:00 → SH:1↔09:00, SH:2↔10:00
// ambiguity: 1 voucher 5,000 + 2 txns 5,000 same day → status 'ambiguous', ambiguousCandidates has 2 sets
// split release: one part unmatched → no split match, both txns stay unused
```
  Fixture tests (skipIf missing):
```ts
// 2121-01 line cites two refs (SHSI26050171 + SI26030026) → null group, so split must NOT fire here
expect(Object.fromEntries(jobParts(dd690602003).map(p => [p.jobRef ?? 'null', p.amount])))
  .toEqual({ SHSI26050138: 700000, SHSI26050172: 680000, SHSI26050171: 390100, SI26030026: 608737, null: 27583 });
const r = reconcile(all176, statement.txns, { maxWindowDays: 7, periodEnd: '2026-06-30', payeeHints: DEFAULT_PAYEE_HINTS });
expect(statusOf(r,'TAX:PT690529001')).toBe('matched');
expect(r.matches.filter(m => m.method === 'split').length).toBeGreaterThan(0);
expect(matchedCount(r)).toBeGreaterThanOrEqual(140); // prototype got 144 with simpler rules
```
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: matcher whole/split stages with date windows and tie-breakers`.

### Task 5: Matcher `multi`, `subset`, and unmatched statuses

**Files:** Create `src/lib/match/subset.ts`; Modify `src/lib/match/engine.ts`; Test `tests/match/subset.test.ts`, extend `tests/match/engine.test.ts`

**Interfaces:**
- Produces: `findSubsets(values: number[], target: number, maxSize: number, limit = 2): number[][]` (index sets; stops after `limit` solutions so callers detect ambiguity).

Stages inside the w loop, after split:
- `multi(w)`: unmatched vouchers of the same book and same docDate, 2–4 of them, Σ ksAmount = one candidate txn (window w, payee hints).
- `subset(w)`: per unmatched voucher, (a) subset of its job parts (≥2) whose Σ equals one candidate txn — repeat until no more; remaining parts then matched 1:1 as `split`-style items; (b) else subset of ≤6 unused `out` txns dated `docDate … docDate+w` (pool capped to 30 nearest by date) summing to ksAmount. Exactly one solution → match `subset`; >1 → `ambiguous`.
Statuses after the loop: matched → `matched`; ambiguous → `ambiguous`; else an `in` txn with amount = ksAmount within ±7 days → `found_as_deposit` (+ `depositHits[key]=seq`); else docDate within the last 7 days of `periodEnd` → `outstanding`; else `missing`. `unmatchedBankSeqs` = unused `out` seqs.

- [ ] **Step 1: Failing tests:**
```ts
expect(findSubsets([700000,680000,417683,608737,5000], 2406420, 6)).toEqual([[0,1,2,3]]);
expect(findSubsets([500000,500000,500000], 1000000, 6).length).toBe(2);
```
  Fixture:
```ts
const tax = r.matches.find(m => m.items.some(i => i.voucherKey === 'TAX:PT690615007'))!;
expect(tax.method).toBe('multi');
expect(new Set(tax.items.map(i => i.bankSeq)).size).toBe(1); // one 206,023.00 transfer
const dd = r.matches.find(m => m.items.some(i => i.voucherKey === 'DO:DD690602003'))!;
expect(dd.method).toBe('subset');
expect(dd.items.map(i => i.amount).sort((a,b)=>a-b)).toEqual([417683, 608737, 680000, 700000]); // bank side
expect(statusOf(r,'BL:BL690610002')).toBe('found_as_deposit');
for (const k of ['DEM:DM690629001','DEM:DM690629002','DEM:DM690629003','TAX:PT690629005']) expect(statusOf(r,k)).toBe('outstanding');
expect(matchedCount(r)).toBeGreaterThan(150);
// invariants
const seqs = r.matches.flatMap(m => [...new Set(m.items.map(i => i.bankSeq))]);
expect(new Set(seqs).size).toBe(seqs.length);                       // each txn used once
for (const m of r.matches) for (const key of new Set(m.items.map(i=>i.voucherKey)))
  expect(sumItems(m, key)).toBe(voucher(key).ksAmount);              // per voucher totals exact
```
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS. Print and paste the per-book/per-status counts into the commit message.
- [ ] **Step 5:** Commit `feat: matcher multi/subset stages and unmatched statuses`.

### Task 6: Excel export

**Files:** Create `src/lib/excel/export.ts`, `tests/excel/export.test.ts`

**Interfaces:**
- Produces: `buildWorkbook(input: { period: string; vouchers: Voucher[]; txns: BankTxn[]; result: ReconcileResult; manualBy?: Record<number, string> }): Promise<Buffer>`; `exportFileName(period: string): string` → `KS-Recon-2026-06.xlsx`.

Sheets and columns exactly per spec §7: `สรุป`, `จับคู่แล้ว`, `บัญชีไม่มีคู่` (with status in Thai: กำกวม / เจอเป็นเงินเข้า / ค้างเคลียร์ / ไม่มีคู่, and "ยกมาจาก YYYY-MM"), `ธนาคารไม่มีคู่`. Money cells are numbers (baht, not satang) with `#,##0.00`; dates are real Date cells.

- [ ] **Step 1: Failing test:** build from a 3-voucher synthetic result; read back with `exceljs`: sheet names equal the 4 above; `จับคู่แล้ว` row 2 col "ยอด" is number `76227` with numFmt `#,##0.00`; `บัญชีไม่มีคู่` contains `ค้างเคลียร์`; `exportFileName('2026-06') === 'KS-Recon-2026-06.xlsx'`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: excel export`.

### Task 7: Supabase schema, auth, data access, carry-forward

**Files:** Create `supabase/migrations/0001_init.sql`, `src/lib/db/client.ts`, `src/lib/db/runs.ts`, `src/middleware.ts`, `src/app/(auth)/login/page.tsx`, `.env.example`, `tests/db/carry.test.ts`

**Interfaces:**
- Produces:
  - `createServerClient()` (cookie-based, `@supabase/ssr`)
  - `saveRun(input: { period: string; files: {kind: Book|'STATEMENT'; name: string; bytes: Uint8Array}[]; vouchers: Voucher[]; statement: Statement; result: ReconcileResult; windowDays: number }): Promise<string /* runId */>`
  - `loadRun(runId: string): Promise<{ run: RunRow; vouchers: Voucher[]; txns: BankTxn[]; result: ReconcileResult }>`
  - `listRuns(): Promise<RunRow[]>` (`RunRow = { id, period, createdAt, matched, total, status }`)
  - `loadCarryOver(period: string): Promise<Voucher[]>` — vouchers with status `outstanding|missing` and `cleared_in_run_id is null` from the latest run of the previous period, `carriedFromRunId` set.
  - `pickCarryOver(prevVouchers: (Voucher & {status: VoucherStatus; clearedInRunId: string|null})[]): Voucher[]` — pure, tested.

Schema = spec §8 tables plus `vouchers.cleared_in_run_id uuid null`, `voucher_lines`, `bank_txns`, `matches`, `match_items` with `unique(run_id, bank_txn_id)` on `match_items` via a `run_id` column; FKs indexed; `numeric(14,2)`; RLS enabled on all tables with policy `auth.role() = 'authenticated'` for select/insert/update/delete. Storage bucket `sources` (private), path `{runId}/{kind}-{name}`, store `sha256`. Auth: email magic link; disable sign-ups in Supabase dashboard (document in README); middleware redirects unauthenticated users to `/login`. Supabase project region: Singapore.

- [ ] **Step 1: Failing test** for `pickCarryOver`: given 4 vouchers (outstanding/uncleared, missing/uncleared, outstanding/cleared, matched) → returns the first two with `carriedFromRunId` set.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement migration + db module + login + middleware. **Step 4:** `npm test` PASS; `supabase db reset` (local) applies cleanly.
- [ ] **Step 5:** Manual check: unauthenticated `GET /runs` redirects to `/login`.
- [ ] **Step 6:** Commit `feat: supabase schema, auth, run persistence, carry-forward`.

### Task 8: Upload page and create-run API

**Files:** Create `src/lib/upload/validate.ts`, `src/app/api/runs/route.ts`, `src/app/runs/new/page.tsx`, `tests/upload/validate.test.ts`

**Interfaces:**
- Consumes: parsers, `reconcile`, `DEFAULT_PAYEE_HINTS`, `saveRun`, `loadCarryOver`.
- Produces: `validateUpload(period: string, ledgers: LedgerFile[], statement: Statement): { errors: string[]; warnings: string[] }`; `POST /api/runs` (multipart: `period`, `files[]`) → `{ runId }` or `400 { errors, warnings }`.

Rules: error if statement account ≠ `284-1-35535-3` ("Statement นี้เป็นของบัญชี X ไม่ใช่ 284-1-35535-3"); error if statement `from/to` month ≠ period; error if a book appears twice ("อัปโหลดเล่ม DO ซ้ำ 2 ไฟล์"); error if no CSV; warning per missing book ("ไม่มีไฟล์เล่ม BL"); parser errors surface with file name. Page: month picker, drop zone for 6 files, per-file detected book + total-check result, warnings, button "เริ่มจับคู่"; on success navigate to `/runs/{id}`.

- [ ] **Step 1: Failing tests** for each rule above (exact messages).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual: upload June fixtures → redirected to results; re-upload same month creates a second run.
- [ ] **Step 6:** Commit `feat: upload page and create-run api`.

### Task 9: Results page (direction C) + manual match / unmatch

**Files:** Create `src/app/runs/[id]/page.tsx`, `src/components/StatusTabs.tsx`, `src/components/MatchRow.tsx`, `src/components/ManualMatchBar.tsx`, `src/lib/match/manual.ts`, `src/app/api/runs/[id]/matches/route.ts`, `src/app/api/runs/[id]/matches/[matchId]/route.ts`, `tests/match/manual.test.ts`; Modify `src/app/globals.css` / Tailwind theme with the §6.1 tokens.

**Interfaces:**
- Produces: `applyManualMatch(state: {vouchers: Voucher[]; txns: BankTxn[]; result: ReconcileResult}, sel: {voucherKeys: string[]; bankSeqs: number[]}): ReconcileResult` (throws `'ส่วนต่างต้องเป็น 0.00'` or `'รายการธนาคาร #n ถูกจับคู่แล้ว'`); `removeMatch(state, matchIndex): ReconcileResult` (re-derives statuses for the freed vouchers with the same rules as Task 5, no re-matching). API routes persist via db module.

UI per spec §6/§6.1: summary counts; pill tabs ทั้งหมด / จับได้ / กำกวม / เจอเป็นเงินเข้า / ค้างเคลียร์ / ไม่มีคู่ / ธนาคารไม่มีคู่; 3-column grid with 4px status bar and link label (ตรง / แตก N / หลายใบ / ? / ✕); click "แตก N" expands per-job lines; unmatched right side = dashed red box "ไม่เจอใน Statement · ติ๊กรายการเพื่อจับเอง"; ambiguous shows candidate sets as choices; checkboxes on both sides feed `ManualMatchBar` showing left Σ, right Σ, difference, "จับคู่" enabled only at 0.00; each match has "ยกเลิกคู่"; "ยกมาจาก YYYY-MM" badge on carried vouchers; filter by book/date/amount; focus visible; grid stacks below 768px.

- [ ] **Step 1: Failing tests** for `applyManualMatch` (sum mismatch throws, reused seq throws, success sets status `matched` and method `manual`) and `removeMatch` (freed outstanding voucher returns to `outstanding`, freed txn returns to `unmatchedBankSeqs`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement logic, routes, UI. **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual in browser with June run: tabs counts add up to 176; expand DD690602003 shows 4 bank lines; manually match one missing voucher, unmatch it, statuses return.
- [ ] **Step 6:** Commit `feat: results page with manual matching`.

### Task 10: Run list, export route, deploy

**Files:** Create `src/app/runs/page.tsx`, `src/app/api/runs/[id]/export/route.ts`, `README.md`; Modify `src/app/page.tsx` (redirect to `/runs`)

**Interfaces:** Consumes `listRuns`, `loadRun`, `buildWorkbook`, `exportFileName`.

- [ ] **Step 1:** Run list: period, created at, matched x/y, link; button "+ รอบใหม่". Export route returns xlsx with `Content-Disposition: attachment; filename="KS-Recon-2026-06.xlsx"`; results page button "Export Excel" points to it.
- [ ] **Step 2:** README: env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`), Singapore region, disable sign-ups + invite users, `supabase db push`, Vercel deploy.
- [ ] **Step 3:** `npm run build` succeeds; `npm test` all PASS; manual: export June run, open in Excel, 4 sheets, numbers formatted.
- [ ] **Step 4:** Commit `feat: run list, excel export route, readme`.

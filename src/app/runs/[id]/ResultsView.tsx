'use client';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { formatBaht } from '@/lib/money';
import { METHOD_TH, STATUS_TH } from '@/lib/labels';
import { BOOKS, type BankTxn, type Book, type Match, type ReconcileResult, type Voucher, type VoucherStatus } from '@/lib/types';

export interface ViewData {
  runId: string;
  period: string;
  vouchers: Omit<Voucher, 'lines'>[];
  txns: BankTxn[];
  result: Omit<ReconcileResult, 'matches'> & { matches: (Match & { id: string })[] };
}

type Tab = 'all' | VoucherStatus | 'bank';
const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'matched', label: STATUS_TH.matched },
  { key: 'ambiguous', label: STATUS_TH.ambiguous },
  { key: 'outstanding', label: STATUS_TH.outstanding },
  { key: 'missing', label: STATUS_TH.missing },
  { key: 'bank', label: 'ธนาคารไม่มีคู่' },
];
const TONE: Record<VoucherStatus, string> = { matched: 'text-ok', ambiguous: 'text-ambiguous', outstanding: 'text-ambiguous', missing: 'text-missing' };
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// module level: defined inside ResultsView, React would remount every row on each render
function VoucherLine({ v }: { v: Omit<Voucher, 'lines'> }) {
  return (
    <span className="flex flex-1 items-baseline gap-x-3">
      <span className="w-16 shrink-0 text-xs text-muted">{v.book}</span>
      <span className="flex flex-wrap gap-x-3">
        <span className="font-medium">{v.docNo}</span><span className="text-muted">{dmy(v.docDate)}</span>
        {v.carriedFromPeriod && <span className="text-xs text-ambiguous">ยกมาจาก {v.carriedFromPeriod}</span>}
      </span>
      <span className="num ml-auto">{formatBaht(v.ksAmount)}</span>
    </span>
  );
}

function TxnLine({ t }: { t: BankTxn }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-3">
      <span className="text-muted">{dmy(t.date)} {t.time.slice(0, 5)}</span>
      <span className="num font-medium">{formatBaht(t.amount)}</span>
      <span className="truncate">{t.counterparty}</span>
    </span>
  );
}

export function ResultsView({ data }: { data: ViewData }) {
  const router = useRouter();
  const { vouchers, txns, result } = data;
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [book, setBook] = useState<Book | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pickV, setPickV] = useState<Set<string>>(new Set());
  const [pickT, setPickT] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());

  const bySeq = useMemo(() => new Map(txns.map((t) => [t.seq, t])), [txns]);
  const byKey = useMemo(() => new Map(vouchers.map((v) => [v.key, v])), [vouchers]);
  // filters chosen by the user: book and voucher/withdrawal date range (ISO yyyy-mm-dd from <input type=date>)
  const inDate = (d: string) => (!from || d >= from) && (!to || d <= to);
  const inV = (v: Omit<Voucher, 'lines'>) => (!book || v.book === book) && inDate(v.docDate);
  const fv = vouchers.filter(inV);
  const freeAll = result.unmatchedBankSeqs.map((s) => bySeq.get(s)!).filter((t) => inDate(t.date));
  const count = (s: Tab) => (s === 'all' ? fv.length : s === 'bank' ? freeAll.length : fv.filter((v) => result.status[v.key] === s).length);
  const matchedAmt = fv.filter((v) => result.status[v.key] === 'matched').reduce((a, v) => a + v.ksAmount, 0);
  const totalAmt = fv.reduce((a, v) => a + v.ksAmount, 0);
  const filtered = Boolean(book || from || to);

  const q = query.trim().toLowerCase();
  const hitV = (v: Omit<Voucher, 'lines'>) => !q || v.docNo.toLowerCase().includes(q) || formatBaht(v.ksAmount).includes(q);
  const hitT = (t: BankTxn) => !q || t.counterparty.toLowerCase().includes(q) || formatBaht(t.amount).includes(q);

  const matchRows = result.matches.filter((m) => (tab === 'all' || tab === 'matched') && m.items.some((i) => inV(byKey.get(i.voucherKey)!))
    && (m.items.some((i) => hitV(byKey.get(i.voucherKey)!) || hitT(bySeq.get(i.bankSeq)!) || Boolean(q && i.jobRef?.toLowerCase().includes(q)))));
  const openRows = fv.filter((v) => result.status[v.key] !== 'matched' && (tab === 'all' || tab === result.status[v.key]) && hitV(v));
  // one list, oldest first (voucher date, then voucher number); a pair sorts by its earliest voucher
  const rows = [
    ...openRows.map((v) => ({ kind: 'open' as const, v, date: v.docDate, doc: v.docNo })),
    ...matchRows.map((m) => {
      const vs = m.items.map((i) => byKey.get(i.voucherKey)!).sort((a, b) => a.docDate.localeCompare(b.docDate) || a.docNo.localeCompare(b.docNo));
      return { kind: 'match' as const, m, date: vs[0].docDate, doc: vs[0].docNo };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.doc.localeCompare(b.doc));
  const freeTxns = freeAll.filter(hitT).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const sumV = [...pickV].reduce((a, k) => a + (byKey.get(k)?.ksAmount ?? 0), 0);
  const sumT = [...pickT].reduce((a, s) => a + (bySeq.get(s)?.amount ?? 0), 0);
  const toggle = <T,>(set: Set<T>, x: T, fn: (s: Set<T>) => void) => { const n = new Set(set); if (n.has(x)) n.delete(x); else n.add(x); fn(n); };

  async function call(method: 'POST' | 'DELETE', body?: object, qs = '') {
    setBusy(true);
    setError('');
    const res = await fetch(`/api/runs/${data.runId}/matches${qs}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(json.error ?? 'บันทึกไม่สำเร็จ'); return; }
    setPickV(new Set());
    setPickT(new Set());
    router.refresh();
  }

  const renderOpen = (v: Omit<Voucher, 'lines'>) => {
    const s = result.status[v.key];
    const cands = result.ambiguousCandidates[v.key];
    const dep = result.depositHits[v.key] ? bySeq.get(result.depositHits[v.key]) : undefined;
    return (
      <li key={v.key} className="grid gap-3 px-4 py-3 md:grid-cols-[1fr_7rem_1.3fr]">
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={pickV.has(v.key)} onChange={() => toggle(pickV, v.key, setPickV)} aria-label={`เลือกใบ ${v.docNo}`} className="mt-1" />
          <VoucherLine v={v} />
        </label>
        <span className={`self-start text-center text-sm font-medium ${TONE[s]}`}>{s === 'ambiguous' ? '?' : s === 'missing' ? '✕' : '…'} {STATUS_TH[s]}</span>
        <div className={`rounded-md border border-dashed px-3 py-2 text-sm ${s === 'missing' ? 'border-missing' : 'border-ambiguous'}`}>
          {cands ? (
            <div className="flex flex-col gap-2">
              <span>ยอดนี้ตรงกับหลายชุด เลือกชุดที่ถูก:</span>
              {cands.map((set, k) => (
                <div key={k} className="flex items-start justify-between gap-2">
                  <div className="flex flex-col">{set.map((seq) => <TxnLine key={seq} t={bySeq.get(seq)!} />)}</div>
                  <button disabled={busy} onClick={() => call('POST', { voucherKeys: [v.key], bankSeqs: set })} className="btn-ghost shrink-0">เลือกชุดนี้</button>
                </div>
              ))}
            </div>
          ) : s === 'outstanding' ? (
            <span>ลงวันที่ใกล้สิ้นเดือน น่าจะโอนเดือนถัดไป ระบบจะยกไปจับกับ Statement เดือนหน้าให้</span>
          ) : (
            <span>ไม่พบยอดนี้ในรายการถอน เลือกรายการถอนในแท็บ “ธนาคารไม่มีคู่” แล้วกดจับคู่ หรือตรวจการลงบัญชี</span>
          )}
          {dep && <p className="mt-1 text-xs text-muted">มีเงินเข้ายอดเท่ากัน {dmy(dep.date)} {dep.time.slice(0, 5)} จาก {dep.counterparty}</p>}
        </div>
      </li>
    );
  };

  const renderMatch = (m: ViewData['result']['matches'][number]) => {
    const keys = [...new Set(m.items.map((i) => i.voucherKey))];
    const seqs = [...new Set(m.items.map((i) => i.bankSeq))];
    const many = m.items.length > 1;
    const isOpen = open.has(m.id);
    return (
      <li key={m.id} className="grid gap-3 px-4 py-3 md:grid-cols-[1fr_7rem_1.3fr]">
        <div className="flex flex-col gap-1">
          {keys.map((k) => <VoucherLine key={k} v={byKey.get(k)!} />)}
        </div>
        <div className="flex flex-col items-center gap-1 text-sm">
          {many ? (
            <button onClick={() => toggle(open, m.id, setOpen)} aria-expanded={isOpen} className={`rounded px-2 py-0.5 ${m.method === 'manual' ? 'text-ink' : 'text-split'} ring-1 ring-current`}>
              {METHOD_TH[m.method]} {seqs.length > 1 ? seqs.length : keys.length}
            </button>
          ) : <span className="rounded px-2 py-0.5 text-ok ring-1 ring-current">✓ {METHOD_TH[m.method]}</span>}
          <button disabled={busy} onClick={() => confirm('ยกเลิกคู่นี้?') && call('DELETE', undefined, `?matchId=${m.id}`)} className="text-xs text-muted underline hover:text-missing">ยกเลิกคู่</button>
        </div>
        <div className="flex flex-col gap-1">
          {seqs.map((s) => <TxnLine key={s} t={bySeq.get(s)!} />)}
          {isOpen && (
            <table className="mt-1 text-xs text-muted">
              <tbody>{m.items.map((i, k) => (
                <tr key={k}><td className="pr-3">{i.jobRef ?? byKey.get(i.voucherKey)!.docNo}</td><td className="num pr-3">{formatBaht(i.amount)}</td><td>→ {dmy(bySeq.get(i.bankSeq)!.date)} {bySeq.get(i.bankSeq)!.counterparty}</td></tr>
              ))}</tbody>
            </table>
          )}
          {m.createdBy && <span className="text-xs text-muted">จับโดย {m.createdBy}</span>}
        </div>
      </li>
    );
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 pb-28">
      <section className="mb-4 flex flex-wrap items-end gap-6 rounded-lg bg-surface px-5 py-4">
        <div>
          <p className="text-sm text-muted">จับคู่ได้</p>
          <p className="text-2xl font-bold"><span className="text-ok">{count('matched')}</span> / {fv.length} ใบ</p>
          {filtered && <p className="text-xs text-muted">ตามตัวกรอง</p>}
        </div>
        <div>
          <p className="text-sm text-muted">ยอดที่จับได้</p>
          <p className="num text-lg">{formatBaht(matchedAmt)} / {formatBaht(totalAmt)}</p>
        </div>
        <div className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden>
          <div className="h-full bg-ok" style={{ width: `${totalAmt ? (matchedAmt / totalAmt) * 100 : 0}%` }} />
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`rounded-md px-3 py-1.5 text-sm ${tab === t.key ? 'bg-ink text-white' : 'bg-surface hover:bg-line'}`}>
              {t.label} <span className="num opacity-70">{count(t.key)}</span>
            </button>
          ))}
        </div>
        <input aria-label="ค้นหา" placeholder="ค้นหาเลขที่ใบ เลขงาน ยอด หรือผู้รับ" value={query} onChange={(e) => setQuery(e.target.value)}
          className="ml-auto w-72 rounded-md border border-line bg-surface px-3 py-1.5 text-sm" />
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-muted">เล่ม</span>
          <select value={book} onChange={(e) => setBook(e.target.value as Book | '')} className="h-9 rounded-md border border-line bg-surface px-2">
            <option value="">ทุกเล่ม</option>
            {BOOKS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">ตั้งแต่วันที่</span>
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-md border border-line bg-surface px-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted">ถึงวันที่</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-md border border-line bg-surface px-2" />
        </label>
        {filtered && <button className="btn-ghost h-9" onClick={() => { setBook(''); setFrom(''); setTo(''); }}>ล้างตัวกรอง</button>}
        <span className="ml-auto text-muted">เรียงจากเก่าไปใหม่</span>
      </div>

      {error && <p role="alert" className="mb-3 rounded-md border-l-4 border-missing bg-red-50 px-4 py-2 text-missing">{error}</p>}

      {tab !== 'bank' && (
        <div className="overflow-hidden rounded-lg bg-surface">
          <div className="hidden grid-cols-[1fr_7rem_1.3fr] gap-3 border-b border-line px-4 py-2 text-sm text-muted md:grid">
            <span>ใบสำคัญ (เครดิต KS-S/A)</span><span className="text-center">การจับ</span><span>รายการถอนในธนาคาร</span>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((r) => (r.kind === 'open' ? renderOpen(r.v) : renderMatch(r.m)))}
            {!rows.length && <li className="px-4 py-10 text-center text-muted">ไม่มีรายการในแท็บนี้</li>}
          </ul>
        </div>
      )}

      {tab === 'bank' && (
        <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface">
          {freeTxns.map((t) => (
            <li key={t.seq}>
              <label className="flex items-center gap-3 px-4 py-2">
                <input type="checkbox" checked={pickT.has(t.seq)} onChange={() => toggle(pickT, t.seq, setPickT)} aria-label={`เลือกรายการถอน ${formatBaht(t.amount)}`} />
                <TxnLine t={t} />
                <span className="ml-auto text-xs text-muted">{t.code} {t.counterpartyAcct}</span>
              </label>
            </li>
          ))}
          {!freeTxns.length && <li className="px-4 py-10 text-center text-muted">ทุกรายการถอนมีคู่แล้ว</li>}
        </ul>
      )}

      {(pickV.size > 0 || pickT.size > 0) && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <span>ใบสำคัญ {pickV.size} ใบ <span className="num font-medium">{formatBaht(sumV)}</span></span>
            <span>รายการถอน {pickT.size} รายการ <span className="num font-medium">{formatBaht(sumT)}</span></span>
            <span className={sumV - sumT === 0 ? 'text-ok' : 'text-missing'}>ส่วนต่าง <span className="num font-medium">{formatBaht(sumV - sumT)}</span></span>
            <span className="text-xs text-muted">เลือกใบในแท็บสถานะ และรายการถอนในแท็บ “ธนาคารไม่มีคู่”</span>
            <div className="ml-auto flex gap-2">
              <button className="btn-ghost" onClick={() => { setPickV(new Set()); setPickT(new Set()); }}>ล้าง</button>
              <button className="btn-primary" disabled={busy || !pickV.size || !pickT.size || sumV !== sumT}
                onClick={() => call('POST', { voucherKeys: [...pickV], bankSeqs: [...pickT] })}>{busy ? 'กำลังบันทึก…' : 'จับคู่'}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

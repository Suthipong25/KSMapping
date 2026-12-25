'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** gzip a file in the browser (CSV shrinks ~90%) so a month's upload stays far under Vercel's 4.5 MB body cap; same name, server un-gzips. */
async function gzip(f: File): Promise<File> {
  if (typeof CompressionStream === 'undefined') return f; // old browser: send as is, server accepts both
  return new File([await new Response(f.stream().pipeThrough(new CompressionStream('gzip'))).blob()], f.name);
}

const BOOK_HINT = 'TAX · SHIPPING · DO · BL · DEM (ระบบอ่านเล่มจากหัวรายงาน ตั้งชื่อไฟล์อะไรก็ได้) หรือรายงานแยกประเภทบัญชี KS-S/A 1 ไฟล์';

export function UploadForm({ defaultPeriod }: { defaultPeriod: string }) {
  const router = useRouter();
  const [period, setPeriod] = useState(defaultPeriod);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  const add = (list: FileList | null) => {
    if (!list) return;
    const next = new Map(files.map((f) => [f.name, f]));
    for (const f of Array.from(list)) next.set(f.name, f);
    setFiles([...next.values()]);
    setErrors([]);
  };
  const pdfCount = files.filter((f) => /\.pdf$/i.test(f.name)).length;
  const csvCount = files.length - pdfCount;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    const body = new FormData();
    body.set('period', period);
    for (const f of await Promise.all(files.map(gzip))) body.append('files', f);
    const res = await fetch('/api/runs', { method: 'POST', body });
    const json = await res.json().catch(() => ({ errors: ['เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ'] }));
    setBusy(false);
    if (!res.ok) { setErrors(json.errors ?? ['สร้างรอบไม่สำเร็จ']); setWarnings(json.warnings ?? []); return; }
    router.push(`/runs/${json.runId}`);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6 rounded-lg bg-surface p-6">
      <div className="flex flex-col gap-1">
        <label htmlFor="period" className="font-medium">เดือนที่กระทบยอด</label>
        <input id="period" type="month" required value={period} onChange={(e) => setPeriod(e.target.value)} className="w-48 rounded-md border border-line px-3 py-2" />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="files" className="font-medium">ไฟล์</label>
        <label
          htmlFor="files"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}
          className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed border-line px-6 py-10 text-center hover:border-split"
        >
          <span>ลากไฟล์มาวาง หรือกดเพื่อเลือก</span>
          <span className="text-sm text-muted">CSV สมุดรายวัน: {BOOK_HINT}</span>
          <span className="text-sm text-muted">PDF Statement กรุงศรี 284-1-35535-3 ของเดือนเดียวกัน 1 ไฟล์</span>
        </label>
        <input id="files" type="file" multiple accept=".csv,.CSV,.pdf,.PDF" className="sr-only" onChange={(e) => add(e.target.files)} />
        {files.length > 0 && (
          <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
            {files.map((f) => (
              <li key={f.name} className="flex items-center justify-between px-3 py-2">
                <span>{f.name}</span>
                <span className="flex items-center gap-3 text-sm text-muted">
                  {/\.pdf$/i.test(f.name) ? 'Statement' : 'สมุดรายวัน'}
                  <button type="button" className="text-missing" onClick={() => setFiles(files.filter((x) => x !== f))}>เอาออก</button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">สมุดรายวัน {csvCount} ไฟล์ · Statement {pdfCount} ไฟล์</p>
      </div>

      {errors.length > 0 && (
        <div role="alert" className="rounded-md border-l-4 border-missing bg-red-50 px-4 py-3 text-missing">
          <p className="font-medium">ยังเริ่มจับคู่ไม่ได้</p>
          <ul className="list-disc pl-5">{errors.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {warnings.length > 0 && (
        <ul className="rounded-md border-l-4 border-ambiguous bg-amber-50 px-4 py-3 text-ambiguous">{warnings.map((x) => <li key={x}>{x}</li>)}</ul>
      )}

      <button className="btn-primary self-start" disabled={busy || pdfCount !== 1 || csvCount === 0}>
        {busy ? 'กำลังอ่านไฟล์และจับคู่…' : 'เริ่มจับคู่'}
      </button>
    </form>
  );
}

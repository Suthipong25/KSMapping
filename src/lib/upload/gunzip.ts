import { gunzipSync } from 'node:zlib';

/** Largest file accepted after decompression (a June statement is 270 KB). */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** The browser gzips uploads to stay under Vercel's 4.5 MB body cap; plain files (no gzip magic bytes) pass through. */
export function maybeGunzip(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes; // CSV and PDF never start with the gzip header
  try {
    return new Uint8Array(gunzipSync(bytes, { maxOutputLength: MAX_FILE_BYTES }));
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw new Error('ไฟล์ใหญ่เกิน 20 MB หลังคลายการบีบอัด');
    throw new Error('คลายไฟล์ไม่ได้ ไฟล์อาจเสียระหว่างอัปโหลด ลองอัปโหลดใหม่');
  }
}

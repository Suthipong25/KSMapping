import type { Method, VoucherStatus } from './types';
export const STATUS_TH: Record<VoucherStatus, string> = { matched: 'จับได้', ambiguous: 'กำกวม', outstanding: 'ค้างเคลียร์', missing: 'ไม่มีคู่' };
export const METHOD_TH: Record<Method, string> = { whole: 'ตรงยอด', split: 'แตกยอด', subset: 'ชุดยอด', multi: 'หลายใบ', manual: 'จับเอง' };

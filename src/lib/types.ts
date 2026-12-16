export type Book = 'TAX' | 'SHIPPING' | 'DO' | 'BL' | 'DEM';
export const BOOKS: Book[] = ['TAX', 'SHIPPING', 'DO', 'BL', 'DEM'];
/** Amounts are satang. `lines` holds the non-KS lines only. */
export interface VoucherLine { accountCode: string; accountName: string; description: string; debit: number; credit: number }
export interface Voucher { key: string; book: Book; docNo: string; docDate: string; ksAmount: number; lines: VoucherLine[]; carriedFromRunId?: string; carriedFromPeriod?: string; carriedFromVoucherId?: string }
export interface LedgerFile { book: Book; vouchers: Voucher[]; reportTotal: { debit: number; credit: number; docCount: number } }
export interface BankTxn { seq: number; date: string; time: string; amount: number; direction: 'out' | 'in'; balance: number; code: string; counterparty: string; counterpartyAcct: string }
export interface Statement { account: string; from: string; to: string; openingBalance: number; txns: BankTxn[]; summary: { outCount: number; outTotal: number; inCount: number; inTotal: number } }
export interface JobPart { voucherKey: string; jobRef: string | null; amount: number }
export type Method = 'whole' | 'split' | 'subset' | 'multi' | 'manual';
export interface MatchItem { voucherKey: string; jobRef: string | null; bankSeq: number; amount: number }
export interface Match { method: Method; items: MatchItem[]; createdBy?: string }
export type VoucherStatus = 'matched' | 'ambiguous' | 'outstanding' | 'missing';
export interface PayeeHint { book: Book; counterpartyIncludes: string; mode: 'require' | 'forbid' }
export interface ReconcileOptions { maxWindowDays: number; periodEnd: string; payeeHints: PayeeHint[] }
export interface ReconcileResult { matches: Match[]; status: Record<string, VoucherStatus>; ambiguousCandidates: Record<string, number[][]>; /** info only: a same-amount deposit near an unmatched voucher's date */ depositHits: Record<string, number>; unmatchedBankSeqs: number[] }

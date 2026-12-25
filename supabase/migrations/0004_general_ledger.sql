-- Accept the general ledger report: source file kind GL, voucher book OTHER (PV, PS, CL, ...)
alter table source_files drop constraint source_files_kind_check;
alter table source_files add constraint source_files_kind_check check (kind in ('TAX', 'SHIPPING', 'DO', 'BL', 'DEM', 'GL', 'STATEMENT'));
alter table vouchers drop constraint vouchers_book_check;
alter table vouchers add constraint vouchers_book_check check (book in ('TAX', 'SHIPPING', 'DO', 'BL', 'DEM', 'OTHER'));

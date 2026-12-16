# KSMapping

กระทบยอดบัญชีกรุงศรี **284-1-35535-3** (`1113-10 KS-S/A 284-1355-35-3`) รายเดือน:
เอาเครดิต KS-S/A จากสมุดรายวัน 5 เล่ม (TAX, SHIPPING, DO, BL, DEM) มาจับกับ **รายการถอน** ใน Statement PDF แล้ว Export เป็น Excel

- Design: `docs/superpowers/specs/2026-12-16-ks-bank-reconcile-design.md`
- Plan: `docs/superpowers/plans/2026-12-16-ks-bank-reconcile.md`

## Stack
Next.js 16 (App Router) · Supabase (Postgres, Storage, Auth) · pdfjs-dist · exceljs · Vitest

## ตั้งค่า Supabase (ครั้งเดียว)
1. สร้างโปรเจกต์ใน region **Southeast Asia (Singapore)**
2. Authentication → Sign In / Providers → Email: **ปิด "Allow new users to sign up"** (ระบบเชิญเท่านั้น)
3. Authentication → URL Configuration: ตั้ง Site URL และเพิ่ม `https://<โดเมน>/auth/callback` (และ `http://localhost:3000/auth/callback`)
4. รัน migration:
   ```
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   (หรือวาง `supabase/migrations/0001_init.sql` ใน SQL Editor)
5. เชิญผู้ใช้: Authentication → Users → Invite user

## Environment
คัดลอก `.env.example` เป็น `.env.local`:
```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

## รัน
```
npm install
npm run dev        # ใช้ wasm + webpack (เครื่องนี้ Smart App Control บล็อก native SWC)
npm test
```
เทสต์ที่ใช้ไฟล์จริงเดือน 6 จะรันเมื่อมีไฟล์ใน `fixtures/2569-06/` (`TAX.csv SHIPPING.csv DO.csv BL.csv DEM.csv statement.pdf`) โฟลเดอร์นี้ไม่เข้า git เพราะเป็นข้อมูลการเงิน

## Deploy (Vercel)
Import repo → ใส่ env 2 ตัวข้างบน → Deploy (Vercel ใช้ `next build` ปกติ)

## การใช้งาน
1. **รอบใหม่** → เลือกเดือน → ลาก CSV สมุดรายวัน (ชื่อไฟล์อะไรก็ได้ ระบบอ่านเล่มจากหัวรายงาน) + PDF Statement 1 ไฟล์ → **เริ่มจับคู่**
2. หน้าผล: แท็บ จับได้ / กำกวม / ค้างเคลียร์ / ไม่มีคู่ / ธนาคารไม่มีคู่
   - กำกวม: กด **เลือกชุดนี้** ที่ชุดที่ถูก
   - จับเอง: ติ๊กใบสำคัญ + รายการถอน ให้ส่วนต่าง 0.00 แล้วกด **จับคู่**
   - **ยกเลิกคู่** ได้ทุกคู่
3. **ดาวน์โหลด Excel**: 4 ชีต — สรุป, จับคู่แล้ว, บัญชีไม่มีคู่, ธนาคารไม่มีคู่
4. ใบค้างเคลียร์/ไม่มีคู่ของเดือนก่อน ถูกยกมาจับกับ Statement เดือนถัดไปอัตโนมัติ

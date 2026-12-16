import type { Metadata } from 'next';
import { Noto_Sans_Thai } from 'next/font/google';
import './globals.css';

const noto = Noto_Sans_Thai({ variable: '--font-noto-thai', subsets: ['thai', 'latin'], weight: ['400', '500', '700'] });

export const metadata: Metadata = {
  title: 'KSMapping · กระทบยอด KS-S/A',
  description: 'กระทบยอดเครดิต KS-S/A จากสมุดรายวัน 5 เล่ม กับรายการถอนใน Statement กรุงศรี',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="th" className={`${noto.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}

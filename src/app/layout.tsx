import type { Metadata } from 'next';
import { Itim } from 'next/font/google';
import './globals.css';

const itim = Itim({ variable: '--font-itim', subsets: ['thai', 'latin'], weight: '400' }); // Itim ships one weight; bold text is synthesized

export const metadata: Metadata = {
  title: 'KSMapping · กระทบยอด KS-S/A',
  description: 'กระทบยอดเครดิต KS-S/A จากสมุดรายวัน 5 เล่ม กับรายการถอนใน Statement กรุงศรี',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="th" className={`${itim.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EngJin ShareCar MY · Apple One Premier Family Manager",
  description:
    "Malaysia Region Apple One Premier 6-slot family subscription, auto-billing, receipt OCR, and 12-month amortization manager.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Element Compass · Pilot admin",
  robots: { index: false, follow: false, nocache: true },
};

/** Separate root layout for the internal admin area (not localized, never indexed). */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className="h-full antialiased">
      <body className="min-h-full bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Storyframe — Illustrated PDF Book Reader",
  description:
    "Upload any PDF book, highlight passages, and visualise them as storybook illustrations saved locally in your browser.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#f7f3eb] text-[#1f1b16]">
        {children}
      </body>
    </html>
  );
}

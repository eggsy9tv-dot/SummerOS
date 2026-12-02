import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Summer OS | Business workspace",
  description: "Orders, stock, payments and people in one place for Summer Preloved.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rental Portal | Rent Reduction & Lease Management",
  description:
    "Client rent reduction requests, government-standard lease details, vendor negotiation tracking, and rate-based invoicing.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#F5F6F8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans bg-[#F5F6F8] text-[#18181B] min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}

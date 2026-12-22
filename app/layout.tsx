import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { QueryProvider } from "@/lib/query-provider";
import { siteUrl } from "@/lib/site";

const url = siteUrl();

export const metadata: Metadata = {
  ...(url ? { metadataBase: new URL(url) } : {}),
  title: "ZARQA Fashion",
  description: "Toko fashion online — cepat, praktis, terpercaya.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col bg-neutral-50 text-neutral-900">
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { PwaSetup } from "@/components/PwaSetup";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import { QueryProvider } from "@/lib/query-provider";
import { siteUrl } from "@/lib/site";

const url = siteUrl();

export const metadata: Metadata = {
  ...(url ? { metadataBase: new URL(url) } : {}),
  title: "ZARQA Fashion",
  description: "Toko fashion online — cepat, praktis, terpercaya.",
  applicationName: "ZARQA",
  appleWebApp: { capable: true, title: "ZARQA", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

// Zoom stays allowed; "cover" lets the bottom bars sit clear of the home indicator.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#155448" };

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
          <PwaSetup />
        </QueryProvider>
      </body>
    </html>
  );
}

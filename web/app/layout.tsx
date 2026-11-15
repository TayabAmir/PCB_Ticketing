import type { Metadata, Viewport } from "next";
import { serverApi } from "@/lib/api";
import type { SiteInfo } from "@/lib/types";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";
import Header from "@/components/Header";

export async function generateMetadata(): Promise<Metadata> {
  const site = await serverApi<SiteInfo>("/site");
  return {
    title: site?.site_name ?? "Pakistan Cricket Tickets",
    description: `Official digital tickets for matches${site?.venue ? ` at ${site.venue}${site.city ? `, ${site.city}` : ""}` : ""}.`,
    manifest: "/manifest.webmanifest",
    icons: { icon: [{ url: "/pcb-logo.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/icon-192.png" },
  };
}
export const viewport: Viewport = { themeColor: "#01411C", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const site = await serverApi<SiteInfo>("/site");
  const place = site?.venue ? `${site.venue}${site.city ? `, ${site.city}` : ""}` : "";
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          {site?.demo_mode && <div className="demo-banner" role="note">Demo. Sample matches and fake payments only. Do not enter real personal or card details.</div>}
          <Header />
          {children}
          <footer className="footer"><div className="container">{site?.org_name ?? "Pakistan Cricket Board"} digital ticketing.{place ? ` ${place}.` : ""}</div></footer>
        </AuthProvider>
      </body>
    </html>
  );
}

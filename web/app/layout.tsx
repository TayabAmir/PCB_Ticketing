import type { Metadata, Viewport } from "next";
import "./globals.css";
import AuthProvider from "@/components/AuthProvider";
import Header from "@/components/Header";

export const metadata: Metadata = {
  title: "Pakistan Cricket Tickets",
  description: "Official digital tickets for matches at Gaddafi Stadium, Lahore.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
};
export const viewport: Viewport = { themeColor: "#01411C", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <Header />
          {children}
          <footer className="footer"><div className="container">Pakistan Cricket Board digital ticketing. Gaddafi Stadium, Lahore.</div></footer>
        </AuthProvider>
      </body>
    </html>
  );
}

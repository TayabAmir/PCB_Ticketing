import type { Metadata } from "next";

// The scanner installs as its own app ("PCB Gate") that opens straight to /gate.
export const metadata: Metadata = {
  title: "PCB Gate Scanner",
  manifest: "/gate.webmanifest",
  appleWebApp: { capable: true, title: "PCB Gate", statusBarStyle: "black-translucent" },
};

export default function GateLayout({ children }: { children: React.ReactNode }) { return children; }

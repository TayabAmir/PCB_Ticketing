"use client";
import { useMemo } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import { progress } from "./progress";

/** Same as Next's useRouter, but push/replace also run the top loading bar until the new page shows. */
export function useRouter() {
  const r = useNextRouter();
  return useMemo(() => {
    const moving = (href: string) => {
      const u = new URL(href, location.href);
      if (u.pathname !== location.pathname) progress.navStart();
    };
    return { ...r, push: (href: string, o?: Parameters<typeof r.push>[1]) => { moving(href); r.push(href, o); },
      replace: (href: string, o?: Parameters<typeof r.replace>[1]) => { moving(href); r.replace(href, o); } };
  }, [r]);
}

/** Full page load to another site (payment page): keep the bar running until the browser leaves. */
export function leaveTo(url: string) { progress.navStart(); window.location.href = url; }

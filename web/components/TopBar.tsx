"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { progress } from "@/lib/progress";

/** Thin green bar at the very top of the page. It runs while any API call or page change is in progress:
 * it races ahead, slows down as it waits, then fills and fades when everything has finished. */
export default function TopBar() {
  const el = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation | null>(null);
  const nav = useRef(false);
  const path = usePathname();

  useEffect(() => {
    const bar = el.current; if (!bar || !bar.animate) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let running = false;
    const run = () => {
      running = true; anim.current?.cancel();
      anim.current = bar.animate([{ transform: "scaleX(0)", opacity: 1 }, { transform: "scaleX(.9)", opacity: 1 }],
        { duration: reduce ? 1 : 8000, easing: "cubic-bezier(.08,.75,.25,1)", fill: "forwards" });
    };
    const finish = () => {
      if (!running) return; running = false;
      const from = getComputedStyle(bar).transform; anim.current?.cancel();
      anim.current = bar.animate([{ transform: from === "none" ? "scaleX(0)" : from, opacity: 1 }, { transform: "scaleX(1)", opacity: 1, offset: 0.5 }, { transform: "scaleX(1)", opacity: 0 }],
        { duration: reduce ? 1 : 420, easing: "ease-out", fill: "forwards" });
    };
    return progress.subscribe((busy) => (busy ? run() : finish()));
  }, []);

  // Page changes: start on a click of an internal link that goes to another page, stop when the new page is showing.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      if (!nav.current) { nav.current = true; progress.start(); setTimeout(() => { if (nav.current) { nav.current = false; progress.done(); } }, 10000); }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  useEffect(() => { if (nav.current) { nav.current = false; progress.done(); } }, [path]);

  return <div ref={el} className="loadbar" aria-hidden="true" />;
}

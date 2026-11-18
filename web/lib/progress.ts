/** Tiny global "something is loading" counter that drives the green bar at the top of the page.
 * api() calls start/done for every request unless it is marked quiet (background polling).
 * Page changes call navStart(); the bar's component calls navDone() once the new page is showing. */
type Listener = (busy: boolean) => void;
let pending = 0;
let nav: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l(pending > 0));

export const progress = {
  start() { pending += 1; if (pending === 1) emit(); },
  done() { pending = Math.max(0, pending - 1); if (pending === 0) emit(); },
  navStart() { if (nav) return; progress.start(); nav = setTimeout(progress.navDone, 15000); },  // safety stop if the page never changes
  navDone() { if (!nav) return; clearTimeout(nav); nav = null; progress.done(); },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};

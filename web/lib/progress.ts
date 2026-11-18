/** Tiny global "something is loading" counter that drives the green bar at the top of the page.
 * api() calls start/done for every request unless it is marked quiet (background polling). */
type Listener = (busy: boolean) => void;
let pending = 0;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l(pending > 0));

export const progress = {
  start() { pending += 1; if (pending === 1) emit(); },
  done() { pending = Math.max(0, pending - 1); if (pending === 0) emit(); },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};

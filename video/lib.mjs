// Recording helpers: a high-quality frame recorder (CDP screencast), a visible cursor with click ripples,
// and human-paced mouse, typing and scrolling. The recorder also keeps a timeline (speed changes, captions,
// clip breaks) that edit.mjs uses to trim, speed up and caption the video.
import fs from "node:fs";
import path from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;
const rnd = (a, b) => a + Math.random() * (b - a);

// Drawn inside the page so it is captured with the frames. Survives full page loads (position kept in sessionStorage).
export const CURSOR_SCRIPT = `(() => {
  if (window.__cur) return; window.__cur = 1;
  const touch = !!window.__touchCursor;
  const make = () => {
    if (document.getElementById("__cur")) return;
    const st = document.createElement("style");
    st.textContent = \`
      nextjs-portal,[data-nextjs-toast],[data-next-badge-root]{display:none!important}
      #__cur{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform;transition:opacity .2s}
      #__cur svg{display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));transform-origin:3px 3px;transition:transform .12s}
      #__cur.down svg{transform:scale(.86)}
      #__cur .dot{width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(255,255,255,.55);border:3px solid rgba(20,90,45,.85);box-shadow:0 2px 8px rgba(0,0,0,.3);transition:transform .12s}
      #__cur.down .dot{transform:scale(.8);background:rgba(30,122,60,.55)}
      .__rip{position:fixed;z-index:2147483646;pointer-events:none;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;
        border:3px solid rgba(30,122,60,.9);background:rgba(30,122,60,.18);animation:__rip .55s cubic-bezier(.2,.7,.3,1) forwards}
      @keyframes __rip{from{transform:scale(.25);opacity:1}to{transform:scale(1.7);opacity:0}}\`;
    document.head.appendChild(st);
    const c = document.createElement("div"); c.id = "__cur";
    c.innerHTML = touch ? '<div class="dot"></div>' :
      '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2.5 L3 24 L8.6 18.8 L12.4 27.2 L16.2 25.5 L12.5 17.3 L20 17.1 Z" fill="#111" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    let x = -80, y = -80;
    try { x = Number(sessionStorage.getItem("__cx") ?? -80); y = Number(sessionStorage.getItem("__cy") ?? -80); } catch {}
    const place = () => { c.style.transform = "translate(" + x + "px," + y + "px)"; };
    place();
    addEventListener("mousemove", (e) => { x = e.clientX; y = e.clientY; try { sessionStorage.setItem("__cx", x); sessionStorage.setItem("__cy", y); } catch {} place(); }, true);
    addEventListener("mousedown", (e) => {
      c.classList.add("down");
      const r = document.createElement("div"); r.className = "__rip"; r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px";
      document.body.appendChild(r); setTimeout(() => r.remove(), 600);
    }, true);
    addEventListener("mouseup", () => c.classList.remove("down"), true);
  };
  // Wait for the app to hydrate before adding our elements, so React never sees them.
  if (document.readyState === "complete") setTimeout(make, 50); else addEventListener("load", () => setTimeout(make, 50));
})();`;

/** Frame recorder plus edit timeline. One instance for the whole film. */
export class Recorder {
  constructor(dir) {
    this.dir = dir; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, "f"), { recursive: true });
    this.frames = []; this.events = []; this.n = 0; this.cdp = null; this.offset = null; this.writes = [];
    this.clipKind = "desktop";
  }
  /** Start capturing a page. kind: "desktop" | "phone". Starts a new clip. */
  async attach(page, kind = "desktop", size = { w: 1920, h: 1080 }) {
    await this.detach();
    this.page = page; this.clipKind = kind;
    this.cdp = await page.context().newCDPSession(page);
    this.cdp.on("Page.screencastFrame", (f) => {
      const t = f.metadata.timestamp;
      if (this.offset === null) this.offset = now() - t;  // wall clock minus frame clock
      const file = path.join(this.dir, "f", `${String(this.n++).padStart(6, "0")}.jpg`);
      this.writes.push(fs.promises.writeFile(file, Buffer.from(f.data, "base64")));
      this.frames.push({ t: t + this.offset, file });
      this.cdp?.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    this.mark("clip", { kind });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: size.w, maxHeight: size.h, everyNthFrame: 1 });
    // Force a first frame even on a static page.
    await page.evaluate(() => { document.documentElement.style.outline = "0px solid transparent"; requestAnimationFrame(() => { document.documentElement.style.outline = ""; }); }).catch(() => {});
  }
  async detach() {
    if (!this.cdp) return;
    await this.cdp.send("Page.stopScreencast").catch(() => {});
    await this.cdp.detach().catch(() => {});
    this.cdp = null;
    this.mark("end");
  }
  mark(type, data = {}) { this.events.push({ t: now(), type, ...data }); }
  /** Playback speed from now on (1 = real time, 4 = four times faster, 0 = cut out). */
  speed(s) { this.mark("speed", { s }); }
  /** Lower-third caption from now on. Pass null to hide. */
  caption(title, sub = "", eyebrow = "") { this.mark("caption", { title, sub, eyebrow }); }
  /** Show a still image clip (rendered separately) at this point in the film. */
  still(png, secs, caption) { this.mark("still", { png, secs, caption }); }
  async save() {
    await this.detach();
    await Promise.all(this.writes);
    fs.writeFileSync(path.join(this.dir, "timeline.json"), JSON.stringify({ frames: this.frames, events: this.events }, null, 0));
  }
  /** Run fn at the given speed, then go back to normal speed. */
  async fast(s, fn) { this.speed(s); try { return await fn(); } finally { this.speed(1); } }
}

/** Human-like input on a page: eased mouse paths, ripples, typing at a natural pace, smooth scrolling. */
export class Hand {
  constructor(page, touch = false) { this.page = page; this.touch = touch; this.x = 720; this.y = 460; }
  async moveTo(x, y, ms) {
    const { page } = this; const sx = this.x, sy = this.y; const d = Math.hypot(x - sx, y - sy);
    ms = ms ?? Math.min(950, 280 + d * 0.75);
    const steps = Math.max(8, Math.round(ms / 16));
    const bend = rnd(-0.12, 0.12) * d;  // a slight arc, like a real hand
    const nx = -(y - sy) / (d || 1), ny = (x - sx) / (d || 1);
    for (let i = 1; i <= steps; i++) {
      const p = i / steps; const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const arc = Math.sin(Math.PI * e) * bend;
      await page.mouse.move(sx + (x - sx) * e + nx * arc, sy + (y - sy) * e + ny * arc);
      await sleep(ms / steps);
    }
    this.x = x; this.y = y;
  }
  async point(loc, { dx = 0, dy = 0, ms } = {}) {
    await this.reveal(loc);
    const b = await loc.boundingBox();
    if (!b) throw new Error("not visible: " + loc);
    await this.moveTo(b.x + b.width / 2 + dx + rnd(-2, 2), b.y + b.height / 2 + dy + rnd(-2, 2), ms);
    return b;
  }
  async click(loc, { pause = 650, before = 160, dx = 0, dy = 0 } = {}) {
    await loc.waitFor({ state: "visible" });
    await this.point(loc, { dx, dy });
    await sleep(before);
    if (this.touch) {  // a finger tap; the dot shows where it landed
      await this.page.evaluate(({ x, y }) => { const r = document.createElement("div"); r.className = "__rip"; r.style.left = x + "px"; r.style.top = y + "px"; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, { x: this.x, y: this.y });
      await this.page.touchscreen.tap(this.x, this.y);
    } else { await this.page.mouse.down(); await sleep(70); await this.page.mouse.up(); }
    await sleep(pause);
  }
  /** Press, drag by (dx, dy) and release, like panning with the mouse. */
  async drag(loc, dx, dy, ms = 900) {
    const b = await this.point(loc); await sleep(150);
    await this.page.mouse.down();
    const sx = this.x, sy = this.y, steps = Math.round(ms / 16);
    for (let i = 1; i <= steps; i++) { const p = i / steps, e = 1 - Math.pow(1 - p, 3); await this.page.mouse.move(sx + dx * e, sy + dy * e); await sleep(16); }
    this.x = sx + dx; this.y = sy + dy;
    await this.page.mouse.up(); await sleep(500);
    return b;
  }
  async hover(loc, ms = 700) { await this.point(loc); await sleep(ms); }
  async type(loc, text, { pause = 350 } = {}) {
    await this.click(loc, { pause: 200 });
    for (const ch of text) {
      await this.page.keyboard.type(ch);
      await sleep(ch === " " ? rnd(90, 170) : rnd(55, 125));
    }
    await sleep(pause);
  }
  /** Smoothly scroll the window (or the element) so the target sits at about 40% of the screen height. */
  async reveal(loc, at = 0.42) {
    const b = await loc.boundingBox(); if (!b) return;
    const vh = this.page.viewportSize().height;
    if (b.y > 90 && b.y + b.height < vh - 150) return;
    await this.scrollBy(b.y + b.height / 2 - vh * at);
  }
  async scrollBy(dy, ms) {
    ms = ms ?? Math.min(1400, 450 + Math.abs(dy) * 0.9);
    await this.page.evaluate(({ dy, ms }) => new Promise((done) => {
      const y0 = scrollY, t0 = performance.now();
      const step = (t) => { const p = Math.min(1, (t - t0) / ms); const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        scrollTo(0, y0 + dy * e); if (p < 1) requestAnimationFrame(step); else done(); };
      requestAnimationFrame(step);
    }), { dy, ms });
    await sleep(200);
  }
  async scrollTo(y, ms) { const cur = await this.page.evaluate(() => scrollY); await this.scrollBy(y - cur, ms); }
}

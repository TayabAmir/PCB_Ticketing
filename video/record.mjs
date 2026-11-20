// Records the full prototype walkthrough as raw frames plus an edit timeline (see lib.mjs, then run edit.mjs).
// Needs: API on :8000 with DEMO_MODE=true and freshly reset sample data, web app on :3000.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";
import { CURSOR_SCRIPT, Hand, Recorder, sleep } from "./lib.mjs";

const BASE = "http://localhost:3000", API = "http://localhost:8000/api";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const RAW = path.join(HERE, "raw"), BUILD = path.join(HERE, "build");
fs.mkdirSync(BUILD, { recursive: true });
const DESK = { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 };
const FAKE_CNIC = "35202-4417269-3";

const j = async (url, opt = {}) => { const r = await fetch(API + url, opt); if (!r.ok) throw new Error(`${url} ${r.status} ${await r.text()}`); return r.json(); };
const token = async (email) => (await j("/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "password123" }) })).token;
const step = (s) => console.log(new Date().toISOString().slice(11, 19), s);

// ---- facts from the API ----
const site = await j("/site");
if (!site.demo_mode) throw new Error("DEMO_MODE must be on");
const events = await j("/events");
const india = events.find((e) => e.name.includes("India"));
const avail = await j(`/event-days/${india.days[0].id}/availability`);
const saeed = avail.find((a) => a.stand_name.includes("Saeed Anwar"));
if (!saeed) throw new Error("Saeed Anwar stand not found");
const adminTok = await token("admin@example.com");

// New headless mode with a window the size of the viewport gives true 1920x1080 frames.
const browser = await chromium.launch({ channel: "chromium", args: ["--window-size=1440,810"] });
// Warm up every page so the dev server has compiled them before the real take.
{
  step("warming pages");
  const c = await browser.newContext(DESK); const p = await c.newPage();
  for (const u of ["/", "/login", `/matches/${india.id}`, "/account/tickets", "/checkout/x", "/mock-checkout/x?m=jazzcash", "/gate", "/admin", "/admin/live", "/admin/matches", `/admin/matches/${india.id}/edit`, "/admin/gates", "/admin/bookings", "/admin/payments", "/admin/tickets", "/admin/refunds"])
    await p.goto(BASE + u, { waitUntil: "networkidle", timeout: 120000 }).catch(() => {});
  await c.close();
}

const rec = new Recorder(RAW);
const ctx = async (extra = {}) => { const c = await browser.newContext({ ...DESK, ...extra }); await c.addInitScript(CURSOR_SCRIPT); return c; };
const fanCtx = await ctx();
const admCtx = await ctx({ storageState: { cookies: [], origins: [{ origin: BASE, localStorage: [{ name: "pcb_token", value: adminTok }] }] } });
const fan = await fanCtx.newPage(), adm = await admCtx.newPage();
for (const p of [fan, adm]) { p.on("dialog", (d) => d.accept()); p.on("pageerror", (e) => console.log("PAGE ERROR", e.message)); p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); }); }
const F = new Hand(fan), A = new Hand(adm);

// ================= 1. Fixtures =================
step("fixtures");
await fan.goto(BASE + "/"); await fan.waitForSelector(".fx-card"); await sleep(1500);
await rec.attach(fan);
rec.caption("Match tickets for Gaddafi Stadium", "Every fixture in one place, with dates, flags and status", "Fans");
await sleep(3200);
await F.hover(fan.locator(".fx-card").first(), 1400);
await F.scrollBy(560); await sleep(1200);
rec.caption("Men's and women's fixtures", "Filter by ongoing, upcoming or completed", "Fans");
await F.click(fan.getByRole("tab", { name: /^Women/ }), { pause: 1500 });
await F.click(fan.getByRole("tab", { name: /^Men/ }), { pause: 1000 });
for (const s of ["Upcoming", "Completed", "All"]) await F.click(fan.getByRole("tab", { name: s, exact: true }), { pause: 1300 });
await F.scrollTo(0); await sleep(500);

// ================= 2. Fan signs in =================
step("fan sign in");
rec.caption("Fans sign in to buy", "Accounts keep every booking and ticket together", "Fans");
await F.click(fan.getByRole("link", { name: "Sign in" }), { pause: 300 });
await rec.fast(3, () => fan.waitForSelector("form.form input[type=email]"));
await sleep(500);
await F.type(fan.getByLabel("Email"), "fan@example.com");
await F.type(fan.getByLabel("Password"), "password123");
await F.click(fan.getByRole("button", { name: "Sign in" }), { pause: 0 });
await rec.fast(3, async () => { await fan.waitForURL(/account\/tickets/); await fan.waitForSelector(".bk"); });
rec.caption("My tickets", "Upcoming and past bookings, each with its QR tickets", "Fans");
await sleep(2200);
await F.scrollBy(520); await sleep(1500); await F.scrollTo(0); await sleep(400);
await rec.detach();

// ================= 3. Admin opens a sale =================
step("admin overview");
await adm.goto(BASE + "/admin"); await adm.waitForSelector(".kpis .kpi"); await adm.waitForSelector(".trend svg, .trend p"); await sleep(1800);
await rec.attach(adm);
rec.caption("The admin dashboard", "Revenue, tickets sold, pending payments and refund requests", "PCB staff");
await sleep(2800);
await A.hover(adm.locator(".card.trend"), 1500);
await A.hover(adm.locator(".row2 .card").nth(1), 1600);
rec.caption("Pick any match", "Every admin page follows the chosen match", "PCB staff");
await A.click(adm.locator(".sel-btn").first(), { pause: 500 });
await A.type(adm.locator(".sel-search input"), "India", { pause: 500 });
await adm.keyboard.press("Enter");
await rec.fast(2, () => adm.waitForFunction(() => document.querySelector(".sel-btn")?.textContent?.includes("India")));
await sleep(2200);
rec.caption("Staff decide when sales open", "For this demo: open India's sale in one minute", "PCB staff");
await A.click(adm.getByRole("button", { name: "Start sale in 1 minute" }), { pause: 0 });
await adm.waitForSelector(".alert.ok"); await sleep(2600);
await rec.detach();

// ================= 4. Countdown, then the sale opens =================
step("countdown");
await rec.attach(fan);
rec.caption("Fans see a live countdown", "", "Fans");
await F.click(fan.locator("header").getByRole("link", { name: "Fixtures" }), { pause: 300 });
const card = fan.locator(`a.fx-card[href="/matches/${india.id}"]`);
await rec.fast(3, () => card.waitFor());
await F.hover(card.locator(".fx-btn"), 3500);
await rec.fast(12, () => fan.waitForFunction((id) => document.querySelector(`a.fx-card[href="/matches/${id}"] .fx-btn`)?.textContent === "Buy Tickets", india.id, { timeout: 120000 }));
rec.caption("Sales open at the exact second", "No refresh needed: the button turns on by itself", "Fans");
await sleep(2600);

// ================= 5. Stadium map, blocks and seats =================
step("seat picking");
await F.click(card.locator(".fx-btn"), { pause: 0 });
await rec.fast(3, async () => { await fan.waitForURL(/\/matches\//); await fan.waitForSelector(".smap .seg"); });
await sleep(800);
rec.caption("Pick a stand on the stadium map", "Colours show the stand type and its price", "Fans");
await sleep(1500);
const segs = fan.locator(".smap .seg:not(.out)");
for (const i of [2, 6, 10]) await F.hover(segs.nth(i), 650);
await F.click(fan.locator(`.smap .seg[data-code="${saeed.stand_code}"]`), { pause: 0 });
rec.caption("The map turns and zooms into the stand", "Each block shows how many seats are left", "Fans");
await fan.waitForSelector("[data-block]"); await sleep(3000);
await F.hover(fan.locator('[data-block="A2"]'), 1200);
rec.caption("Step to the next stand", "Side buttons move around the ground", "Fans");
await F.click(fan.locator(".spin-pill.r"), { pause: 2600 });
await F.click(fan.locator(".spin-pill.l"), { pause: 2400 });
const title = await fan.locator(".bp-title").textContent();
if (!title.includes("Saeed Anwar")) throw new Error("spinner did not come back to Saeed Anwar: " + title);
rec.caption("Choose a block, then a seat", "Front blocks (A) are nearest the pitch", "Fans");
await F.click(fan.locator('[data-block="A2"]'), { pause: 1600 });
await F.click(fan.getByRole("button", { name: "Zoom in" }), { pause: 900 });
await fan.evaluate(() => {  // tag a free seat near the middle of the visible block
  const box = document.querySelector(".sp-scroll").getBoundingClientRect(); const cx = box.left + box.width / 2, cy = box.top + box.height * 0.55;
  let best = null, bd = 1e9;
  for (const s of document.querySelectorAll(".seat:not(.taken)")) { const r = s.getBoundingClientRect(); const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy); if (r.top > box.top + 20 && r.bottom < box.bottom - 20 && d < bd) { bd = d; best = s; } }
  best?.setAttribute("data-pick", "1");
});
rec.caption("Drag to look around the block", "Zoom with + and −", "Fans");
await F.drag(fan.locator(".sp-scroll"), -260, -40);
await sleep(500);
await F.drag(fan.locator(".sp-scroll"), 260, 40);
rec.caption("Taken seats are greyed out", "Two fans can never book the same seat", "Fans");
await F.click(fan.locator('[data-pick="1"]'), { pause: 2400 });

// ================= 6. CNIC and payment =================
step("cnic + payment");
await F.click(fan.locator(".bp-cta"), { pause: 700 });
rec.caption("ID matches: one ticket per CNIC", "Issued in the buyer's own name, checked at the gate", "Fans");
await F.type(fan.getByLabel("CNIC number"), FAKE_CNIC);
await F.click(fan.locator(".bp-check input"), { pause: 600 });
await F.click(fan.getByRole("button", { name: "Continue to payment" }), { pause: 0 });
await rec.fast(3, async () => { await fan.waitForURL(/\/checkout\//); await fan.waitForSelector(".pm-row"); });
const bookingId = fan.url().split("/checkout/")[1];
rec.caption("Seats are held for 10 minutes", "The timer shows how long the fan has to pay", "Fans");
await sleep(1800);
await F.hover(fan.locator(".alert.ok"), 1400);
rec.caption("Pay the way Pakistan pays", "Card, JazzCash, Easypaisa or Raast QR", "Fans");
for (const m of ["card", "easypaisa", "raast", "jazzcash"]) await F.click(fan.locator(`.pm-row:has(.pm-${m})`), { pause: m === "card" ? 1500 : 1000 });
await F.type(fan.locator("#mob"), "0300 1234567", { pause: 600 });
await F.click(fan.getByRole("button", { name: /^Pay / }), { pause: 0 });
await rec.fast(3, () => fan.waitForSelector("text=Simulate successful payment"));
rec.caption("Test payment page", "Simulated in this prototype: no real money moves", "Fans");
await sleep(1800);
await F.click(fan.getByRole("button", { name: "Simulate successful payment" }), { pause: 0 });
await rec.fast(3, () => fan.waitForSelector("text=Payment received"));
rec.caption("Paid. The tickets are issued at once", "", "Fans");
await sleep(1800);

// ================= 7. The ticket =================
step("ticket");
await F.click(fan.getByRole("link", { name: "View my tickets" }), { pause: 0 });
await rec.fast(3, async () => { await fan.waitForSelector(".bk .tickets .stub img"); });
await sleep(400);
const stub = fan.locator(".bk").first().locator(".stub").first();
rec.caption("A signed QR ticket", "Block, row and seat on every ticket. A copied or fake QR fails.", "Fans");
await F.reveal(stub, 0.5); await sleep(600);
await F.hover(stub.locator(".seatbar"), 1800);
await F.hover(stub.locator(".tear img"), 1800);
await stub.screenshot({ path: path.join(BUILD, "ticket.png") });
await stub.locator(".tear").screenshot({ path: path.join(BUILD, "ticket-qr.png") });
rec.caption("Also as a PDF ticket", "Ready to print or keep on the phone", "Fans");
const dl = fan.waitForEvent("download");
await F.click(fan.locator(".bk").first().getByRole("button", { name: "Download PDF" }), { pause: 0 });
await (await dl).saveAs(path.join(BUILD, "ticket.pdf"));
await sleep(1500);
await rec.detach();
rec.still("pdf", 5, { title: "The PDF ticket", sub: "Holder's name, CNIC, seat and QR code", eyebrow: "Fans" });

// ================= 8. Refund request =================
step("refund request");
const aus = fan.locator(".bk", { hasText: "Australia" }).first();
await aus.scrollIntoViewIfNeeded(); await fan.evaluate(() => scrollBy(0, -160)); await sleep(800);
await rec.attach(fan);
rec.caption("Fans can ask for a refund", "Staff review every request in the admin", "Fans");
await sleep(1200);
await F.click(aus.getByRole("button", { name: "Request refund" }), { pause: 0 });
await fan.waitForSelector(".alert.ok"); await sleep(600);
await F.hover(aus.locator(".tag.warn"), 2000);
await rec.detach();

// ================= 9. Gate scanner on a phone =================
step("gate");
const y4m = path.join(BUILD, "camera.y4m");
execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-loop", "1", "-i", path.join(BUILD, "ticket-qr.png"), "-vf",
  "scale=-2:560,pad=iw+80:ih+80:40:40:color=white,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x1d2420,format=yuv420p", "-t", "1", "-r", "10", y4m]);
const gb = await chromium.launch({ channel: "chromium", args: ["--window-size=390,844", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${y4m}`] });
const gctx = await gb.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ["camera"],
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
await gctx.addInitScript("window.__touchCursor = true;"); await gctx.addInitScript(CURSOR_SCRIPT);
const gate = await gctx.newPage(); const G = new Hand(gate, true); G.x = 195; G.y = 700;
gate.on("pageerror", (e) => console.log("GATE PAGE ERROR", e.message));
await gate.goto(BASE + "/"); await gate.waitForSelector(".fx-card"); await sleep(1500);
await rec.attach(gate, "phone", { w: 780, h: 1688 });
rec.caption("Made for phones too", "Fans can do everything from a phone", "Fans");
await sleep(2200);
await G.scrollBy(620); await sleep(1600); await G.scrollBy(520); await sleep(1400); await G.scrollTo(0); await sleep(600);
rec.caption("Any phone becomes a gate scanner", "Staff sign in and are tied to their gate and match", "At the gate");
await G.click(gate.getByRole("link", { name: "Sign in" }), { pause: 0 });
await rec.fast(3, () => gate.waitForSelector("form.form input[type=email]"));
await sleep(600);
await G.type(gate.getByLabel("Email"), "gate10@example.com");
await G.type(gate.getByLabel("Password"), "password123");
await G.click(gate.getByRole("button", { name: "Sign in" }), { pause: 0 });
await rec.fast(3, () => gate.waitForSelector(".scan video"));
await G.moveTo(320, 640, 500);
rec.caption("Point the camera at the ticket", "", "At the gate");
await gate.waitForSelector(".scan .result", { timeout: 30000 });
rec.caption("Green: let them in", "Shows the holder's name, seat and CNIC to check", "At the gate");
await sleep(3800);
await G.click(gate.getByRole("button", { name: "Scan next" }), { pause: 0 });
await G.moveTo(320, 640, 500);
await rec.fast(3, () => gate.waitForSelector(".scan .result", { timeout: 30000 }));
const dup = await gate.locator(".scan .result .big").textContent();
if (!dup.includes("DO NOT")) throw new Error("second scan was not rejected: " + dup);
rec.caption("Same ticket again: red", "One ticket, one entry", "At the gate");
await sleep(4200);
await rec.detach();
await gb.close();

// ================= 10. Admin: match day and back office =================
step("admin back office");
await adm.reload(); await adm.waitForSelector(".kpis .kpi"); await sleep(1200);
await rec.attach(adm);
rec.caption("Match day, live", "Simulate a crowd at the gates of today's match", "PCB staff");
await A.click(adm.getByRole("button", { name: "Simulate crowd entering" }), { pause: 0 });
await adm.waitForSelector(".alert.ok"); await sleep(2000);
await A.click(adm.locator("aside.side").getByRole("link", { name: "Live" }), { pause: 300 });
await rec.fast(3, () => adm.waitForFunction(() => document.querySelector(".sel-btn")?.textContent?.includes("Bangladesh") && document.querySelector(".kpis .kpi")));
await sleep(800);
rec.caption("Who is inside, gate by gate", "Entries per minute and every gate's status, updated every few seconds", "PCB staff");
await sleep(3500);
await A.scrollBy(420); await sleep(2500); await A.scrollBy(420); await sleep(2200); await A.scrollTo(0); await sleep(500);

const nav = async (name, cap, sub, after) => {
  rec.caption(cap, sub, "PCB staff");
  await A.click(adm.locator("aside.side").getByRole("link", { name }), { pause: 0 });
  await rec.fast(3, () => adm.waitForSelector("h1"));
  await rec.fast(3, () => adm.waitForFunction(() => !document.querySelector(".sk-row, .sk") && (document.querySelector("table.t tbody tr, .card") !== null), null, { timeout: 30000 }).catch(() => {}));
  await sleep(1400);
  if (after) await after();
};
await nav("Gates and staff", "Gates and staff", "Which operator is on which gate, and whether each scanner is online", async () => { await A.scrollBy(380); await sleep(2200); await A.scrollTo(0); });
await nav("Bookings", "Every booking, searchable", "Status, tickets, total and customer", async () => {
  await sleep(1200);
  const email = (await adm.locator("table.t tbody tr").nth(2).locator("td").nth(1).textContent()).trim();
  await A.type(adm.getByPlaceholder("Search by customer email"), email.slice(0, 9), { pause: 0 });
  await rec.fast(2, () => sleep(1500)); await sleep(2400);
});
await nav("Payments", "Every payment", "With its method, provider reference and status", async () => { await sleep(1800); await A.scrollBy(300); await sleep(1600); });
await nav("Tickets", "Every ticket", "Check whether it was used, or void it if needed", async () => {
  await sleep(1500);
  rec.caption("The ticket scanned at Gate 10", "Shows as used, with the time it entered", "PCB staff");
  await A.click(adm.locator(".sel-btn").first(), { pause: 400 });
  await A.type(adm.locator(".sel-search input"), "India", { pause: 300 });
  await adm.keyboard.press("Enter");
  await rec.fast(3, () => sleep(1200));
  await A.type(adm.getByPlaceholder("Filter by full booking id"), bookingId, { pause: 0 });
  await rec.fast(3, () => adm.waitForFunction(() => document.querySelectorAll("table.t tbody tr").length === 1, null, { timeout: 15000 }).catch(() => {}));
  await A.hover(adm.locator("table.t tbody tr").first(), 2800);
});
await nav("Refunds", "Approve or reject refunds", "Approving pays the fan back and cancels the ticket", async () => {
  await A.click(adm.locator(".sel-btn").first(), { pause: 400 });
  await A.type(adm.locator(".sel-search input"), "Australia", { pause: 400 });
  await adm.keyboard.press("Enter");
  await rec.fast(3, () => adm.waitForSelector("table.t tbody tr button:has-text('Approve')"));
  await sleep(1500);
  const row = adm.locator("table.t tbody tr", { has: adm.getByRole("button", { name: "Approve" }) }).first();
  await A.click(row.getByRole("button", { name: "Approve" }), { pause: 0 });
  await rec.fast(2, () => sleep(1200)); await sleep(2200);
});
await nav("Matches", "Create and edit matches", "Teams, dates, stands, prices and sale times", async () => {
  await sleep(1200);
  await A.click(adm.locator("tr", { hasText: "India" }).getByRole("link", { name: "Edit" }), { pause: 0 });
  await rec.fast(3, () => adm.waitForSelector("form input"));
  await sleep(1800); await A.scrollBy(520); await sleep(2000); await A.scrollBy(520); await sleep(2000);
});
await rec.save();
await browser.close();
fs.writeFileSync(path.join(BUILD, "facts.json"), JSON.stringify({ bookingId, india: india.name }, null, 2));
step("done: " + rec.frames.length + " frames");

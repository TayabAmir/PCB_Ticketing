// Turns raw/ (frames + timeline from record.mjs) into out/pcb-ticketing-prototype.mp4:
// cuts dead time, speeds up waits, adds title and closing cards, captions, a fast-forward badge and the phone frame.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const RAW = path.join(HERE, "raw"), BUILD = path.join(HERE, "build"), OUT = path.join(HERE, "out");
const ED = path.join(BUILD, "edit"); fs.rmSync(ED, { recursive: true, force: true }); fs.mkdirSync(ED, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const FPS = 30, XF = 0.5;  // crossfade between clips, seconds
const run = (args) => execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
const { frames, events } = JSON.parse(fs.readFileSync(path.join(RAW, "timeline.json"), "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

// ---------- timeline ----------
const speeds = events.filter((e) => e.type === "speed");
const speedAt = (t) => { let s = 1; for (const e of speeds) { if (e.t <= t) s = e.s; else break; } return s; };
// Output seconds for wall-clock span [a, b], honouring speed changes (speed 0 = cut).
function outLen(a, b) {
  if (b <= a) return 0;
  const cuts = [a, ...speeds.map((e) => e.t).filter((t) => t > a && t < b), b];
  let n = 0;
  for (let i = 0; i < cuts.length - 1; i++) { const s = speedAt(cuts[i]); if (s > 0) n += (cuts[i + 1] - cuts[i]) / s; }
  return n;
}

// Clips: each attach..detach is one clip; stills sit between them.
const parts = [];
let open = null;
for (const e of events) {
  if (e.type === "clip") open = { type: "rec", kind: e.kind, start: e.t, end: null };
  else if (e.type === "end" && open) { open.end = e.t; parts.push(open); open = null; }
  else if (e.type === "still") parts.push({ type: "still", ...e });
}
for (const p of parts.filter((p) => p.type === "rec")) {
  p.frames = frames.filter((f) => f.t >= p.start - 0.05 && f.t < p.end);
  if (p.frames.length) p.start = Math.max(p.start, p.frames[0].t);
  p.len = outLen(p.start, p.end);
}

// Captions, as [from, to) wall-clock spans with text.
const caps = events.filter((e) => e.type === "caption");
const capSpans = caps.map((c, i) => ({ ...c, from: c.t, to: caps[i + 1]?.t ?? Infinity })).filter((c) => c.title);

// ---------- graphics (HTML rendered to PNG) ----------
const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const FONT = `font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display','Helvetica Neue',Arial,sans-serif;`;
async function png(file, body, transparent = false) {
  await pg.setContent(`<html><body style="margin:0;width:1920px;height:1080px;${FONT}${transparent ? "background:transparent" : ""}">${body}</body></html>`);
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForLoadState("load");
  await pg.screenshot({ path: file, omitBackground: transparent });
  return file;
}
const BG = "background:radial-gradient(1200px 700px at 20% 10%,#14753c 0%,#0b5a2e 45%,#063d1f 100%);color:#fff;";
const logo = fs.readFileSync(path.join(HERE, "..", "web", "public", fs.readdirSync(path.join(HERE, "..", "web", "public")).find((f) => /logo/i.test(f)) ?? "missing"), "base64");

const titlePng = await png(path.join(ED, "title.png"), `<div style="${BG}width:1920px;height:1080px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
  <img src="data:image/png;base64,${logo}" style="width:150px;height:150px;border-radius:50%;background:#fff;padding:6px;box-shadow:0 10px 40px rgba(0,0,0,.3)">
  <div style="margin-top:38px;font-size:24px;letter-spacing:.22em;text-transform:uppercase;opacity:.8">A prototype made for PCB</div>
  <div style="font-size:112px;font-weight:800;letter-spacing:-.02em;margin-top:14px">PCB Digital Ticketing</div>
  <div style="font-size:36px;opacity:.92;margin-top:18px">Tickets, seats, payments and gate entry for Gaddafi Stadium, Lahore</div>
  <div style="position:absolute;bottom:56px;font-size:22px;opacity:.65">Screen recording of the working prototype · sample data and simulated payments</div></div>`);

const tiles = [["Fixtures and countdown", "Sales open at the exact second"], ["Stadium map and seats", "Stand, block, then your own seat"], ["CNIC and local payments", "Card, JazzCash, Easypaisa, Raast"],
  ["Signed QR tickets", "On screen, by PDF and email"], ["Phone gate scanner", "Green to enter, red if used"], ["Live admin", "Sales, gates, refunds, matches"]];
const closePng = await png(path.join(ED, "close.png"), `<div style="${BG}width:1920px;height:1080px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
  <div style="font-size:24px;letter-spacing:.22em;text-transform:uppercase;opacity:.8">A prototype made for PCB</div>
  <div style="font-size:92px;font-weight:800;letter-spacing:-.02em;margin-top:10px">PCB Digital Ticketing</div>
  <div style="display:grid;grid-template-columns:repeat(3,420px);gap:22px;margin-top:56px">${tiles.map(([a, b]) => `<div style="background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22);border-radius:20px;padding:26px 28px;text-align:left"><div style="font-size:30px;font-weight:700">${a}</div><div style="font-size:22px;opacity:.8;margin-top:8px">${b}</div></div>`).join("")}</div>
  <div style="font-size:30px;margin-top:64px;font-weight:600">Designed for big sale days, with a waiting room for a lakh or more fans</div>
  <div style="position:absolute;bottom:56px;font-size:22px;opacity:.65">Everything shown uses sample data and simulated payments</div></div>`);

const capCss = `position:absolute;left:60px;bottom:58px;max-width:1180px;background:rgba(6,45,24,.93);color:#fff;border-radius:20px;padding:22px 30px 24px;box-shadow:0 14px 40px rgba(0,0,0,.35);border-left:8px solid #4cc27a`;
async function capPng(file, c) {
  return png(file, `<div style="${capCss}">${c.eyebrow ? `<div style="font-size:19px;letter-spacing:.16em;text-transform:uppercase;color:#8fe0ad;font-weight:700;margin-bottom:6px">${esc(c.eyebrow)}</div>` : ""}
    <div style="font-size:38px;font-weight:750;line-height:1.15">${esc(c.title)}</div>${c.sub ? `<div style="font-size:26px;opacity:.88;margin-top:6px;line-height:1.3">${esc(c.sub)}</div>` : ""}</div>`, true);
}
async function badgePng(file, s) {
  return png(file, `<div style="position:absolute;right:48px;top:40px;background:rgba(17,17,17,.78);color:#fff;border-radius:999px;padding:12px 24px;font-size:26px;font-weight:700;display:flex;gap:12px;align-items:center">
    <svg width="30" height="22" viewBox="0 0 30 22"><path d="M2 2l12 9-12 9zM16 2l12 9-12 9z" fill="#fff"/></svg>${s}× speed</div>`, true);
}
// Phone scene: background with the ticket, then a phone bezel drawn over the recording.
const SCR = { x: 1220, y: 92, w: 416, h: 900 };
const ticketB64 = fs.readFileSync(path.join(BUILD, "ticket.png")).toString("base64");
const phoneBg = await png(path.join(ED, "phone-bg.png"), `<div style="${BG}width:1920px;height:1080px;position:relative">
  <div style="position:absolute;left:110px;top:118px;width:900px">
    <div style="font-size:22px;letter-spacing:.2em;text-transform:uppercase;color:#8fe0ad;font-weight:700">Gate 10 · Pakistan v India</div>
    <div style="font-size:60px;font-weight:800;margin-top:10px;line-height:1.1">The fan shows the ticket.<br>Staff scan it with a phone.</div>
    <img src="data:image/png;base64,${ticketB64}" style="margin-top:40px;max-width:640px;max-height:470px;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.4)">
  </div></div>`);
const phoneFrame = await png(path.join(ED, "phone-frame.png"), `<div style="position:absolute;left:${SCR.x - 18}px;top:${SCR.y - 18}px;width:${SCR.w}px;height:${SCR.h}px;border:18px solid #0d0f0e;border-radius:62px;
  box-shadow:0 0 0 2px #3a3f3c,0 30px 80px rgba(0,0,0,.55)"></div><div style="position:absolute;left:${SCR.x - 4}px;top:${SCR.y - 4}px;width:${SCR.w + 8}px;height:${SCR.h + 8}px;border-radius:48px;box-shadow:0 0 0 40px #0d0f0e"></div>`, true);

// PDF still.
const pdfPng = path.join(BUILD, "ticket-pdf.png");
execFileSync("swift", [path.join(HERE, "pdf2png.swift"), path.join(BUILD, "ticket.pdf"), pdfPng, "2.5"]);
const pdfStill = await png(path.join(ED, "pdf.png"), `<div style="background:linear-gradient(135deg,#eef4f0,#dfe9e2);width:1920px;height:1080px;position:relative">
  <img src="data:image/png;base64,${fs.readFileSync(pdfPng).toString("base64")}" style="position:absolute;right:220px;top:50px;height:980px;border-radius:6px;box-shadow:0 24px 70px rgba(0,40,20,.28)"></div>`);

// ---------- encode each part ----------
const encOpts = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-r", String(FPS)];
const segs = [];  // { file, len, caps: [{from,to,c}] (relative), badges }
async function stillSeg(name, img, secs, cap) {
  const file = path.join(ED, `${name}.mp4`);
  run(["-loop", "1", "-framerate", String(FPS), "-t", String(secs), "-i", img, "-vf", "format=yuv420p", ...encOpts, file]);
  segs.push({ file, len: secs, caps: cap ? [{ from: 0.35, to: secs, c: cap }] : [], badges: [] });
}
await stillSeg("title", titlePng, 4.5);
let k = 0;
for (const p of parts) {
  if (p.type === "still") { await stillSeg(`still${k++}`, p.png === "pdf" ? pdfStill : p.png, p.secs, p.caption); continue; }
  if (!p.frames.length) continue;
  const list = [];
  for (let i = 0; i < p.frames.length; i++) {
    const a = p.frames[i].t, b = i + 1 < p.frames.length ? p.frames[i + 1].t : p.end;
    const d = outLen(Math.max(a, p.start), b);
    if (d > 0.0005) list.push(`file '${p.frames[i].file}'\nduration ${d.toFixed(5)}`);
  }
  list.push(`file '${p.frames.at(-1).file}'`);
  const lf = path.join(ED, `clip${k}.txt`); fs.writeFileSync(lf, list.join("\n") + "\n");
  const file = path.join(ED, `clip${k}.mp4`);
  if (p.kind === "phone") {
    run(["-loop", "1", "-framerate", String(FPS), "-i", phoneBg, "-f", "concat", "-safe", "0", "-i", lf, "-loop", "1", "-framerate", String(FPS), "-i", phoneFrame,
      "-filter_complex", `[1:v]fps=${FPS},scale=${SCR.w}:${SCR.h}:flags=lanczos,setsar=1[p];[0:v][p]overlay=${SCR.x}:${SCR.y}:shortest=1[a];[a][2:v]overlay=0:0:shortest=1,format=yuv420p`,
      "-t", p.len.toFixed(3), ...encOpts, file]);
  } else {
    run(["-f", "concat", "-safe", "0", "-i", lf, "-vf", `fps=${FPS},scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`,
      "-t", p.len.toFixed(3), ...encOpts, file]);
  }
  const rel = (t) => outLen(p.start, Math.min(Math.max(t, p.start), p.end));
  const capsIn = capSpans.filter((c) => c.to > p.start && c.from < p.end).map((c) => ({ from: rel(c.from), to: rel(c.to), c }));
  const badges = [];
  for (let i = 0; i < speeds.length; i++) {
    const e = speeds[i]; if (e.s < 2) continue;
    const to = speeds[i + 1]?.t ?? p.end; if (to <= p.start || e.t >= p.end) continue;
    const a = rel(e.t), b = rel(to); if (b - a >= 0.7) badges.push({ from: a, to: b, s: e.s });
  }
  segs.push({ file, len: p.len, caps: capsIn, badges });
  console.log(`clip${k} ${p.kind} ${p.len.toFixed(1)}s from ${(p.end - p.start).toFixed(1)}s raw, ${p.frames.length} frames`);
  k++;
}
await stillSeg("close", closePng, 6);

// ---------- join with crossfades ----------
let t0 = 0; const starts = segs.map((s, i) => { const st = t0; t0 += s.len - (i < segs.length - 1 ? XF : 0); return st; });
const total = t0;
const inputs = segs.flatMap((s) => ["-i", s.file]);
let fc = segs.map((_, i) => `[${i}:v]settb=AVTB,fps=${FPS},setsar=1,format=yuv420p[s${i}];`).join(""), last = "[s0]";
for (let i = 1; i < segs.length; i++) {
  const lbl = `[x${i}]`;
  fc += `${last}[s${i}]xfade=transition=fade:duration=${XF}:offset=${(starts[i]).toFixed(3)}${lbl};`;
  last = lbl;
}
fc += `${last}fade=t=in:st=0:d=0.6,fade=t=out:st=${(total - 0.8).toFixed(3)}:d=0.8,format=yuv420p[v]`;
const joined = path.join(ED, "joined.mp4");
run([...inputs, "-filter_complex", fc, "-map", "[v]", ...encOpts, joined]);

// ---------- captions and badges ----------
const overlays = [];
let ci = 0;
segs.forEach((s, i) => {
  for (const c of s.caps) {
    const from = starts[i] + c.from + (c.from < 0.05 && i > 0 ? XF * 0.6 : 0), to = Math.min(starts[i] + c.to, starts[i] + s.len - (i < segs.length - 1 ? XF * 0.5 : 0));
    if (to - from >= 0.9) overlays.push({ kind: "cap", from, to, c: c.c, id: ci++ });
  }
  for (const b of s.badges) overlays.push({ kind: "badge", from: starts[i] + b.from, to: starts[i] + b.to, s: b.s, id: ci++ });
});
// Merge the same caption carried across a clip break.
overlays.sort((a, b) => a.from - b.from);
const merged = [];
for (const o of overlays) {
  const prev = merged.findLast((m) => m.kind === o.kind);
  if (prev && o.kind === "cap" && prev.c.title === o.c.title && o.from - prev.to < 1.2) prev.to = o.to; else merged.push(o);
}
const ovIn = [], ovFc = [];
let cur = "[0:v]";
for (const [n, o] of merged.entries()) {
  const img = o.kind === "cap" ? await capPng(path.join(ED, `cap${n}.png`), o.c) : await badgePng(path.join(ED, `badge${n}.png`), o.s);
  const d = o.to - o.from, f = Math.min(0.3, d / 4);
  ovIn.push("-loop", "1", "-framerate", String(FPS), "-t", d.toFixed(3), "-i", img);
  ovFc.push(`[${n + 1}:v]format=rgba,fade=t=in:st=0:d=${f.toFixed(2)}:alpha=1,fade=t=out:st=${(d - f).toFixed(3)}:d=${f.toFixed(2)}:alpha=1,setpts=PTS-STARTPTS+${o.from.toFixed(3)}/TB[o${n}]`);
  ovFc.push(`${cur}[o${n}]overlay=0:0:eof_action=pass[v${n}]`); cur = `[v${n}]`;
}
fs.writeFileSync(path.join(ED, "overlays.json"), JSON.stringify(merged.map((o) => ({ kind: o.kind, from: +o.from.toFixed(2), to: +o.to.toFixed(2), text: o.c?.title ?? `${o.s}x` })), null, 1));
await browser.close();
const final = path.join(OUT, "pcb-ticketing-prototype.mp4");
run(["-i", joined, ...ovIn, "-filter_complex", ovFc.join(";") + `;${cur}format=yuv420p[out]`, "-map", "[out]",
  "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS), "-movflags", "+faststart", final]);
console.log(`final ${total.toFixed(1)}s -> ${final}`);

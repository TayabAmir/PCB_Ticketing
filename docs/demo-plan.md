# Our Plan: A Pitch-Ready Demo on a Tiny Budget

*In simple words: what we are doing, why, and how.*

---

## What we are going to do

We will turn our ticketing system into a **short video of the working system**, plus a one-page summary, to send to PCB. If they are interested and invite us, we then give a **live demo** from the same system. The goal is to find out if PCB wants to work with us. The goal is **not** to launch a real ticket sale.

**Order of work: video first, live demo only if invited.** So we record everything from the laptop, and we do not need public hosting, trust pages or Urdu until PCB shows interest.

## Why we are doing it this way

- **We cannot contact PCB yet.** So we copy what PCB already uses (TCS for tickets, Cloudflare for their websites, and cards, JazzCash and Easypaisa for payments). Where we don't know, we pick something sensible and make it easy to change.
- **We have very little money.** So we use free tools, and we only *show* the expensive things in the pitch. We don't buy them.
- **A real sale needs PCB's own accounts** (payment accounts, Cloudflare plan). Only PCB can set those up, so we wait for them.

## What the demo will show

1. A fan chooses a match, picks a stand on the stadium map, and pays.
2. The fan gets a QR ticket (on screen and as a PDF).
3. Gate staff scan the QR on a phone. Green means enter, red means stop. A ticket works only once.
4. PCB staff see sales and a live gate dashboard.
5. The ticket page counts down and opens by itself when sales start, with no refresh.
6. A picture of how we protect the site when lakhs of fans arrive.

## How we keep the cost near zero

| What we need | What we use | Cost |
|---|---|---|
| Running the demo in the meeting | Your laptop, shared with Cloudflare Tunnel | $0 |
| A link PCB can open later | Free cloud services (Vercel, Render, Neon) | $0 |
| Payments in the demo | Simulated payments that look real (cards, JazzCash, Easypaisa) | $0 |
| Emails in the demo | Shown inside the demo, no paid mail service | $0 |
| Real payment providers | Free test accounts, later | $0 |
| A proper web address (optional) | A domain name | about $10 a year |

**Good to know:** the free cloud server goes to sleep after 15 minutes without visitors and takes about a minute to wake up. We will show a friendly "waking up" message, and we open it a few minutes before any meeting.

## The steps

1. **Demo mode.** Add a setting that allows simulated payments on a public link, with a banner saying "Demo. Use fake data only".
2. **Sample data.** Realistic matches with flags (men's and women's), clearly labelled as sample data, plus a one-click reset.
3. **Payment screen.** A proper screen where the fan picks card, JazzCash or Easypaisa. Several providers can be switched on or off in settings.
4. **Demo helpers.** A button that starts a sale in one minute (so the countdown can be filmed in one take). A crowd-entering button is optional.
5. **Trust pages.** Terms, privacy, refunds and help (later, only if PCB is interested).
6. **Video script and recording.** A 3 to 5 minute screen recording from the laptop, with a phone for the gate scan. The script is in `docs/video-script.md`.
7. **One-page summary** to send with the video (most of it is in `docs/sale-day-crowd-plan.md`), and our pricing.
8. **Only if PCB invites us:** put it online on the free services for the live demo, add the trust pages, and consider Urdu.

## What we will not do yet

- Connect real payment accounts. PCB must approve those.
- Buy a waiting-room service. We show the idea and the costs instead.
- Use real people's details. The demo uses fake names and fake CNICs only.
- Say PCB has approved anything. We call it a **prototype made for PCB**.

## Risks and how we handle them

| Risk | What we do |
|---|---|
| The free server is slow to wake up | Open it before the meeting. Run the demo from the laptop. |
| The internet fails during the meeting | Keep a screen recording as a backup. |
| Free services change their rules | We checked the current rules, and the system can move to another host, so we are not locked in. |
| PCB asks about things we haven't connected | We explain what is simulated and what the real step would be. |

## What we need to decide

- Our price (setup fee, yearly licence, optional fee per ticket) for the pitch summary.
- Whether to add Urdu now or after the first pitch.

---

*All prices and free-service rules are from public sources checked in November 2026 and may change.*

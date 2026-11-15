# Video Script and Shot List

*A 4 minute screen recording to send to PCB. In simple words: what to say, what to show, and how to get ready.*

**Rules for the video**
- Call it a **prototype made for PCB**. Never say PCB approved or uses it.
- Everything on screen is sample data and fake payments. The yellow demo banner stays visible.
- Speak calmly. Keep each scene short. Do not read out technical words.
- Record in one go per scene. If a scene goes wrong, redo only that scene.

---

## Before you record (10 minutes)

1. Start everything: database, Redis, mail, API (`DEMO_MODE=true` is already in `backend/.env`), and the web app.
2. Admin page: sign in as `admin@example.com`, press **Reset demo data**. This gives clean sample matches.
3. Open three browser windows: fan (`fan@example.com`), admin (`admin@example.com`), and the fixtures page.
4. Phone: open the gate scanner (`/gate`) and sign in as `gate10@example.com`. Test the camera once.
5. Set the screen to a clear size, close other tabs and notifications, use the same password for all logins (`password123`).
6. Do a full practice run once before recording.

All logins use the password `password123`.

---

## The scenes

| # | Time | What you show | What you say |
|---|---|---|---|
| 1 | 0:00 to 0:20 | The fixtures home page with the PCB logo, flags, men's and women's tabs | "This is a ticketing prototype made for PCB. It sells tickets for Gaddafi Stadium, checks them at the gate, and gives PCB staff full control." |
| 2 | 0:20 to 0:35 | Slides in a few lines of text: sale day failures (2018, 2024, Jan 2025, Apr 2026) | "Sale days have failed before when too many fans arrive at once. This is built to avoid that." |
| 3 | 0:35 to 1:05 | Admin: **Start sale in 1 minute**, then the fixtures page with the countdown. When it hits zero the card changes to **Buy Tickets** by itself | "The admin sets when sales open. Fans see a countdown, and the page opens by itself at the exact second, with no refresh." |
| 4 | 1:05 to 2:00 | Fan buys: open the match, pick a stand on the map, choose 2 tickets, enter name and CNIC, reach checkout, choose **JazzCash**, enter a fake number, pay on the test page | "Fans pick their stand on the map. One ticket per CNIC for ID matches. They pay with what they already use: cards, JazzCash, Easypaisa or Raast QR. Seats are held for 10 minutes while they pay." |
| 5 | 2:00 to 2:20 | **My tickets**: the QR ticket on screen, then the PDF download with the buyer's name | "They get a signed QR ticket on screen, by email, and as a PDF. A fake or copied QR does not work." |
| 6 | 2:20 to 3:00 | Phone, gate scanner: scan the ticket, screen turns **green**. Scan it again, screen turns **red** | "Gate staff scan with any phone. Green means enter. The same ticket a second time is red. One ticket, one entry." |
| 7 | 3:00 to 3:30 | Admin: overview sales, the live gate dashboard, payments with refund | "PCB staff see sales and entries live, and can refund a payment from one screen." |
| 8 | 3:30 to 3:50 | Slide: "1,500 fans for 600 tickets, no oversell, no errors" and a waiting-room picture | "We tested 1,500 buyers fighting for 600 tickets. Nobody got a duplicate seat. For a lakh or more fans, we add a waiting room on Cloudflare, which PCB's websites already use." |
| 9 | 3:50 to 4:00 | Slide: contact details and "Can we show you a live demo?" | "If this is useful, we would love to show you a live demo and talk about how it fits with what PCB already runs." |

**Slides needed (3 plain slides):** sale day failures; the load test result and the waiting room idea; contact and next step. Keep each to a few lines.

---

## What to say if PCB asks later

- **"Is the payment real?"** No. In the video it is simulated. The real step is connecting PCB's own payment accounts, which only PCB can approve.
- **"What about TCS counters?"** They continue to work. This runs alongside them.
- **"What does it cost?"** Setup fee plus a yearly licence, with an optional fee per ticket. (Fill in your prices before sending anything.)
- **"Who holds the data?"** PCB owns its data and the system can be hosted where PCB prefers.

---

## After recording

1. Watch it once with sound off. If the screen alone tells the story, it is good.
2. Check that no real names, emails or card numbers appear anywhere.
3. Export as MP4, under 100 MB so it can be sent by email or WhatsApp.
4. Send it with the one-page summary (`docs/sale-day-crowd-plan.md`, shortened).

# Keeping the Ticket Sale Running When Lakhs of Fans Arrive

*A short briefing for PCB decision makers. Costs are list prices from public sources, in US dollars, and must be confirmed with each provider.*

---

## 1. What we are trying to do

When tickets for a big match go on sale (for example Pakistan v India), **one or two lakh fans may open the website in the same minute**, for a stadium that holds far fewer people. If every one of them reaches the booking system at once, it slows down or crashes. Honest fans lose, and resellers with automated tools win.

Our plan is a **virtual waiting room**, the same idea as a queue outside a stadium gate:

- Fans arrive at the site and are placed in an orderly online queue, first come, first served.
- A fixed number of people per minute are let through to buy. The number matches what the booking and payment systems can safely handle.
- Everyone else waits on a simple page that shows their place. They do not need to keep refreshing, and they keep their place.
- Only people who reach the front can book, so the booking system never gets overloaded.

This is paired with two things already built into our system: **one ticket per CNIC** for ID-verified matches, and a booking system tested to **never sell the same seat twice**.

## 2. Why this matters

Ticket sales for popular cricket have failed before, in Pakistan and abroad:

| Event | What happened |
|---|---|
| PSL ticketing, April 2026 | Online sales were paused after heavy traffic crashed the site; fans were sent to counters. |
| PSL ticketing, 2024 and 2018 | A cyberattack on the ticket site (2024) and a website crash (2018). |
| ICC World Cup 2023 (India) | The ticket app and website went down for about 40 minutes at the start of the sale. |
| IPL 2024 opener | The ticketing platform crashed; queues of 1.4 to 2 lakh people were reported for a ground of about 38,000. |
| Taylor Swift (Ticketmaster, 2022) | About 3.5 billion requests, mostly automated bots, overwhelmed the system. |

Successful sales use a waiting room, and often also check people in advance.

## 3. Advantages for PCB

- **No crashes on sale day.** The booking system is protected, so sales stay up.
- **Fairness.** First come, first served in an orderly queue. Combined with one ticket per CNIC, it is hard for bots and resellers to take seats.
- **Better fan experience.** A calm page that shows the person's place, instead of an error page or endless refreshing.
- **Protection for PCB's reputation** on the biggest days of the season.
- **Predictable costs.** Pay for the waiting room only when needed.
- **Existing counters stay as a backup.** TCS and other physical channels remain available if anything goes wrong.

## 4. The options and what they cost

| Option | What it is | What it can and cannot do | Approximate cost |
|---|---|---|---|
| **A. Cloudflare Business plan** | A well-known global provider with a basic waiting room included | First-come queue only. Someone must switch it on by hand. Their standard waiting page (not PCB-branded). | About **$200 to $250 per month** |
| **B. Cloudflare Enterprise** | Same provider, higher tier | Starts automatically at the sale time. PCB-branded page. Random (lottery) option. Dedicated support during the sale. | **Custom quote** (not published) |
| **C. Queue-it** | The best-known specialist waiting-room provider, built for ticket sales | Full-featured, with strong bot protection and expert support | Quote only. Marketplace listings show about **$16,000 to $21,000 per year** |
| **D. AWS Virtual Waiting Room** | An open-source waiting room that we run on Amazon's cloud | Flexible and cheap, but we operate and test it ourselves. Needs raised Amazon limits for very large crowds. | AWS estimates about **$300 for 100,000 users over a 2-hour event** |
| **E. Build it ourselves** | Our own queue inside the website | No extra vendor. But it must itself survive 2 lakh visitors, which is hard and risky. | Engineering time, plus servers |

*Other providers (Akamai, Imperva, DataDome) offer similar enterprise products with prices on request.*

**For the very biggest matches there is another approach: a lottery.** Fans register in advance, winners are drawn at random, and each winner gets a booking time. The Paris 2024 Olympics used this: 4 million people applied, and it avoided a stampede entirely. It is fairer than racing, and it works with options A to D.

## 5. Our recommendation

1. **Now, and for ordinary matches:** start with **Option A**, at a few hundred dollars a month. Our own system handles accounts and the CNIC rule.
2. **For a famous match (Pakistan v India, a final):** request quotes for **Options B and C**, and have us test **Option D** as the low-cost alternative. Choose after a rehearsal with a simulated crowd of about 2 lakh people.
3. **For the very biggest matches:** use **advance registration plus a random draw** for time slots.
4. **Always** keep physical counters as a backup, and make sure the payment provider can handle the admission rate.

## 6. What we need from PCB

- Approval to proceed with Option A, and a monthly budget.
- Permission to request quotes from Cloudflare, Queue-it and optionally Akamai.
- A decision on whether big matches will use first-come or a lottery draw.
- The expected size of the biggest sale and the stadium capacity for it.
- Confirmation of the payment provider (Safepay) and their expected peak capacity.

---

*Prices come from public listings and third-party sources, and may have changed. Treat them as estimates until quoted in writing. Crowd figures for past events come from news reports and are approximate.*

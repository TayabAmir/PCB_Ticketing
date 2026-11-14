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

## 5. Payments: choosing how fans pay (Safepay was only a placeholder)

**How Pakistanis actually pay online.** According to the State Bank of Pakistan's FY2024-25 report, **93% of e-commerce payments use mobile wallets and bank accounts, and only 7% use cards.** PCB's past online sales accepted Easypaisa, JazzCash, cards and Nift, and PSL 11 refunds go back to the original method (JazzCash, Easypaisa or card). So **wallets (JazzCash, Easypaisa) and Raast must come first; cards are secondary.**

| Option | What fans can pay with | Reported fee* | Notes |
|---|---|---|---|
| **Safepay** | Cards, JazzCash, Easypaisa, Raast, PayPak | 2.5% per sale, taxes included (their help page, which says it was updated); one third-party site says 2.9% + Rs 30 | One integration for everything. Settlement time not stated. Online API documentation. |
| **PayFast** (APPS / Avanza) | Cards, wallets, bank accounts, Raast | About 3% reported for cards; wallets 1.5% to 3% | State Bank licensed since 2021. First gateway to offer Raast merchant payments. |
| **Paymob Pakistan** | Cards, JazzCash, Easypaisa | Not published (third parties say 1.5% to 2.5%) | Fast onboarding. |
| **JazzCash and Easypaisa directly** | Their own wallets (the most used by fans) | About 1.5% to 2.5% (third-party estimates) | Merchant account in PCB's own name. Reported next-day settlement. |
| **Bank gateway** (HBL, Bank Alfalah, UBL) | Cards (Alfalah also its wallet and bank accounts) | Not published. Setup up to Rs 100,000 (HBL's FAQ) | Needs a PCB account with that bank. Card processing is slower to settle. |
| **Raast QR directly** | Any bank or wallet app by scanning | Lowest. The government is reimbursing 0.5% (up to Rs 100) per payment until June 2026 | Instant. Growing quickly. |

*Fees come from provider pages, news and comparison sites. They conflict and must be confirmed in writing.

**Two risks to understand**
- **Wallet providers cut off middlemen in 2026.** After a federal investigation into online gambling (September 2026), JazzCash and Easypaisa were reported to have suspended payment collection for aggregators, and several payment companies reported frozen or delayed settlements. The reports do not name Safepay, PayFast or Paymob. PCB should ask each provider directly whether wallet payments are working today. **A direct PCB account with JazzCash and Easypaisa avoids this risk.**
- **Wallets have outages.** JazzCash had a roughly two-hour processing outage in April 2026, and Easypaisa had problems in May and June 2026. On sale day we should not depend on a single provider.

**Our approach:** our system is built so the payment provider can be swapped or combined. We can offer fans several ways to pay and fall back to another provider if one has trouble.

**Questions every provider must answer in writing:** how many payments per second they can handle on sale day and whether they will rehearse it with us; whether JazzCash and Easypaisa are live today; fee at PCB's volume; days to settle money; refunds through their system; and support during the sale.

## 6. Our recommendation

1. **Now, and for ordinary matches:** start with **Option A**, at a few hundred dollars a month. Our own system handles accounts and the CNIC rule.
2. **For a famous match (Pakistan v India, a final):** request quotes for **Options B and C**, and have us test **Option D** as the low-cost alternative. Choose after a rehearsal with a simulated crowd of about 2 lakh people.
3. **For the very biggest matches:** use **advance registration plus a random draw** for time slots.
4. **Payments:** do not rely on a single provider. Use one provider that offers cards, wallets and Raast in one checkout (shortlist Safepay and PayFast, chosen on written quotes and a sale-day rehearsal), plus **direct PCB merchant accounts with JazzCash and Easypaisa** as the main wallet route and backup. Add Raast QR.
5. **Always** keep physical counters as a backup, and make sure the payment provider can handle the admission rate.

## 7. What we need from PCB

- Approval to proceed with Option A, and a monthly budget.
- Permission to request quotes from Cloudflare, Queue-it and optionally Akamai.
- A decision on whether big matches will use first-come or a lottery draw.
- The expected size of the biggest sale and the stadium capacity for it.
- Permission to open merchant accounts with JazzCash and Easypaisa in PCB's name, and to request quotes from Safepay, PayFast and one bank.
- Who pays the payment fee (PCB, or added to the ticket price as a convenience fee).

---

*Prices come from public listings and third-party sources, and may have changed. Treat them as estimates until quoted in writing. Crowd figures for past events come from news reports and are approximate.*

# PCB Digital Ticketing: Built for Sale Day

*A product proposal for PCB. It describes what the platform does, how it fits with what PCB already uses, and the options for handling very large crowds and payments. Costs are list prices from public sources, in US dollars, and must be confirmed in writing.*

---

## 1. What we have built

A complete digital ticketing platform for Gaddafi Stadium:

- **Fans** pick a match, choose their stand on an interactive stadium map, pay online, and receive a QR ticket (on screen and as a PDF) showing their name and, for ID-verified matches, their CNIC.
- **One ticket per CNIC** for ID-verified matches, and a booking engine tested never to sell the same seat twice.
- **Gate staff** scan the QR code on any phone. The screen turns green (admit) or red (do not admit), and a ticket can only be used once.
- **PCB administrators** create matches, set prices and sale times, watch sales and a live gate dashboard, and manage refunds.
- It is **tested under load**: 1,500 simultaneous buyers for 600 tickets with no overselling, no duplicate entries and no errors.

## 2. What PCB uses today (from public information)

| Area | What we found |
|---|---|
| **Online ticket sales** | The official PSL site is pcb.tcs.com.pk, reported to be run by TCS for PSL 10 and 11, with paper tickets collected at TCS Express Centres. Earlier PCB sales used Bookme.pk (from 2021, with QR entry) and Yayvo with TCS (2017 to 2019). |
| **Payment methods** | Cards, **JazzCash** and **Easypaisa**. Bookme also supported HBL, Bank Alfalah and Askari. PSL 11 refunds go back to the original method. |
| **Website protection** | PCB's websites (pcb.com.pk and pcb.tcs.com.pk) run behind **Cloudflare**, visible in their public web headers. |
| **Ticket rules** | A limit per CNIC (five per match for the 2026 tri-series) and physical counters as a fallback. |
| **Direction** | In March 2026 PCB was reported to be **considering digital tickets for VIP and Premium enclosures** in Karachi, Lahore and Rawalpindi, to speed up entry. |
| **Pain points** | Sale-day failures: 2018 (website crash), 2024 (cyberattack on the ticket site), January 2025 (Champions Trophy site down under heavy traffic), April 2026 (PSL online sales paused after a crash). |

**How our platform fits.** It works alongside this setup rather than replacing it overnight: TCS counters and physical tickets can continue, fans pay with the **same methods they already use** (cards, JazzCash, Easypaisa), and the crowd protection below uses **Cloudflare**, which PCB's sites already run on.

Sources are news reports and public web information, so details may be out of date.

## 3. The problem this plan solves

For a big match (for example Pakistan v India), **one or two lakh fans may open the website in the same minute** for a stadium that holds far fewer. If every one of them reaches the booking system at once, it slows down or crashes, honest fans lose, and automated tools win. Reported queues of 1.4 to 2 lakh people for a 38,000-seat IPL ground show this is realistic.

The answer is a **virtual waiting room**, like a queue outside a stadium gate: fans wait in an orderly online line (first come, first served), a fixed number per minute are let through to buy, and the booking system never gets overloaded. Combined with one ticket per CNIC, it is hard for bots and resellers to take the seats.

## 4. Advantages for PCB

- **No crashes on the biggest days**, and protection for PCB's reputation.
- **Fairness:** an orderly queue plus the CNIC rule.
- **A calmer fan experience:** a page that shows their place, instead of an error.
- **Faster entry** with QR tickets and phone scanning at the gate.
- **Predictable cost:** pay for extra capacity only when needed.
- **A safety net:** physical counters and TCS remain available.

## 5. Waiting room options and costs

| Option | What it is | Approximate cost |
|---|---|---|
| **A. Cloudflare Business plan** | PCB's sites already run on Cloudflare. Basic waiting room included: first-come queue, switched on by hand, standard waiting page. | About **$200 to $250 per month** |
| **B. Cloudflare Enterprise** | Starts automatically at sale time, PCB-branded page, random (lottery) option, support during the sale. | **Custom quote** |
| **C. Queue-it** | The best-known specialist ticketing waiting room, with bot protection. | Quote only; marketplace listings show about **$16,000 to $21,000 per year** |
| **D. AWS Virtual Waiting Room** | Open source, run on Amazon's cloud by us. | AWS estimates about **$300 for 100,000 users over 2 hours** |
| **E. Built into our platform** | No extra vendor, but it must survive the whole crowd itself, which is risky. | Engineering time and servers |

**Recommendation:** start with **Option A**, since PCB is already on Cloudflare. For a famous match, move to **Option B** (or compare with C and D) after a rehearsal with a simulated crowd. For the very biggest matches, consider **advance registration and a random draw** with time slots, as the Paris 2024 Olympics did.

## 6. Payments: matching what fans already use

According to the State Bank of Pakistan's FY2024-25 report, **93% of e-commerce payments use wallets and bank accounts, and only 7% use cards.** Fans expect JazzCash and Easypaisa first, which matches what PCB's ticketing has accepted.

| Provider | Pay with | Reported fee* |
|---|---|---|
| **Safepay** | Cards, JazzCash, Easypaisa, Raast, PayPak | 2.5% with taxes included (some sites say 2.9% + Rs 30) |
| **PayFast** (APPS) | Cards, wallets, bank accounts, Raast | About 3% for cards; wallets 1.5% to 3% |
| **Paymob Pakistan** | Cards, JazzCash, Easypaisa | Not published |
| **JazzCash and Easypaisa directly** | Their own wallets | About 1.5% to 2.5% |
| **Bank gateways** (HBL, Alfalah, UBL) | Cards | Not published; HBL setup up to Rs 100,000 |
| **Raast QR** | Any bank or wallet app | Lowest; the government reimburses 0.5% (up to Rs 100) until June 2026 |

*Fees come from provider pages, news and comparison sites and conflict. Confirm in writing.

**Risks to plan for**
- In late 2026, JazzCash and Easypaisa were reported to have suspended payment collection for middlemen (aggregators) after an online-gambling investigation. A direct merchant account avoids this.
- Wallets have outages (JazzCash in April 2026, Easypaisa in May and June 2026). We should not depend on one provider on sale day.

**Our approach:** the platform accepts **several payment providers at once** and can fall back to another if one has trouble. Fans see cards, JazzCash and Easypaisa. Whichever gateway PCB or TCS already works with can be plugged in without rebuilding.

## 7. Designed so PCB can change things easily

Anything that depends on a vendor is a replaceable part, not hard-wired:

- **Payment providers:** switch on, switch off or add providers from settings.
- **Waiting room and website protection:** works with Cloudflare today and can move to another provider.
- **Match rules:** the CNIC rule, tickets per booking, sale times and prices are set by PCB admins for each match.
- **Branding:** PCB logo, name and texts come from settings.

## 8. To agree with PCB

- Which payment gateway and merchant accounts to use (PCB's existing partners first).
- The Cloudflare plan for the sale-day waiting room.
- First-come or a lottery draw for the biggest matches.
- Who pays the payment fee: PCB, or a convenience fee added to the ticket.
- How the platform works alongside TCS counters and any existing ticketing agreement.
- The sale-day rehearsal date and the expected crowd size for the biggest match.

---

*Prices and past events come from public listings, news reports and public web information, and may have changed. Treat them as estimates until confirmed.*

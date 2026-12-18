# Madoka v32.0.0 — Implementation report (honest status)

## Command counts (from `scripts/cov.ts`, `scripts/count.mts`)
* Menu catalog you supplied: **665** names → **665 registered with a real handler, 0 missing**.
* Registered names in total: **709** (706 listed in `.menu`/Command Center + 3 hidden helpers such as `bankwithdraw`, `groupkick`). 5 of the 709 are aliases (`approvepay`, `rejectpay`, `payments`, `giftcard`, …). The extra ~44 beyond the menu are: Coins/premium/payments/legal/owner finance (`coins`, `coinshop`, `buycoins`, `buypremium`, `paid`, `myorders`, `premium*`, `refund`, `terms`, `privacy`, `rules`, `approve/reject`, `pendingorders`, `viewpayments`, `earnings`, `premiumlist`, `sales*`, `refundorder`, `grantcoins`, `grantpremium`), `community`, `addbot`, `cardshop`, `favcard`, `trade`, `hunter`, `givemana`, `manaboost`, `hold`.
* Duplicates: **0** (registry refuses to load on a duplicate).
* **Implemented** = every one of them has a real handler (no placeholders, no "coming soon").
* **Tested** = every registered command was executed once as a normal player and once as the Owner (`scripts/sweep.ts`, also inside `tests/core.test.ts`): **0 internal errors**. Beyond that, behaviour is asserted by targeted tests for the areas below — most commands are *smoke-tested only*, not behaviour-tested.

## Test run (`npm test`, offline, in-memory SQLite)
**54 tests, 54 pass, 0 fail.** Areas: registry coverage + duplicates, Madoka design (header/boxes/footer, no 🌸 in `.profile`, no old frames), registration, XP curve, safe calculator, argument parsing, economy (ledger, transfers, idempotency, concurrency/no overdraft, bank/loan, daily once, negative-credit bug fixed), combat engine determinism, PvE/PvP settle exactly once, pathways (71, renamed, level gate), stands, **cards (200, rarities, odds, packs, shop with Coins, Monarch pack = Epic+, milestones paid once, atomic trade, gifts only duplicates)**, Pokémon, equipment, guilds/kingdoms, soulmate + meters, gamble opt-in with virtual chips, payments (config-only prices, approve once, owner-only, reference reuse refused, premium multipliers, refunds, earnings hidden from non-staff), Monarch/Ruler mana-only rule, AI fallback (mocked providers), owner JID/LID recognition, persistence across DB reopen, web register/login/cookie flags/CSRF/logout/scrypt/rate-limit, website ↔ WhatsApp link-code sync, owner-only web API, Command Center count = registry.

## Checked outside `npm test`
* **Real browser run** (headless Google Chrome via `scripts/browser.mts`, needs puppeteer): landing, register form → ARISE alert, dashboard `.daily` button, all 13 pages render, 11/11 Economy buttons and 12/12 Combat buttons produce engine output, form validation message, no JS errors except the expected 401 before login. This run found and fixed a real bug (top-level `await` in `app.js`). It is a manual script, not part of `npm test`.
* **PostgreSQL 16**: all three migrations (`001`–`003`, 48 tables) apply cleanly with `ON_ERROR_STOP`; 200 card rows upsert. The portable SQL was not otherwise run on Postgres.
* Server boot without `DATABASE_URL` fails with a clear message; `whatsapp.ts` and `pg.ts` load.

## NOT verified — please read
* **No live WhatsApp test.** Baileys code (`src/bot/whatsapp.ts`: pairing, reconnect, LID learning, group admin actions, media/sticker via sharp, welcome, antilink) was written but never run against WhatsApp. Expect to debug on first pairing.
* `pg`, `@whiskeysockets/baileys`, `qrcode`, `sharp` were **not installed** in the build sandbox (no network), so the `pg` adapter (`src/db/pg.ts`), QR rendering and image tools never executed. Dependency versions in `package.json` are unverified — run `npm install` and `npm test`.
* No `tsc` type-check was run (no `@types/node` offline); code runs through `tsx`.
* `.weather` needs internet (open-meteo). AI replies need a real API key; only mocked providers were tested.
* Moniepoint is a **manual** flow; no bank API is called, no payment was ever made in testing. Legal texts are templates, not legal advice.
* Sound on the website is a simple WebAudio beep, off by default, toggle in the header; not audibly verified.

## Deviations from the original spec (disclosed)
* SQL migration files instead of Prisma; static SPA served by `node:http` instead of Next.js; no Express.
* Pathways: **71, as listed (Set B)**. Their skills are *generated from 9 archetypes* (striker, guardian, trickster, mystic, healer, venom, control, cosmic, assassin) with the pathway name in the skill names — balanced and working, but not 71 hand-written skill sets. Removed the three earlier example pathways (Fool/Tyrant/Sun). Bot commands `.monarchs/.harbingers/.messengers/.rulers` are unchanged.
* Cards: 200 (110 common / 50 rare / 24 epic / 12 legendary / 3 monarch / 1 abyssal), odds 55/25/12/6/1.5/0.5. Each is *pathway + character*; the characters are generic ranks (Scout, Paladin, Emperor…), not named story characters. Sources: `.daily` pack (premium: +1 pack), `.collect` (1 card / 2 h, 1 h for premium, alongside miner income), win drop 20 % (PvE and PvP wins), `.cardshop` with Coins, `.card` with BTG. **Monarch War → guaranteed Legendary+ is NOT wired** (no Monarch War battle exists in the engine; the drop helper `winDrop(…,'war')` is ready for it). Milestone rewards 25/50/100/150/200 pay once; the "special profile border" is shown as a text line on `.profile`.
* Profile/Hunter have no Class or Strength/Agility/… (the engine has no such stats; nothing is invented): `.hunter` shows Attack/Defense/Speed/Crit/Power and real win/loss/tower/survival records.
* The register page of your HTML sample is not copied: its member/online counts were invented numbers and it loads an external image. The site shows only real numbers (commands/pathways/cards/stands from the registry and catalog). It does not ask for age; WhatsApp is linked with a one-time `.link` code.
* Ambiguous commands, as implemented: `.pvp4/.p4/.ffa` = 4-player free-for-all lobby; `.xm` = XP-boost purchase; `.wat` = world activity; `.buydungeon` = permanent pass; `.approve` = approve an order (ORD-…) else whitelist for PRIVATE mode; `.out` removes a whitelist entry. Group-admin member removal is hidden command `groupkick`; combat `.kick` keeps the name, so group admins cannot use `.kick @user` to remove members. Gamble group chats use virtual chips (1 chip = 10 BTG, opt-in per group, no cash value).
* Monarchs/Rulers can only increase MANA: message "Monarchs/Rulers can only increase MANA. Use .grantmana".

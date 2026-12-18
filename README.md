# 𝙼𝙰𝙳𝙾𝙺𝙰 — THE MONARCH SYSTEM (v32.0.0)

One game engine, one PostgreSQL database, two platforms: a **WhatsApp bot** (Baileys) and a **website** that share the same accounts, wallets, cards, guilds and leaderboards. Creator: Benjamin. Prefix: `.`

> Read **IMPLEMENTATION_REPORT.md** first: it states exactly what was tested and what was not.

## What is in the box
| Part | Where |
|---|---|
| Command registry + dispatcher (permissions, cooldowns, dedupe, PRIVATE mode) | `src/commands/` |
| Game engine (economy ledger, combat, battles, pathways, cards, stands, payments) | `src/engine/` |
| Static data (71 pathways, 200 cards, stands, items, authority skills, menu catalog) | `src/data/` |
| WhatsApp connector (Baileys, DB-stored auth state, QR / pairing code) | `src/bot/whatsapp.ts` |
| HTTP server: API + website + legal pages + `/health` + `/qr` | `src/server/http.ts`, `web/`, `public/assets/` |
| AI fallback OpenRouter → OpenAI → Groq → Gemini (18 s timeout, 220 tokens, never crashes the bot) | `src/ai/providers.ts` |
| SQL migrations (run automatically on start) | `src/db/migrations/` |
| Tests | `tests/` |

Everything runs as **one Node process** (`npm start`): bot + API + website.

## Run it locally
```bash
npm install
cp .env.example .env        # fill DATABASE_URL, OWNER_NUMBER, SESSION_SECRET, QR_KEY
npm run migrate             # optional – start also migrates
npm start                   # website on http://localhost:3000
npm test                    # offline test-suite (uses node:sqlite in memory, no network)
```
Needs Node 22+. Tests need no database server and no network.

### Pairing WhatsApp
Start the app, open `http://localhost:3000/qr?key=<QR_KEY>` and scan with *WhatsApp → Linked devices*. Or set `PAIRING_NUMBER` (digits only) and use the pairing code printed in the logs. The session is stored in the database table `bot_auth`, so redeploys and restarts do not log you out.

## 1. Database — Neon
1. Create a project at neon.tech. In **Connection details** copy two strings:
   * **Pooled** (host contains `-pooler`) → `DATABASE_URL`
   * **Direct** (untick *Pooled connection*) → `DIRECT_URL`
   Both must end with `?sslmode=require`.
2. Put them in `.env` (local) or in Render's environment (below).
3. `npm run migrate` applies `001_init.sql`, `002_payments.sql`, `003_cards.sql` and seeds cards/stands. `npm run db:check` prints the tables it can see. Migrations are recorded in `_migrations`, so re-running is safe.

## 2. GitHub — and the "Password authentication is not supported" error
GitHub removed account-password logins for git. Use a **Personal Access Token (PAT)** or SSH.
```bash
git init
git add .
git commit -m "Madoka v32"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```
If you see `remote: Support for password authentication was removed … Password authentication is not supported for Git operations`:
1. GitHub → *Settings → Developer settings → Personal access tokens* → create a **fine-grained token** for this repo with **Contents: Read and write** (a classic token needs the `repo` scope).
2. When git asks for a password, paste the **token** (username = your GitHub username).
3. A stale saved password causes the same error. Clear it: Windows *Credential Manager → Windows Credentials → delete `git:https://github.com`*; macOS *Keychain Access → delete the github.com entry*; Linux `git credential-cache exit` / `git config --global --unset credential.helper`. Then push again. Git Credential Manager will prompt for a browser sign-in or a token.
4. Alternatively switch the remote to SSH: `git remote set-url origin git@github.com:<you>/<repo>.git`.
5. Never put the token in the code, in `.env.example` or in the remote URL you share. `.env` is already in `.gitignore`.

## 3. Render
1. *New → Blueprint* (uses `render.yaml`) or *New → Web Service* from your repo.
2. Build command `npm install`, start command `npm start`, health check path `/health`, Node 22.
3. Environment variables: everything in `.env.example` you need — at minimum `DATABASE_URL`, `OWNER_NUMBER`, `SESSION_SECRET`, `QR_KEY`, `PUBLIC_URL`. Add AI keys and the Moniepoint/price variables if you want them.
4. Deploy, open the logs, then visit `https://<service>.onrender.com/qr?key=<QR_KEY>` and scan.
5. Restart recovery: the WhatsApp session and all game state live in Postgres, so a restart reconnects on its own. Note: Render's free plan sleeps after inactivity — a sleeping service does not receive WhatsApp messages. Use a paid instance (or an external uptime pinger on `/health`) for an always-on bot.

## Payments (manual Moniepoint flow)
Players order Coins or a premium pass (`.coinshop`, `.buycoins <pack>`, `.buypremium <tier>` or the Economy page), pay by bank transfer using the order reference as narration, then submit `.paid ORD-XXXXXXXX <bank reference>`. **Nothing is delivered until the Owner approves** (`.approve ORD-…` / `.approvepay`, or the Owner dashboard). Prices exist only if you set `PRICE_COINS_*` / `PRICE_PASS_*`; unset = cannot be ordered. BTG is a game currency: the NGN figure is a display estimate and BTG can never be withdrawn. `.terms`, `.privacy`, `.refund`, `.rules` are working templates — **have them reviewed by a qualified person before taking real money**.

## Owner recognition
`OWNER_NUMBER`/`OWNERS` are matched against the WhatsApp number whether WhatsApp delivers it as a phone JID or a LID (the bot learns LID↔number pairs). Owner status is decided server-side only.

## Staying online
* Only one process may hold the WhatsApp session: a database lease stops a second instance (for example during a Render redeploy) from answering every message twice.
* Crashes are logged, not fatal (`uncaughtException`/`unhandledRejection` handlers); WhatsApp reconnects automatically (and after a 3-minute watchdog); the service pings its own `/health` every 4 minutes using `PUBLIC_URL` (or Render's `RENDER_EXTERNAL_URL`) so a free instance is not put to sleep by inactivity.
* If the bot ever says you are not the owner: set `OWNER_NUMBER`/`OWNERS` (digits only), and as a fallback set `OWNER_KEY` and send `.claimowner <key>` once in a private chat (then delete that message).

## Design
Every menu/profile output uses the Madoka header, `*⚔️ TITLE ⚔️*` + `┣ ✦ .command` boxes and the `𝙼𝙰𝙳𝙾𝙺𝙰 • THE MONARCH SYSTEM` footer. `.menu` sends `assets/menu.jpg` with the menu as caption (text only if the file is missing). Replace `assets/menu.jpg` to change the banner.

// WhatsApp connector (Baileys). NOT exercised by the automated tests: it needs a live WhatsApp session.
import type { App } from '../engine/core.ts';
import { runLine } from '../commands/run.ts';
import { learn, resolvePhone } from './identity.ts';
import { randomUUID } from 'node:crypto';
import { makeEnv } from '../engine/core.ts';
import { log } from '../core/log.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

async function dbAuthState(app: App, B: any) {
  const get = async (k: string) => (await app.db.get('SELECT value FROM bot_auth WHERE key=?', [k]))?.value;
  const put = (k: string, v: string) => app.db.run('INSERT INTO bot_auth(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, v]);
  const del = (k: string) => app.db.run('DELETE FROM bot_auth WHERE key=?', [k]);
  const credsRaw = await get('creds'); const creds = credsRaw ? JSON.parse(credsRaw, B.BufferJSON.reviver) : B.initAuthCreds();
  return { state: { creds, keys: {
    get: async (type: string, ids: string[]) => { const out: any = {}; for (const id of ids) { const v = await get(`${type}-${id}`); if (v) { let x = JSON.parse(v, B.BufferJSON.reviver); if (type === 'app-state-sync-key') x = B.proto.Message.AppStateSyncKeyData.fromObject(x); out[id] = x; } } return out; },
    set: async (data: any) => { for (const [type, m] of Object.entries<any>(data)) for (const [id, v] of Object.entries<any>(m)) v ? await put(`${type}-${id}`, JSON.stringify(v, B.BufferJSON.replacer)) : await del(`${type}-${id}`); } } },
    saveCreds: () => put('creds', JSON.stringify(creds, B.BufferJSON.replacer)) };
}
export function startWhatsApp(app: App, assetsDir: string) {
  const st: { qr: string | null; sock: any; connected: boolean } = { qr: null, sock: null, connected: false };
  let backoff = 2000, stopped = false, connecting = false, lastOpen = Date.now(); const me = randomUUID();
  /** Only one process may hold the WhatsApp session (two = every reply twice, and WhatsApp kicks one with a 440 'conflict'). */
  async function haveLease(): Promise<boolean> {
    const now = Math.floor(Date.now() / 1000); const id = (await app.db.get("SELECT value FROM bot_config WHERE key='wa_lease_id'"))?.value, at = Number((await app.db.get("SELECT value FROM bot_config WHERE key='wa_lease_at'"))?.value ?? 0);
    if (id && id !== me && now - at < 45) return false;
    for (const [k, v] of [['wa_lease_id', me], ['wa_lease_at', String(now)]]) await app.db.run('INSERT INTO bot_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, v]);
    return true;
  }
  const lease = setInterval(async () => { try { if (stopped) return; const ok = await haveLease(); if (!ok && st.sock) { log.warn('another instance owns the WhatsApp session — standing down'); drop(); } } catch { } }, 15000);
  function drop() { try { st.sock?.ev?.removeAllListeners?.(); st.sock?.end?.(undefined); } catch { } st.sock = null; st.connected = false; }
  const later = (ms: number) => setTimeout(() => connect().catch(e => { log.error('reconnect failed', e); later(Math.min(ms * 2, 60000)); }), ms);
  // WhatsApp/DB round-trips dominate latency: cache group metadata, group settings and profile-picture URLs for a short time.
  const memo = new Map<string, { v: any; t: number }>();
  const cached = async <T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> => { const h = memo.get(key); if (h && Date.now() - h.t < ttl) return h.v; const v = await load(); memo.set(key, { v, t: Date.now() }); if (memo.size > 2000) for (const k of [...memo.keys()].slice(0, 500)) memo.delete(k); return v; };
  const asset = (r: any) => { const cand = r.image?.file ? [r.image.file] : r.image?.asset ? [join(assetsDir, r.image.asset + '.jpg'), join(assetsDir, r.image.asset + '.png')] : []; return cand.find(existsSync); };
  async function connect() {
    if (connecting || stopped) return; connecting = true; try { if (!(await haveLease())) { log.info('WhatsApp session is held by another instance; retrying in 20s'); later(20000); return; } await open(); } finally { connecting = false; }
  }
  async function open() {
    drop();
    let B: any, QR: any; try { B = await import('@whiskeysockets/baileys'); } catch { log.error('Baileys is not installed — run npm install. WhatsApp disabled.'); return; }
    try { QR = await import('qrcode'); } catch { /* optional */ }
    const mod = B.default && B.makeWASocket === undefined ? B : B; const make = mod.default?.default ?? mod.default ?? mod.makeWASocket;
    const { state, saveCreds } = await dbAuthState(app, B); const { version } = await B.fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    const sock = make({ auth: state, version, printQRInTerminal: false, browser: ['Madoka', 'Chrome', '1.0'], markOnlineOnConnect: false, logger: { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}, child() { return this; } } });
    st.sock = sock; sock.ev.on('creds.update', saveCreds);
    if (app.cfg.pairingNumber && !state.creds.registered) setTimeout(async () => { try { const code = await sock.requestPairingCode(app.cfg.pairingNumber); log.info('WhatsApp pairing code:', code); (st as any).pairing = code; } catch (e) { log.warn('pairing failed', e); } }, 3000);
    sock.ev.on('connection.update', async (u: any) => {
      if (u.qr) { st.qr = QR ? await QR.toDataURL(u.qr) : null; }
      if (u.connection === 'open') { st.connected = true; lastOpen = Date.now(); st.qr = null; backoff = 2000; log.info('WhatsApp connected'); }
      if (u.connection === 'close') { st.connected = false; const code = u.lastDisconnect?.error?.output?.statusCode; log.warn('WhatsApp closed, code', code);
        if (code === B.DisconnectReason.loggedOut) { log.warn('WhatsApp logged out — clearing session; scan the QR again'); await app.db.run('DELETE FROM bot_auth'); }
        if (!stopped && sock === st.sock) { drop(); const wait = code === 440 ? 30000 : code === 515 || code === 428 ? 1000 : backoff; later(wait); backoff = Math.min(backoff * 2, 60000); } }
    });
    sock.ev.on('contacts.upsert', async (cs: any[]) => { const env = makeEnv(app); for (const c of cs) if (c.lid && c.id) await learn(env, c.lid, c.id).catch(() => {}); });
    sock.ev.on('group-participants.update', async (e: any) => { try { if (e.action !== 'add') return; const g = await app.db.get('SELECT data FROM group_settings WHERE group_id=?', [e.id]); const s = g ? JSON.parse(g.data) : null; if (!s?.welcome) return; for (const p of e.participants) { const j = typeof p === 'string' ? p : p.id; await sock.sendMessage(e.id, { text: (s.welcomeText || 'Welcome {name}!').replace('{name}', '@' + j.split('@')[0]), mentions: [j] }); } } catch (er) { log.warn('welcome failed', er); } });
    sock.ev.on('messages.upsert', async ({ messages, type }: any) => {
      if (type !== 'notify') return;
      for (const m of messages) { try { await handle(sock, B, m); } catch (e) { log.error('message handler', e); } }
    });
  }
  async function handle(sock: any, B: any, m: any) {
    if (!m.message || m.key.remoteJid === 'status@broadcast') return;
    const jid = m.key.remoteJid as string, isGroup = jid.endsWith('@g.us'); const sender: string = isGroup ? (m.key.participant || m.participant) : jid;
    const msg = m.message?.ephemeralMessage?.message ?? m.message; const text = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || msg.videoMessage?.caption || '';
    const ctxi = msg.extendedTextMessage?.contextInfo; const mentionedJids: string[] = ctxi?.mentionedJid || [];
    const alt = m.key.participantAlt || m.key.remoteJidAlt; const env = makeEnv(app); if (alt && sender) await learn(env, sender.includes('@lid') ? sender : alt, sender.includes('@lid') ? alt : sender).catch(() => {});
    { const pn = m.key.senderPn || m.key.participantPn || m.participantPn; if (pn && sender?.includes('@lid')) await learn(env, sender, pn).catch(() => {});
      else if (sender?.includes('@lid') && !(await resolvePhone(env, sender))) { const got = await sock.signalRepository?.lidMapping?.getPNForLID?.(sender.split('@')[0]).catch?.(() => null) ?? null; if (got) await learn(env, sender, String(got).includes('@') ? got : got + '@s.whatsapp.net').catch(() => {}); } }
    let group: any, isAdmin = false;
    if (isGroup) { const md = await cached('gm:' + jid, 60000, () => sock.groupMetadata(jid).catch(() => null)); const me = sock.user?.id?.split(':')[0]; const part = md?.participants || []; for (const p of part) { if (p.lid && (p.phoneNumber || p.jid)) await learn(env, p.lid, p.phoneNumber || p.jid).catch(() => {}); else if (p.id?.includes('@lid') && p.phoneNumber) await learn(env, p.id, p.phoneNumber).catch(() => {}); } isAdmin = !!part.find((p: any) => (p.id === sender || p.lid === sender) && p.admin);
      group = { botIsAdmin: !!part.find((p: any) => (p.id?.split(':')[0].split('@')[0] === me) && p.admin), members: async () => part.map((p: any) => ({ jid: p.id, admin: !!p.admin })), info: async () => ({ subject: md?.subject, size: part.length, desc: md?.desc }), kick: (j: string[]) => sock.groupParticipantsUpdate(jid, j, 'remove'), add: (j: string[]) => sock.groupParticipantsUpdate(jid, j, 'add'), promote: (j: string[]) => sock.groupParticipantsUpdate(jid, j, 'promote'), demote: (j: string[]) => sock.groupParticipantsUpdate(jid, j, 'demote'), setAnnounce: (on: boolean) => sock.groupSettingUpdate(jid, on ? 'announcement' : 'not_announcement'), inviteLink: async () => 'https://chat.whatsapp.com/' + await sock.groupInviteCode(jid) };
      const gs = await cached('gs:' + jid, 20000, () => app.db.get('SELECT data FROM group_settings WHERE group_id=?', [jid])); const s = gs ? JSON.parse(gs.data) : {};
      if (s.antilink && /(https?:\/\/|chat\.whatsapp\.com)/i.test(text) && !isAdmin && !m.key.fromMe && group.botIsAdmin) { await sock.sendMessage(jid, { delete: m.key }).catch(() => {}); return; } }
    if (!text.trim() && !msg.imageMessage && !msg.stickerMessage) return;
    const mentions = mentionedJids.map(j => ({ jid: j, name: '@' + j.split('@')[0] }));
    const replied = ctxi?.participant && ctxi.quotedMessage ? { jid: ctxi.participant, name: '@' + ctxi.participant.split('@')[0] } : undefined;
    const quoted = ctxi?.quotedMessage; const quotedMedia = quoted && (quoted.stickerMessage || quoted.imageMessage || quoted.videoMessage || quoted.viewOnceMessageV2 || quoted.viewOnceMessage) ? { message: quoted, key: { remoteJid: jid, id: ctxi.stanzaId, participant: ctxi.participant } } : undefined;
    const r = await runLine(app, { text, platform: 'whatsapp', senderJid: sender, senderName: m.pushName || 'Hunter', msgId: m.key.id, fromMe: m.key.fromMe, mentions, replied, isGroup, groupId: isGroup ? jid : undefined, isGroupAdmin: isAdmin, group, quotedMedia, media: msg.imageMessage ? { message: m } : undefined, extra: { lid: sender.includes('@lid') ? sender : undefined, pn: alt } });
    if (!r) return;
    let out: any = { text: r.text, mentions: r.mentions }; const f = r.image && asset(r);
    if (r.image?.jid) { const cands = [r.image.jid]; const ph = await resolvePhone(makeEnv(app), r.image.jid).catch(() => null); if (ph) cands.push(ph + '@s.whatsapp.net'); let url: string | null = null; for (const j of cands) { url = await cached('pp:' + j, 600000, () => sock.profilePictureUrl(j, 'image').catch(() => null)); if (url) break; }
      if (url) out = { image: { url }, caption: r.text, mentions: r.mentions }; else if (f) out = { image: readFileSync(f), caption: r.text, mentions: r.mentions }; }
    else if (f) out = { image: readFileSync(f), caption: r.text, mentions: r.mentions };
    if (r.action === 'sticker' || r.action === 'toimage' || r.action === 'viewonce') out = await media(sock, B, r.action, quotedMedia ?? { message: m }, out);
    if (r.doc) out = { document: readFileSync(r.doc.path), fileName: r.doc.name, mimetype: 'application/json', caption: r.text };
    // WhatsApp image captions are limited (~1000 chars): keep the first part as the caption, send the rest as text.
    let rest: string[] = [];
    if (out.image && typeof out.caption === 'string' && out.caption.length > 1000) { const parts = splitText(out.caption, 1000); out = { ...out, caption: parts[0] }; rest = parts.slice(1); }
    await sock.sendMessage(jid, out, { quoted: m });
    for (const part of rest) await sock.sendMessage(jid, { text: part, mentions: r.mentions });
    if (r.action === 'shutdown') setTimeout(() => process.exit(0), 500);
  }
  async function media(sock: any, B: any, act: string, q: any, fallback: any) {
    try {
      const buf: Buffer = await B.downloadMediaMessage(q, 'buffer', {}); const sharp = (await import('sharp')).default;
      if (act === 'sticker') return { sticker: await sharp(buf).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp().toBuffer() };
      if (act === 'toimage') return { image: await sharp(buf).png().toBuffer(), caption: '🖼️ Done' };
      return { image: buf, caption: '👁️ Revealed' };
    } catch (e) { log.warn('media op failed', e); return { text: '⚠️ Could not process that media (video stickers need ffmpeg and are not supported).' }; }
  }
  // repeating announcements
  const tick = setInterval(async () => { if (!st.connected) return; try { const rows = await app.db.all("SELECT group_id,data FROM group_settings WHERE data LIKE '%\"announce\"%'"); for (const r of rows) { const s = JSON.parse(r.data); const a = s.announce; if (a && Date.now() - a.last >= a.every) { a.last = Date.now(); await app.db.run('UPDATE group_settings SET data=? WHERE group_id=?', [JSON.stringify(s), r.group_id]); await st.sock.sendMessage(r.group_id, { text: '📣 ' + a.text }); } } } catch (e) { log.warn('announce', e); } }, 60e3);
  app.notify = async (userId: string, text: string) => { const u = await app.db.get('SELECT phone FROM users WHERE id=?', [userId]); if (u?.phone && st.connected) await st.sock.sendMessage(u.phone + '@s.whatsapp.net', { text }); };
  const watchdog = setInterval(() => { if (!stopped && !st.connected && !connecting && Date.now() - lastOpen > 180000) { log.warn('watchdog: WhatsApp down for 3 min — reconnecting'); lastOpen = Date.now(); drop(); later(1000); } }, 30000);
  connect().catch(e => log.error('whatsapp start failed', e));
  return { qr: () => st.qr, stop: async () => { stopped = true; await app.db.run("DELETE FROM bot_config WHERE key IN ('wa_lease_id','wa_lease_at') AND EXISTS (SELECT 1 FROM bot_config WHERE key='wa_lease_id' AND value=?)", [me]).catch(() => {}); clearInterval(tick); clearInterval(lease); clearInterval(watchdog); st.sock?.end?.(undefined); } };
}

/** Split at blank lines (category boundaries) so each piece is <= max chars. */
export function splitText(t: string, max: number): string[] { const out: string[] = []; let cur = ''; for (const blk of t.split('\n\n')) { if (cur && (cur + '\n\n' + blk).length > max) { out.push(cur); cur = blk; } else cur = cur ? cur + '\n\n' + blk : blk; } if (cur) out.push(cur); return out.flatMap(x => { const r: string[] = []; for (let i = 0; i < x.length; i += 4000) r.push(x.slice(i, i + 4000)); return r; }); }

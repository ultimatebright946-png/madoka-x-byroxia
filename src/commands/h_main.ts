import { def, box, me, T, target, fail, restFrom, type Command, type Ctx } from './kit.ts';
import { createAccount, GENDERS, getProfile, displayRank } from '../engine/players.ts';
import { cfgGet, cfgSet, audit } from '../engine/core.ts';
import { RACES, LOCATIONS, rankFor } from '../data/world.ts';
import { fmt, bar, dur, hashNum, pick, uid } from '../core/util.ts';
import { xpNeeded } from '../data/world.ts';
import { ownerNumbers, parseJid } from '../bot/identity.ts';
import { renderAlert } from './render.ts';
import { timingSafeEqual } from 'node:crypto';
import { gsGet, gsSet } from '../engine/gs.ts';
import { existsSync } from 'node:fs';
import { header, FOOT } from './kit.ts';
const C = 'main system';
const HOWTO: Record<string, string> = {
  start: '1) .register <name> <male|female|other>\n2) .daily and .work for BTG\n3) .choosepath fool (level 5) to start a pathway\n4) .fight to battle, .duel @user for PvP\n5) .menu shows everything',
  combat: '.fight starts a battle. Then use .punch .kick .slash .charge .counter .parry .dodge .block .ultimate .skill <n>. .forfeit/.retreat ends it.',
  money: '.daily .weekly .work .mine .farm .fish .hunt earn BTG. .deposit/.withdraw use the bank. .loan/.repay manage debt. .shop & .buy spend.',
  stands: '.buyserum then .drink to awaken a Stand. .mystand shows it; .mystand equip <name>; .mystand upgrade.',
  pokemon: '.buyitem pokeball, .pokemon catch, .pc to view, .pokemain <id>, .poketrain <id>, .pokebattle.',
  authority: '.awaken lists authorities. Level + BTG needed. Then .<kind>skills / .<kind>learn / cast the skills in battle.',
};
export const main: Command[] = [
  def('menu', C, 'Full command menu (generated from the live registry)', async c => {
    const sections = c.reg.sections() as { title: string; plain: string; cmds: Command[] }[];
    const q = (c.args[0] || '').toLowerCase();
    if (q === 'list') return T(box('ᴍᴇɴᴜ sᴇᴄᴛɪᴏɴs', sections.map(s => `${s.plain} (${s.cmds.length})`)));
    const pr = c.user ? await getProfile(c.env, c.user.id) : null; const cfg = c.env.cfg;
    const mode = (await cfgGet(c.env, 'mode')) || cfg.mode; const loc = pr ? LOCATIONS[pr.p.location]?.name : LOCATIONS.capital.name;
    const up = process.uptime(); const total = c.reg.all.length;
    const playerName = pr?.p.name ?? c.senderName;
    const stats = pr ? [box('ʜᴜɴᴛᴇʀ', [`🏅 Level: ${pr.p.level} · 🎖️ ${displayRank(pr)}`, `🧬 Race: ${RACES[pr.p.race]?.name} · 🩸 Class: ${pr.p.class || '—'}`, `🧠 Power: ${fmt(pr.stats.power)} · 🪙 BTG: ${fmt(pr.w.balance)}`, `🌍 Zone: ${loc} · 📚 Commands: ${total} · Mode: ${String(mode).toUpperCase()}`, `⏱️ Uptime: ${Math.floor(up / 3600)}h ${Math.floor(up % 3600 / 60)}m`]), ''] : [];
    const pick_ = q ? sections.filter(s => s.plain.includes(q) || s.cmds.some(x => x.name === q)) : sections;
    if (q && !pick_.length) fail(`No menu section matches "${q}". Try .menu list`);
    const body = pick_.map(s => box(s.title, [...new Set(s.cmds.map(x => x.name))].map(n => `${cfg.prefix}${n}`))).join('\n\n');
    const foot = ['', box('ʀᴇᴘʟʏ ᴡɪᴛʜ ᴀ ɴᴜᴍʙᴇʀ', ['1 👤 Profile', '2 ⚔️ Battle', '3 🧿 Stands', '4 🐾 Pokémon', '5 🏰 Kingdoms', '6 💰 Money']), '', FOOT];
    if (c.user) await c.env.q.run('INSERT INTO game_states(user_id,game,state,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,game) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at', [c.user.id, 'menunav', '{}', c.env.now]);
    return { text: (q ? '' : header(playerName, cfg.prefix) + '\n\n' + stats.join('\n') + '\n') + body + (q ? '' : '\n' + foot.join('\n')), image: existsSync('assets/menu.jpg') ? { file: 'assets/menu.jpg' } : undefined };
  }, { perm: 'public', aliases: [], usage: '.menu [section|list]' }),
  def('help', C, 'Help for one command or a short intro', async c => {
    const n = (c.args[0] || '').replace(/^\./, '').toLowerCase();
    if (!n) return T(box('ʜᴇʟᴘ', ['Use .menu for every command', 'Use .help <command> for details', 'Use .howto <start|combat|money|stands|pokemon|authority>', `Website: ${c.env.cfg.publicUrl || '(not configured)'}`]));
    const x = c.reg.get(n); if (!x) fail(`Unknown command "${n}".`);
    return T(box(x.name.toUpperCase(), [x.desc, `Usage: ${x.usage}`, `Permission: ${x.perm}`, x.cd ? `Cooldown: ${x.cd}s` : false, x.aliases?.length ? `Aliases: ${x.aliases.join(', ')}` : false]));
  }, { perm: 'public' }),
  def('ping', C, 'Bot and database latency', async c => { const t = Date.now(); await c.env.q.get('SELECT 1 AS x'); return T(`🏓 Pong! DB ${Date.now() - t}ms`); }, { perm: 'public' }),
  def('alive', C, 'Bot status', async c => T(box('ᴀʟɪᴠᴇ', [`${c.env.cfg.botName} v${c.env.cfg.version}`, `⏱️ Uptime: ${dur(process.uptime() * 1000)}`, `📚 Commands: ${c.reg.all.length}`, 'Status: Online 🟢'])), { perm: 'public' }),
  def('uptime', C, 'How long the bot has been running', async () => T(`⏱️ Uptime: ${dur(process.uptime() * 1000)}`), { perm: 'public' }),
  def('version', C, 'Bot version', async c => T(`📦 ${c.env.cfg.botName} v${c.env.cfg.version} — Madoka — The Monarch System`), { perm: 'public' }),
  def('owner', C, 'Show the owner(s)', async c => { const o = [...await ownerNumbers(c.env)]; return T(box('ᴏᴡɴᴇʀ', o.length ? o.map(n => `👑 wa.me/${n}`) : ['No owner configured (set OWNER_NUMBER).'])); }, { perm: 'public' }),
  def('website', C, 'Website link', async c => T(`🌐 ${c.env.cfg.publicUrl || 'Website URL not configured (set PUBLIC_URL).'}`), { perm: 'public' }),
  def('community', C, 'Official groups / community link', async c => T(`👥 ${c.env.cfg.channelUrl || c.env.cfg.supportUrl || 'Community link not configured yet (Owner: set CHANNEL_URL).'}`), { perm: 'public' }),
  def('addbot', C, 'How to add the bot to your group', async c => T(box('ᴀᴅᴅ ʙᴏᴛ', ['Add the bot number to your group, then make it admin for admin tools.', `Owner contact: ${[...await ownerNumbers(c.env)].map(n => 'wa.me/' + n).join(', ') || 'use .owner'}`])), { perm: 'public' }),
  def('support', C, 'Support link', async c => T(`🆘 ${c.env.cfg.supportUrl || c.env.cfg.channelUrl || 'Ask the owner: .owner'}`), { perm: 'public' }),
  def('link', C, 'Link this WhatsApp number to your website account', async c => {
    const code = (c.args[0] || '').toUpperCase(); if (!code) fail('Get a code from the website (Dashboard → Link WhatsApp), then send .link CODE');
    if (c.platform !== 'whatsapp') fail('Send .link from WhatsApp.');
    if (c.user) fail('This WhatsApp number already has an account. Linking is only for new numbers: register on the website first, then .link.');
    const r = await c.env.q.get('SELECT * FROM link_codes WHERE code=? AND expires_at>?', [code, c.env.now]); if (!r) fail('Invalid or expired code.');
    const id = c.senderIdent; if (!id?.phone && !id?.lid) fail('Could not read your WhatsApp identity.');
    const n = await c.env.q.run('DELETE FROM link_codes WHERE code=?', [code]); if (!n) fail('Code already used.');
    await c.env.q.run('UPDATE users SET phone=COALESCE(?,phone), lid=COALESCE(?,lid) WHERE id=?', [id!.phone ?? null, id!.lid ?? null, r.user_id]);
    await audit(c.env, r.user_id, 'link', null, { phone: id!.phone }); return T('✅ Linked! Your WhatsApp and website now share one account.');
  }, { perm: 'public' }),
  def('myid', C, 'Your WhatsApp identifiers', async c => T(box('ʏᴏᴜʀ ɪᴅ', [`JID: ${c.senderJid || 'n/a'}`, `Phone: ${c.senderIdent?.phone || 'unknown'}`, `LID: ${c.senderIdent?.lid || 'unknown'}`, `Owner: ${c.isOwner ? 'yes' : 'no'}`])), { perm: 'public' }),
  def('gcid', C, 'This group\'s id', async c => { if (!c.isGroup) fail('Use this in a group.'); return T(`👥 ${c.groupId}`); }, { perm: 'group' }),
  def('afk', C, 'Set an AFK message', async c => { const m = me(c); await m; await c.env.q.run('UPDATE players SET afk=?, afk_since=? WHERE user_id=?', [c.text.slice(0, 80) || 'AFK', c.env.now, c.user.id]); return T(`😴 You are now AFK: ${c.text || 'AFK'}`); }),
  def('register', C, 'Create your hunter account', async c => {
    if (c.user) fail('You are already registered. Use .profile');
    const a = c.args.filter(x => !x.startsWith('@')); const g = a.pop() || ''; const name = a.join(' ');
    if (!GENDERS[g.toLowerCase()] || !name) fail('Usage: .register <name> <male|female|other>   e.g. .register Benjamin male');
    const id = await createAccount(c.env, { username: name, name, phone: c.senderIdent?.phone, lid: c.senderIdent?.lid, gender: g, referral: c.flags.ref });
    c.user = await c.env.q.get('SELECT * FROM users WHERE id=?', [id]); const pr = (await getProfile(c.env, id))!;
    return T(box('ʀᴇɢɪsᴛᴇʀᴇᴅ', [`Welcome, ${pr.p.name}!`, `Race: ${RACES[pr.p.race].name}`, 'Start: .daily · .work · .profile · .menu', 'Tip: .choosepath fool at level 5']));
  }, { perm: 'public', usage: '.register <name> <male|female|other> [ref=CODE]' }),
  def('creator', C, 'About the creator', async () => T(box('ᴄʀᴇᴀᴛᴏʀ', ['Benjamin is the Creator of Madoka — The Monarch System.', 'Creator-only commands appear in .menu creator commands.'])), { perm: 'public' }),
  def('claimowner', C, 'Claim Owner rights with the secret OWNER_KEY (fallback when WhatsApp hides your number)', async c => {
    await me(c); const key = c.env.cfg.ownerKey; if (!key) fail('OWNER_KEY is not set on the server.');
    const tries = (await gsGet<{ n: number }>(c.env, c.user.id, 'ownerclaim', 3600e3))?.n ?? 0; if (tries >= 5) fail('Too many attempts. Try again in an hour.');
    const a = Buffer.from(c.args[0] || ''), b = Buffer.from(key);
    if (a.length !== b.length || !timingSafeEqual(a, b)) { await gsSet(c.env, c.user.id, 'ownerclaim', { n: tries + 1 }); await audit(c.env, c.user?.id ?? null, 'owner.claim.fail', null); return T('❌ Wrong key.'); }
    await c.env.q.run("UPDATE users SET role='owner' WHERE id=?", [c.user.id]); await audit(c.env, c.user?.id ?? null, 'owner.claim', null); return T('👑 You are now recognised as the Creator (Owner). Delete the message that contained the key.');
  }, { hidden: true }),
  def('architect', C, 'About Madoka and its Creator', async c => T(box('ʙʏʀᴏxɪᴀ', ['One game engine. One database. WhatsApp + Website.', `Bot: ${c.env.cfg.botName} v${c.env.cfg.version}`, 'Levels, pathways, stands, cards, kingdoms and authorities.'])), { perm: 'public' }),
  def('whoami', C, 'Who the bot thinks you are', async c => {
    if (!c.user) return T(box('ᴡʜᴏᴀᴍɪ', [`Name: ${c.senderName}`, 'Not registered. Use .register', `Owner: ${c.isOwner}`]));
    return T(box('ᴡʜᴏᴀᴍɪ', [`Username: ${c.user.username}`, `Role: ${c.isOwner ? 'owner' : c.user.role}`, `Account: ${c.user.id.slice(0, 8)}…`, `WhatsApp linked: ${c.user.phone || c.user.lid ? 'yes' : 'no'}`]));
  }, { perm: 'public' }),
  def('guide', C, 'Beginner guide', async () => T(box('ɢᴜɪᴅᴇ', HOWTO.start.split('\n'))), { perm: 'public' }),
  def('howto', C, 'How-to topics', async c => { const t = (c.args[0] || '').toLowerCase(); if (!HOWTO[t]) return T(box('ʜᴏᴡᴛᴏ', ['Topics: ' + Object.keys(HOWTO).join(', '), 'Usage: .howto <topic>'])); return T(box('ʜᴏᴡᴛᴏ: ' + t.toUpperCase(), HOWTO[t].split('\n'))); }, { perm: 'public' }),
  def('rps', C, 'Rock paper scissors vs the bot', async c => {
    const m: Record<string, string> = { r: 'rock', p: 'paper', s: 'scissors', rock: 'rock', paper: 'paper', scissors: 'scissors' }; const u = m[(c.args[0] || '').toLowerCase()]; if (!u) fail('Usage: .rps <rock|paper|scissors>');
    const b = pick(c.env.rng, ['rock', 'paper', 'scissors']); const win = (u === 'rock' && b === 'scissors') || (u === 'paper' && b === 'rock') || (u === 'scissors' && b === 'paper');
    return T(`✊✋✌️ You: ${u} · Bot: ${b}\n${u === b ? '🤝 Draw!' : win ? '🏆 You win!' : '💀 You lose!'}`);
  }, { perm: 'public' }),
  def('rate', C, 'Rate anything out of 10 (fun)', async c => { const t = c.text || c.senderName; const n = hashNum(t.toLowerCase() + new Date(c.env.now).toISOString().slice(0, 10)) % 11; return T(`⭐ I rate *${t}* ${n}/10`); }, { perm: 'public' }),
];

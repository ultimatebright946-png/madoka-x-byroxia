import { jidOf, def, box, me, T, fail, target, type Command, type Ctx } from './kit.ts';
import { TEXT, ACTIONS, METERS, VERDICTS } from '../data/content.ts';
import { pick, rint, bar, fmt, hashNum } from '../core/util.ts';
const F = 'fun & utility';
const warn = (c: Ctx) => { if (!c.cmd) return; };
const nm = async (c: Ctx) => (await target(c))?.name ?? c.senderName;
/** Safe arithmetic: digits, + - * / % ^ ( ) . and spaces only; recursive-descent, no eval. */
export function calc(src: string): number {
  const s = src.replace(/\s+/g, '').replace(/x/gi, '*').replace(/×/g, '*').replace(/÷/g, '/'); if (!s || s.length > 100 || !/^[0-9+\-*/%^().]+$/.test(s)) throw new Error('bad'); let i = 0;
  const num = (): number => { if (s[i] === '(') { i++; const v = expr(); if (s[i++] !== ')') throw new Error('bad'); return v; } const m = /^\d*\.?\d+/.exec(s.slice(i)); if (!m) throw new Error('bad'); i += m[0].length; return Number(m[0]); };
  const un = (): number => { if (s[i] === '-') { i++; return -un(); } if (s[i] === '+') { i++; return un(); } return pow(); };
  const pow = (): number => { const b = num(); if (s[i] === '^') { i++; const e = un(); return Math.pow(b, e); } return b; };
  const term = (): number => { let v = un(); while ('*/%'.includes(s[i]) && i < s.length) { const o = s[i++], r = un(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; };
  const expr = (): number => { let v = term(); while ((s[i] === '+' || s[i] === '-') && i < s.length) { const o = s[i++], r = term(); v = o === '+' ? v + r : v - r; } return v; };
  const v = expr(); if (i !== s.length || !Number.isFinite(v)) throw new Error('bad'); return v;
}
export const meter = (name: string) => def(name, 'meters', `${METERS[name][1]} (fictional, for fun)`, async c => {
  const t = await target(c); const who = t?.name ?? c.senderName; const val = rint(c.env.rng, 0, 100); const [emo, title] = METERS[name];
  const verdict = VERDICTS[Math.min(VERDICTS.length - 1, Math.floor(val / 12.6))];
  const lines = [`${emo} ${who}`, `${bar(val, 12)} ${val}%`, `Verdict: ${verdict}`];
  if (['gay', 'les', 'trans', 'straight'].includes(name)) lines.push('ℹ️ Fictional random score — says nothing about anyone’s real identity.');
  return { text: box(title, lines), image: { jid: await jidOf(c, t), asset: 'default-avatar' }, mentions: t?.jid ? [t.jid] : [] };
}, { perm: 'public' });
const ai = async (c: Ctx) => { const q = c.args.join(' ').trim() || c.replied?.name; if (!q) fail('Usage: .ai <question>'); if (!c.app.ai) return T('🤖 AI is not configured on this server. The Owner must add an API key (see README).'); await needCd2(c); const a = await c.app.ai.ask(q, { user: c.user?.id ?? c.senderJid }); return T(`🤖 ${a}`); };
const needCd2 = async (c: Ctx) => { if (c.user) { const { needCd } = await import('../engine/core.ts'); await needCd(c.env, c.user.id, 'ai', 5000, 'AI'); } };
export const fun: Command[] = [
  def('ai', F, 'Ask the AI', ai, { perm: 'public' }), def('ask', F, 'Ask the AI', ai, { perm: 'public' }),
  def('calc', F, 'Calculator: .calc 2*(3+4)', async c => { const e = c.args.join(' '); try { return T(`🧮 ${e} = ${Math.round(calc(e) * 1e9) / 1e9}`); } catch { fail('Invalid expression. Use numbers and + - * / % ^ ( ).'); } }, { perm: 'public' }),
  def('roll', F, 'Roll dice: .roll [NdM]', async c => { const m = /^(\d{1,2})d(\d{1,4})$/i.exec(c.args[0] || '1d6'); if (!m) fail('Usage: .roll 2d6'); const n = Number(m[1]), s = Number(m[2]); if (!n || s < 2) fail('Bad dice.'); const r = Array.from({ length: n }, () => rint(c.env.rng, 1, s)); return T(`🎲 ${r.join(' + ')} = ${r.reduce((a, b) => a + b, 0)}`); }, { perm: 'public' }),
  def('dice', F, 'Roll a die', async c => T(`🎲 You rolled a ${rint(c.env.rng, 1, 6)}`), { perm: 'public' }),
  def('flip', F, 'Flip a coin', async c => T(`🪙 ${c.env.rng() < 0.5 ? 'Heads' : 'Tails'}`), { perm: 'public' }),
  def('8ball', F, 'Magic 8-ball', async c => { if (!c.args.length) fail('Ask a question: .8ball will I win?'); return T(`🎱 ${pick(c.env.rng, TEXT.eightball)}`); }, { perm: 'public' }),
  def('pick', F, 'Pick one: .pick a | b | c', async c => { const o = c.args.join(' ').split(/[|,]/).map(x => x.trim()).filter(Boolean); if (o.length < 2) fail('Usage: .pick a | b | c'); return T(`🎯 ${pick(c.env.rng, o)}`); }, { perm: 'public' }),
  def('choose', F, 'Alias of .pick', async c => c.reg.get('pick').run(c), { perm: 'public' }),
  def('joke', F, 'A joke', async c => T('😂 ' + pick(c.env.rng, TEXT.jokes)), { perm: 'public' }), def('fact', F, 'A fact', async c => T('📚 ' + pick(c.env.rng, TEXT.facts)), { perm: 'public' }),
  def('quote', F, 'A quote', async c => T('💬 ' + pick(c.env.rng, TEXT.quotes)), { perm: 'public' }), def('motivate', F, 'Motivation', async c => T('🔥 ' + pick(c.env.rng, TEXT.quotes)), { perm: 'public' }),
  def('lore', F, 'World lore', async c => T('📜 ' + pick(c.env.rng, TEXT.lore)), { perm: 'public' }),
  def('truth', F, 'Truth question', async c => T('🫣 ' + pick(c.env.rng, TEXT.truths)), { perm: 'public' }), def('dare', F, 'A dare', async c => T('😈 ' + pick(c.env.rng, TEXT.dares)), { perm: 'public' }),
  def('compliment', F, 'Compliment someone', async c => T(`💖 ${await nm(c)}: ${pick(c.env.rng, TEXT.compliments)}`), { perm: 'public' }),
  def('wouldyourather', F, 'Would you rather', async c => T('🤔 ' + pick(c.env.rng, TEXT.wyr)), { perm: 'public' }),
  def('ship', F, 'Ship two people: .ship @a @b', async c => { const names = c.mentions.length >= 2 ? c.mentions.slice(0, 2).map(m => m.name) : c.args.join(' ').split(/\s*[&+x,]\s*|\s+and\s+/i).map(x => x.replace(/^@/, '').trim()).filter(Boolean).slice(0, 2); if (names.length < 2) names.unshift(c.senderName); if (names.length < 2) fail('Usage: .ship @a @b'); const p = hashNum(names.map(x => x.toLowerCase()).sort().join('|')) % 101; return { text: box('sʜɪᴘ', [`💘 ${names[0]} × ${names[1]}`, `${bar(p, 12)} ${p}%`, p > 79 ? 'Soulmates!' : p > 50 ? 'Promising' : p > 25 ? 'Friends maybe' : 'Not this time'].concat(['(for fun)'])), mentions: c.mentions.map(m => m.jid!).filter(Boolean) }; }, { perm: 'public' }),
  def('reverse', F, 'Reverse text', async c => T([...c.args.join(' ')].reverse().join('') || fail('Usage: .reverse <text>')), { perm: 'public' }),
  def('mock', F, 'mOcK tExT', async c => { const t = c.args.join(' '); if (!t) fail('Usage: .mock <text>'); return T([...t].map((ch, i) => i % 2 ? ch.toUpperCase() : ch.toLowerCase()).join('')); }, { perm: 'public' }),
  def('countdown', F, 'Days until a date: .countdown 2027-01-01', async c => { const d = Date.parse(c.args[0] || ''); if (isNaN(d)) fail('Usage: .countdown YYYY-MM-DD'); const left = d - c.env.now; return T(left < 0 ? '⏳ That date has passed.' : `⏳ ${Math.ceil(left / 86400e3)} day(s) left.`); }, { perm: 'public' }),
  def('time', F, 'Server time (UTC) or a timezone: .time Africa/Lagos', async c => { const tz = c.args[0] || 'UTC'; try { return T(`🕒 ${new Date(c.env.now).toLocaleString('en-GB', { timeZone: tz, dateStyle: 'full', timeStyle: 'medium' })} (${tz})`); } catch { fail('Unknown timezone, e.g. Africa/Lagos'); } }, { perm: 'public' }),
  def('weather', F, 'Weather: .weather <city>', async c => { const q = c.args.join(' '); if (!q) fail('Usage: .weather <city>'); try { const g: any = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000) })).json(); const r = g.results?.[0]; if (!r) fail('City not found.'); const w: any = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${r.latitude}&longitude=${r.longitude}&current=temperature_2m,wind_speed_10m,relative_humidity_2m`, { signal: AbortSignal.timeout(8000) })).json(); return T(box('ᴡᴇᴀᴛʜᴇʀ', [`📍 ${r.name}, ${r.country ?? ''}`, `🌡️ ${w.current.temperature_2m}°C`, `💧 ${w.current.relative_humidity_2m}% · 💨 ${w.current.wind_speed_10m} km/h`])); } catch (e: any) { if (e?.name === 'GameError') throw e; return T('🌦️ Weather service unreachable right now.'); } }, { perm: 'public' }),
  def('character', F, 'Original hunter lore card for a name', async c => { const n = c.args.join(' ') || c.senderName; const h = hashNum(n.toLowerCase()); return T(box('ᴄʜᴀʀᴀᴄᴛᴇʀ', [`🧙 ${n}`, `Class: ${['Blade Dancer', 'Mana Weaver', 'Gate Warden', 'Shadow Scout'][h % 4]}`, `Affinity: ${['Fire', 'Ice', 'Shadow', 'Light', 'Void', 'Storm'][(h >> 3) % 6]}`, `Danger: ${['E', 'D', 'C', 'B', 'A', 'S'][(h >> 6) % 6]}-rank`, '(generated for fun)'])); }, { perm: 'public' }),
  def('lgbtqinfo', F, 'LGBTQ+ info', async () => T(TEXT.lgbtq), { perm: 'public' }),
  ...Object.keys(ACTIONS).map(k => def(k, 'fun', `${ACTIONS[k][1]} someone`, async c => { const t = await target(c, { self: false }); if (!t) fail(`Mention or reply to someone: .${k} @user`); return { text: `${ACTIONS[k][0]} ${c.senderName} ${ACTIONS[k][1]} ${t.name}!`, mentions: t.jid ? [t.jid] : [] }; }, { perm: 'public' })),
  ...Object.keys(METERS).map(meter),
];
void warn;

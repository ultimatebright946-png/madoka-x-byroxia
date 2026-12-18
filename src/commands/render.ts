import type { Alert } from '../engine/core.ts';
import { RACES, xpNeeded } from '../data/world.ts';
import { box, header, FOOT } from './kit.ts';
import { fmt, bar, dateFmt } from '../core/util.ts';
import { displayRank, type Profile } from '../engine/players.ts';
export const renderAlert = (a: Alert) => a.arise
  ? `\n*⚠️ SYSTEM ALERT ⚠️*\n┣ ✦ 『 𝐀 𝐑 𝐈 𝐒 𝐄 . 』\n${a.lines.map(l => '┣ ✦ ' + l).join('\n')}\n┗━━━━━━━━━━━`
  : `\n*⚠️ SYSTEM ALERT ⚠️*\n┣ ✦ ${a.title}\n${a.lines.map(l => '┣ ✦ ' + l).join('\n')}\n┗━━━━━━━━━━━`;
/** Madoka hunter-profile design (no flower emoji). All values come from the DB. */
export interface ProfileExtra { auths: Record<string, string | null>; marshal: string | null; pathway: string | null; zone: string; border?: string | null }
const inf = (n: number, inf_: boolean) => inf_ ? '∞' : fmt(n);
export function profileCard(pr: Profile, cards: number, x: ProfileExtra) {
  const { p, w, stats } = pr, L = Number(p.level), need = xpNeeded(L), none = (v: string | null | undefined) => v || 'None';
  return [header(p.name), '',
    box('👤 ʜᴜɴᴛᴇʀ ᴘʀᴏғɪʟᴇ 👤', [`Name: ${p.name}`, `Race: ${RACES[p.race]?.name ?? p.race}`, `Rank: ${displayRank(pr)}`, `Level: ${L}`, x.border && `Border: ${x.border}`]), '',
    box('🛤️ ᴘᴏᴡᴇʀ 🛤️', [`Pathway: ${none(x.pathway)}`, `Monarch: ${none(x.auths.monarch)}`, `Ruler: ${none(x.auths.ruler)}`, `Harbinger: ${none(x.auths.harbinger)}`, `Messenger: ${none(x.auths.messenger)}`, `Honoured One: ${none(x.auths.honoured)}`, `Marshal Seat: ${none(x.marshal)}`]), '',
    box('❤️ ꜱᴛᴀᴛꜱ ❤️', [`HP: ${fmt(p.hp)} / ${fmt(stats.maxHp)}`, `MP: ${inf(p.mana, stats.infinity)} / ${inf(stats.maxMana, stats.infinity)}`, `XP: ${fmt(p.xp)} / ${fmt(need)}`, `Power: ${fmt(stats.power)}`, `BTG: ${fmt(w.balance)}`, `Coins: ${fmt(w.coins)}`, `Cards: ${fmt(cards)}`, `Zone: ${x.zone}`]), '',
    `ꕥ ${FOOT}`].join('\n');
}
export function hunterCard(pr: Profile, cards: number) {
  const { p, stats } = pr, L = Number(p.level), need = xpNeeded(L);
  return [header(p.name), '',
    box('⚔️ ʙᴀᴛᴛʟᴇ ꜱᴛᴀᴛꜱ ⚔️', [`Attack: ${fmt(stats.atk)}`, `Defense: ${fmt(stats.def)}`, `Speed: ${fmt(stats.spd)}`, `Crit: ${(stats.crit * 100).toFixed(1)}%`, `Power: ${fmt(stats.power)}`]), '',
    box('📊 ᴘʀᴏɢʀᴇꜱꜱ 📊', [`Level: ${L}`, `XP: ${fmt(p.xp)} / ${fmt(need)} ${bar(Number(p.xp) / need * 100)} ${Math.floor(Number(p.xp) / need * 100)}%`, `HP: ${fmt(p.hp)} / ${fmt(stats.maxHp)}`, `MP: ${inf(p.mana, stats.infinity)} / ${inf(stats.maxMana, stats.infinity)}`]), '',
    box('🏆 ʀᴇᴄᴏʀᴅꜱ 🏆', [`Wins: ${fmt(p.wins)}`, `Losses: ${fmt(p.losses)}`, `PvP Rating: ${fmt(p.pvp_rating)}`, `Tower Floor: ${fmt(p.tower_floor)}`, `Survival Best: ${fmt(p.survival_best)}`, `Cards: ${fmt(cards)}`, `Army: ${fmt(p.army)}`]), '',
    `ꕥ ${FOOT}`].join('\n');
}

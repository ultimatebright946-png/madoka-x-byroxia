import type { Env } from './core.ts';
export const BOARDS: Record<string, { title: string; sql: string; fmt?: string }> = {
  global: { title: 'Global (Level)', sql: 'SELECT p.name, p.level AS value, p.user_id FROM players p ORDER BY p.level DESC, p.xp DESC' },
  level: { title: 'Level', sql: 'SELECT p.name, p.level AS value, p.user_id FROM players p ORDER BY p.level DESC, p.xp DESC' },
  btg: { title: 'BTG (wallet+bank)', sql: 'SELECT p.name, (w.balance+w.bank) AS value, p.user_id FROM players p JOIN wallets w ON w.user_id=p.user_id ORDER BY (w.balance+w.bank) DESC' },
  pvp: { title: 'PvP Rating', sql: 'SELECT p.name, p.pvp_rating AS value, p.user_id FROM players p WHERE p.pvp_wins+p.pvp_losses>0 ORDER BY p.pvp_rating DESC' },
  guild: { title: 'Guilds (bank)', sql: 'SELECT g.name, g.bank AS value, g.id AS user_id FROM guilds g ORDER BY g.bank DESC, g.xp DESC' },
  kingdom: { title: 'Kingdoms (treasury)', sql: 'SELECT k.name, k.treasury AS value, k.id AS user_id FROM kingdoms k ORDER BY k.treasury DESC' },
  pathway: { title: 'Pathway Stage', sql: 'SELECT p.name, (p.pathway_stage*1000000+p.pathway_xp) AS value, p.user_id FROM players p WHERE p.pathway IS NOT NULL ORDER BY p.pathway_stage DESC, p.pathway_xp DESC' },
  cards: { title: 'Cards Owned', sql: 'SELECT p.name, COALESCE(SUM(c.qty),0) AS value, p.user_id FROM players p JOIN player_cards c ON c.user_id=p.user_id GROUP BY p.user_id, p.name ORDER BY value DESC' },
  army: { title: 'Army', sql: 'SELECT p.name, p.army AS value, p.user_id FROM players p WHERE p.army>0 ORDER BY p.army DESC' },
  minigames: { title: 'Arcade Points', sql: 'SELECT p.name, p.arcade_points AS value, p.user_id FROM players p WHERE p.arcade_points>0 ORDER BY p.arcade_points DESC' },
  tower: { title: 'Tower Floor', sql: 'SELECT p.name, p.tower_floor AS value, p.user_id FROM players p WHERE p.tower_floor>0 ORDER BY p.tower_floor DESC' },
  referrals: { title: 'Referrals', sql: 'SELECT p.name, COUNT(r.referee_id) AS value, p.user_id FROM players p JOIN referrals r ON r.referrer_id=p.user_id GROUP BY p.user_id, p.name ORDER BY value DESC' },
  chips: { title: 'Chips', sql: 'SELECT p.name, p.chips AS value, p.user_id FROM players p WHERE p.chips>0 ORDER BY p.chips DESC' },
};
export async function board(env: Env, kind: string, limit = 10) {
  const b = BOARDS[kind]; if (!b) return null; return { title: b.title, rows: await env.q.all(`${b.sql} LIMIT ?`, [limit]) };
}
export const medal = (i: number) => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;

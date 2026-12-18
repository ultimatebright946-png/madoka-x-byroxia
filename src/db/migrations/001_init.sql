-- Madoka schema. Portable across PostgreSQL (Neon) and SQLite (tests only).
-- Conventions: TEXT uuid ids, BIGINT epoch-millisecond timestamps, INTEGER 0/1 booleans, TEXT JSON.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_lc TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  phone TEXT UNIQUE,
  lid TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'player',
  banned INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE TABLE link_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL
);
CREATE TABLE players (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT 'other',
  race TEXT NOT NULL DEFAULT 'human',
  class TEXT,
  affinity TEXT,
  country TEXT,
  level BIGINT NOT NULL DEFAULT 1,
  xp BIGINT NOT NULL DEFAULT 0,
  hp BIGINT NOT NULL DEFAULT 1,
  mana BIGINT NOT NULL DEFAULT 1,
  vitals_at BIGINT NOT NULL DEFAULT 0,
  stat_points BIGINT NOT NULL DEFAULT 0,
  skill_points BIGINT NOT NULL DEFAULT 3,
  alloc_atk BIGINT NOT NULL DEFAULT 0,
  alloc_def BIGINT NOT NULL DEFAULT 0,
  alloc_spd BIGINT NOT NULL DEFAULT 0,
  alloc_hp BIGINT NOT NULL DEFAULT 0,
  alloc_mana BIGINT NOT NULL DEFAULT 0,
  bonus_power BIGINT NOT NULL DEFAULT 0,
  pathway TEXT,
  pathway_stage INTEGER NOT NULL DEFAULT 0,
  pathway_xp BIGINT NOT NULL DEFAULT 0,
  pathway_switched_at BIGINT NOT NULL DEFAULT 0,
  wins BIGINT NOT NULL DEFAULT 0,
  losses BIGINT NOT NULL DEFAULT 0,
  pvp_rating INTEGER NOT NULL DEFAULT 1000,
  pvp_wins BIGINT NOT NULL DEFAULT 0,
  pvp_losses BIGINT NOT NULL DEFAULT 0,
  army BIGINT NOT NULL DEFAULT 0,
  location TEXT NOT NULL DEFAULT 'capital',
  soulmate TEXT,
  soulmate_at BIGINT NOT NULL DEFAULT 0,
  tower_floor INTEGER NOT NULL DEFAULT 0,
  survival_best INTEGER NOT NULL DEFAULT 0,
  dungeon_clears INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  referral_code TEXT UNIQUE,
  pet TEXT,
  pet_name TEXT,
  pet_fed_at BIGINT NOT NULL DEFAULT 0,
  stand_pity INTEGER NOT NULL DEFAULT 0,
  arcade_points BIGINT NOT NULL DEFAULT 0,
  chips BIGINT NOT NULL DEFAULT 0 CHECK (chips >= 0),
  title TEXT,
  afk TEXT,
  afk_since BIGINT NOT NULL DEFAULT 0,
  godmode INTEGER NOT NULL DEFAULT 0,
  joined_at BIGINT NOT NULL
);
CREATE INDEX idx_players_level ON players(level DESC, xp DESC);
CREATE INDEX idx_players_pvp ON players(pvp_rating DESC);
CREATE INDEX idx_players_name ON players(name_lc);
CREATE TABLE wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  bank BIGINT NOT NULL DEFAULT 0 CHECK (bank >= 0),
  debt BIGINT NOT NULL DEFAULT 0 CHECK (debt >= 0)
);
CREATE INDEX idx_wallets_balance ON wallets(balance DESC);
CREATE TABLE ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account TEXT NOT NULL,
  delta BIGINT NOT NULL,
  balance_after BIGINT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT,
  meta TEXT,
  idem_key TEXT UNIQUE,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_ledger_user ON ledger(user_id, created_at DESC);
CREATE TABLE inventory (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  qty BIGINT NOT NULL DEFAULT 0 CHECK (qty >= 0),
  level INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, item_id)
);
CREATE TABLE equipment (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  item_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, slot)
);
CREATE TABLE card_defs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rarity TEXT NOT NULL,
  power BIGINT NOT NULL,
  art TEXT NOT NULL,
  series TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE TABLE player_cards (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES card_defs(id),
  qty BIGINT NOT NULL DEFAULT 1 CHECK (qty >= 0),
  level INTEGER NOT NULL DEFAULT 1,
  acquired_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, card_id)
);
CREATE TABLE stand_defs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rarity TEXT NOT NULL,
  ability_name TEXT NOT NULL,
  ability_desc TEXT NOT NULL,
  ability_kind TEXT NOT NULL,
  power INTEGER NOT NULL,
  speed INTEGER NOT NULL,
  range_ INTEGER NOT NULL,
  durability INTEGER NOT NULL,
  precision_ INTEGER NOT NULL,
  potential INTEGER NOT NULL,
  art TEXT NOT NULL
);
CREATE TABLE player_stands (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stand_id TEXT NOT NULL REFERENCES stand_defs(id),
  level INTEGER NOT NULL DEFAULT 1,
  equipped INTEGER NOT NULL DEFAULT 0,
  acquired_at BIGINT NOT NULL,
  UNIQUE (user_id, stand_id)
);
CREATE TABLE player_pokemon (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species TEXT NOT NULL,
  nickname TEXT,
  level INTEGER NOT NULL DEFAULT 5,
  xp BIGINT NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  caught_at BIGINT NOT NULL
);
CREATE INDEX idx_pokemon_user ON player_pokemon(user_id);
CREATE TABLE battles (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  state TEXT NOT NULL,
  created_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  winner TEXT,
  rewarded INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  finished_at BIGINT
);
CREATE INDEX idx_battles_status ON battles(status, updated_at);
CREATE TABLE battle_players (
  battle_id TEXT NOT NULL REFERENCES battles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  result TEXT,
  rating_delta INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (battle_id, user_id)
);
CREATE INDEX idx_battle_players_user ON battle_players(user_id);
CREATE TABLE guilds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE,
  leader_id TEXT NOT NULL REFERENCES users(id),
  bank BIGINT NOT NULL DEFAULT 0 CHECK (bank >= 0),
  xp BIGINT NOT NULL DEFAULT 0,
  open INTEGER NOT NULL DEFAULT 1,
  last_war_at BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);
CREATE TABLE guild_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  contributed BIGINT NOT NULL DEFAULT 0,
  joined_at BIGINT NOT NULL
);
CREATE INDEX idx_guild_members_guild ON guild_members(guild_id);
CREATE TABLE guild_invites (
  guild_id TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE guild_wars (
  id TEXT PRIMARY KEY,
  attacker_id TEXT NOT NULL,
  defender_id TEXT NOT NULL,
  winner_id TEXT,
  loot BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);
CREATE TABLE kingdoms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_lc TEXT NOT NULL UNIQUE,
  king_id TEXT NOT NULL REFERENCES users(id),
  treasury BIGINT NOT NULL DEFAULT 0 CHECK (treasury >= 0),
  created_at BIGINT NOT NULL
);
CREATE TABLE kingdom_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  kingdom_id TEXT NOT NULL REFERENCES kingdoms(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'citizen',
  contributed BIGINT NOT NULL DEFAULT 0,
  joined_at BIGINT NOT NULL
);
CREATE INDEX idx_kingdom_members_k ON kingdom_members(kingdom_id);
CREATE TABLE achievements (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  unlocked_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE TABLE referrals (
  referee_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  referrer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL
);
CREATE TABLE cooldowns (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  until BIGINT NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE TABLE game_states (
  user_id TEXT NOT NULL,
  game TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, game)
);
CREATE TABLE buffs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  until BIGINT NOT NULL,
  value DOUBLE PRECISION NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, key)
);
CREATE TABLE counters (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  key TEXT NOT NULL,
  value BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, period, key)
);
CREATE TABLE claims (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quest TEXT NOT NULL,
  period TEXT NOT NULL,
  claimed_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, quest, period)
);
CREATE TABLE player_authorities (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  section TEXT NOT NULL,
  evo INTEGER NOT NULL DEFAULT 1,
  uses BIGINT NOT NULL DEFAULT 0,
  awakened_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, kind)
);
CREATE TABLE learned_skills (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL,
  rank INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, skill_id)
);
CREATE TABLE hierarchy_ranks (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rank TEXT NOT NULL,
  appointed_by TEXT,
  appointed_at BIGINT NOT NULL
);
CREATE TABLE player_titles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  granted_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, title)
);
CREATE TABLE miners (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  count INTEGER NOT NULL DEFAULT 0,
  last_collect BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE world_boss (
  day TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  hp BIGINT NOT NULL,
  max_hp BIGINT NOT NULL
);
CREATE TABLE boss_damage (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  damage BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id)
);
CREATE TABLE news (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'news',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_news_created ON news(kind, created_at DESC);
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  target TEXT,
  meta TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);
CREATE TABLE bot_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE bot_auth (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE wa_identities (identifier TEXT PRIMARY KEY, phone TEXT NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE group_settings (group_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE warnings (
  group_id TEXT NOT NULL,
  member TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, member)
);
CREATE TABLE seen_messages (msg_id TEXT PRIMARY KEY, created_at BIGINT NOT NULL);

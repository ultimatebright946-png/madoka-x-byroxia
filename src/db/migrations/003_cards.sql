CREATE TABLE card_meta (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  fav_card TEXT,
  packs_opened BIGINT NOT NULL DEFAULT 0,
  last_collect BIGINT NOT NULL DEFAULT 0,
  milestones TEXT NOT NULL DEFAULT '[]',
  border TEXT
);

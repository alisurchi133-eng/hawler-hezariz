CREATE TABLE IF NOT EXISTS swiss_events (
  code TEXT PRIMARY KEY,
  phase TEXT NOT NULL CHECK (phase IN ('lobby', 'playing', 'rest', 'finished', 'cancelled')),
  round INTEGER NOT NULL DEFAULT 0,
  due_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 0,
  transition TEXT,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS swiss_games (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES swiss_events(code),
  round INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'finished')),
  deadline INTEGER,
  revision INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS swiss_events_due ON swiss_events(phase, due_at);
CREATE INDEX IF NOT EXISTS swiss_games_round ON swiss_games(code, round, status);
CREATE INDEX IF NOT EXISTS swiss_games_deadline ON swiss_games(status, deadline);

CREATE TABLE IF NOT EXISTS swiss_moves (
  game_id TEXT NOT NULL REFERENCES swiss_games(id),
  ply INTEGER NOT NULL,
  played_at INTEGER NOT NULL,
  move TEXT NOT NULL,
  PRIMARY KEY(game_id, ply)
);

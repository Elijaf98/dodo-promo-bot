-- Таблица событий / нажатий кнопок
CREATE TABLE IF NOT EXISTS dodo.dodo_events (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES dodo.dodo_users(id),
  event_type VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS dodo_idx_events_type    ON dodo.dodo_events(event_type);
CREATE INDEX IF NOT EXISTS dodo_idx_events_user    ON dodo.dodo_events(user_id);
CREATE INDEX IF NOT EXISTS dodo_idx_events_created ON dodo.dodo_events(created_at);

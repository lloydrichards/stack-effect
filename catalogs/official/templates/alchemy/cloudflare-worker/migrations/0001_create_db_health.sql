CREATE TABLE IF NOT EXISTS db_health (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  checked_at TEXT NOT NULL DEFAULT current_timestamp
);

INSERT INTO db_health (id)
VALUES (1)
ON CONFLICT(id) DO UPDATE SET checked_at = current_timestamp;

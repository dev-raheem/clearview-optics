-- Partnership enquiries submitted from the website's contact form.
CREATE TABLE IF NOT EXISTS enquiries (
  id         TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  hospital   TEXT NOT NULL,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  email      TEXT NOT NULL DEFAULT '',
  city       TEXT NOT NULL DEFAULT '',
  model      TEXT NOT NULL DEFAULT '',
  message    TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries (created_at);

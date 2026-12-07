CREATE VIRTUAL TABLE IF NOT EXISTS games_fts USING fts5(title, content='games', content_rowid='app_id', tokenize='unicode61 remove_diacritics 2');
INSERT INTO games_fts(games_fts) VALUES ('rebuild');

CREATE TRIGGER games_fts_insert AFTER INSERT ON games BEGIN
  INSERT INTO games_fts(rowid,title) VALUES (new.app_id,new.title);
END;
CREATE TRIGGER games_fts_delete AFTER DELETE ON games BEGIN
  INSERT INTO games_fts(games_fts,rowid,title) VALUES ('delete',old.app_id,old.title);
END;
CREATE TRIGGER games_fts_update AFTER UPDATE OF title ON games BEGIN
  INSERT INTO games_fts(games_fts,rowid,title) VALUES ('delete',old.app_id,old.title);
  INSERT INTO games_fts(rowid,title) VALUES (new.app_id,new.title);
END;
CREATE INDEX IF NOT EXISTS report_flags_user_time_idx ON report_flags(user_id,created_at);

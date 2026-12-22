-- Add editorial copy, holds and fact-check records to existing article versions.
USE life_story;

CREATE TABLE IF NOT EXISTS article_workspace (
  article_version_id BIGINT UNSIGNED PRIMARY KEY,
  deck VARCHAR(300) NOT NULL DEFAULT '',
  body TEXT,
  caption VARCHAR(240) NOT NULL DEFAULT '',
  hold_reason VARCHAR(300),
  checked_manifest JSON,
  checked_by VARCHAR(80),
  checked_at DATETIME(6),
  FOREIGN KEY (article_version_id) REFERENCES article_version(id) ON DELETE CASCADE
);

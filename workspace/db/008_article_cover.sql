-- Preserve the cover selected for each immutable article version.
USE life_story;

CREATE TABLE IF NOT EXISTS article_cover (
  article_version_id BIGINT UNSIGNED PRIMARY KEY,
  image JSON NOT NULL,
  FOREIGN KEY (article_version_id) REFERENCES article_version(id) ON DELETE CASCADE
);

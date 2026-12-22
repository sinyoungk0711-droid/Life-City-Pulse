-- Record the human review of the P3 video and journal for one article version.
USE life_story;

CREATE TABLE IF NOT EXISTS article_media_review (
  article_version_id BIGINT UNSIGNED PRIMARY KEY,
  bundle_sha CHAR(64) CHARACTER SET ascii NOT NULL,
  reviewer VARCHAR(80) NOT NULL,
  reviewed_at DATETIME(6) NOT NULL,
  FOREIGN KEY (article_version_id) REFERENCES article_version(id) ON DELETE CASCADE
);

CREATE OR REPLACE SQL SECURITY DEFINER VIEW public_media_review AS
SELECT m.article_version_id,m.bundle_sha
FROM article_media_review m JOIN article_version a ON a.id=m.article_version_id
WHERE a.state='published';

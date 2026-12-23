-- Local platform modules: reader accounts, work records, data runs and aggregate activity.
USE life_story;

CREATE TABLE IF NOT EXISTS reader_account (
  username VARCHAR(32) CHARACTER SET ascii PRIMARY KEY,
  display_name VARCHAR(60) NOT NULL,
  salt BINARY(16) NOT NULL,
  password_digest BINARY(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS reader_session (
  token_digest BINARY(32) PRIMARY KEY,
  username VARCHAR(32) CHARACTER SET ascii NOT NULL,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY (username) REFERENCES reader_account(username) ON DELETE CASCADE,
  KEY reader_session_expiry (expires_at)
);

CREATE TABLE IF NOT EXISTS platform_setting (
  name VARCHAR(50) CHARACTER SET ascii PRIMARY KEY,
  value VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS work_item (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('research','business') NOT NULL,
  title VARCHAR(180) NOT NULL,
  note TEXT NOT NULL,
  state ENUM('open','done') NOT NULL DEFAULT 'open',
  actor VARCHAR(80) NOT NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  KEY work_item_kind (kind,id)
);

CREATE TABLE IF NOT EXISTS platform_run (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('agent','quality') NOT NULL,
  dataset_version VARCHAR(24) CHARACTER SET ascii NOT NULL,
  state ENUM('completed','needs_review') NOT NULL,
  result JSON NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY platform_run_kind (kind,id)
);

CREATE TABLE IF NOT EXISTS platform_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor VARCHAR(80) NOT NULL,
  action VARCHAR(40) CHARACTER SET ascii NOT NULL,
  subject VARCHAR(120) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
);

-- Expose only public bylines and the original writing date for published work.
CREATE OR REPLACE SQL SECURITY DEFINER VIEW public_article_editorial AS
SELECT a.id,
       CASE WHEN a.author='reporter' THEN 'Story Lab 편집팀' END AS byline,
       (SELECT MIN(log.created_at)
          FROM article_version v
          JOIN platform_audit log ON log.subject=CAST(v.id AS CHAR)
                                AND log.action IN ('draft','revision')
         WHERE v.slug=a.slug AND v.dataset_version=a.dataset_version
           AND v.state IN ('published','superseded')) AS written_at
  FROM article_version a
 WHERE a.state='published';

CREATE TABLE IF NOT EXISTS daily_activity (
  day DATE NOT NULL,
  event VARCHAR(30) CHARACTER SET ascii NOT NULL,
  total INT UNSIGNED NOT NULL,
  PRIMARY KEY (day,event)
);

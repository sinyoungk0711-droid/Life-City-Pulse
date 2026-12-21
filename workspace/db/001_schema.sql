-- MySQL 8.0.16+. Apply to a new database as the migration owner.
CREATE DATABASE IF NOT EXISTS life_story
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE life_story;

CREATE TABLE IF NOT EXISTS dataset_version (
  version VARCHAR(24) CHARACTER SET ascii PRIMARY KEY,
  first_year SMALLINT UNSIGNED NOT NULL,
  last_year SMALLINT UNSIGNED NOT NULL,
  title VARCHAR(150) NOT NULL,
  CONSTRAINT ck_dataset_years CHECK (first_year <= last_year)
);

CREATE TABLE IF NOT EXISTS source_file (
  dataset_version VARCHAR(24) CHARACTER SET ascii NOT NULL,
  filename VARCHAR(80) CHARACTER SET ascii NOT NULL,
  publisher VARCHAR(100) NOT NULL,
  source_url VARCHAR(600) NOT NULL,
  sha256 CHAR(64) CHARACTER SET ascii NOT NULL,
  collected_at VARCHAR(32) NOT NULL,
  PRIMARY KEY (dataset_version,filename),
  FOREIGN KEY (dataset_version) REFERENCES dataset_version(version)
);

CREATE TABLE IF NOT EXISTS region (
  code CHAR(2) CHARACTER SET ascii PRIMARY KEY,
  name VARCHAR(30) NOT NULL
);

CREATE TABLE IF NOT EXISTS category (
  code CHAR(2) CHARACTER SET ascii PRIMARY KEY,
  name VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS population_observation (
  dataset_version VARCHAR(24) CHARACTER SET ascii NOT NULL,
  year SMALLINT UNSIGNED NOT NULL,
  region_code CHAR(2) CHARACTER SET ascii NOT NULL,
  population INT UNSIGNED NOT NULL,
  reference_date DATE NOT NULL,
  source_filename VARCHAR(80) CHARACTER SET ascii NOT NULL,
  source_row INT UNSIGNED NOT NULL,
  PRIMARY KEY (dataset_version,year,region_code),
  FOREIGN KEY (region_code) REFERENCES region(code),
  FOREIGN KEY (dataset_version,source_filename) REFERENCES source_file(dataset_version,filename),
  CONSTRAINT ck_population CHECK (population > 0 AND source_row > 0)
);

CREATE TABLE IF NOT EXISTS facility_count (
  dataset_version VARCHAR(24) CHARACTER SET ascii NOT NULL,
  year SMALLINT UNSIGNED NOT NULL,
  region_code CHAR(2) CHARACTER SET ascii NOT NULL,
  category_code CHAR(2) CHARACTER SET ascii NOT NULL,
  facility_count INT UNSIGNED NOT NULL,
  reference_date DATE NOT NULL,
  source_filename VARCHAR(80) CHARACTER SET ascii NOT NULL,
  source_locations JSON NOT NULL,
  PRIMARY KEY (dataset_version,year,region_code,category_code),
  FOREIGN KEY (dataset_version,year,region_code)
    REFERENCES population_observation(dataset_version,year,region_code),
  FOREIGN KEY (category_code) REFERENCES category(code),
  FOREIGN KEY (dataset_version,source_filename) REFERENCES source_file(dataset_version,filename),
  CONSTRAINT ck_source_locations CHECK (JSON_TYPE(source_locations) = 'ARRAY')
);

CREATE OR REPLACE SQL SECURITY INVOKER VIEW culture_metrics AS
SELECT f.dataset_version, f.year, f.region_code, r.name AS region,
       f.category_code,c.name AS category,f.facility_count,p.population,
       CAST(ROUND(CAST(f.facility_count AS DECIMAL(26,12))*100000/p.population,8)
            AS DECIMAL(20,8)) AS rate,
       f.reference_date AS facility_date,p.reference_date AS population_date,
       CONCAT('CUL-',f.year,'-',f.region_code,'-',f.category_code) AS evidence_id,
       f.source_filename AS facility_filename,p.source_filename AS population_filename,
       p.source_row AS population_row,f.source_locations
  FROM facility_count f
  JOIN population_observation p USING (dataset_version,year,region_code)
  JOIN region r ON r.code=f.region_code
  JOIN category c ON c.code=f.category_code;

CREATE TABLE IF NOT EXISTS article_version (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(80) CHARACTER SET ascii NOT NULL,
  dataset_version VARCHAR(24) CHARACTER SET ascii NOT NULL,
  title VARCHAR(180) NOT NULL,
  author VARCHAR(80) NOT NULL,
  blocks JSON NOT NULL,
  state ENUM('draft','approved','published','superseded') NOT NULL DEFAULT 'draft',
  reviewer VARCHAR(80),
  reviewed_at DATETIME(6),
  published_at DATETIME(6),
  current_slug VARCHAR(80) CHARACTER SET ascii GENERATED ALWAYS AS
    (CASE WHEN state='published' THEN slug ELSE NULL END) STORED,
  UNIQUE KEY one_public_version (current_slug),
  KEY article_history (slug,id),
  FOREIGN KEY (dataset_version) REFERENCES dataset_version(version),
  CONSTRAINT ck_article_blocks CHECK (JSON_TYPE(blocks)='ARRAY'),
  CONSTRAINT ck_human_approval CHECK (
     (state='draft' AND reviewer IS NULL AND reviewed_at IS NULL AND published_at IS NULL)
     OR (state='approved' AND reviewer IS NOT NULL AND reviewer<>author AND reviewed_at IS NOT NULL AND published_at IS NULL)
     OR (state IN ('published','superseded') AND reviewer IS NOT NULL AND reviewer<>author
       AND reviewed_at IS NOT NULL AND published_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS article_verification (
  article_version_id BIGINT UNSIGNED PRIMARY KEY,
  manifest JSON NOT NULL,
  FOREIGN KEY (article_version_id) REFERENCES article_version(id) ON DELETE CASCADE,
  CONSTRAINT ck_article_manifest CHECK (JSON_TYPE(manifest)='OBJECT')
);

CREATE OR REPLACE SQL SECURITY DEFINER VIEW public_article AS
SELECT a.id,a.slug,a.title,a.dataset_version,a.blocks,a.published_at,
       JSON_REMOVE(v.manifest,'$.author') AS manifest
FROM article_version a
LEFT JOIN article_verification v ON v.article_version_id=a.id
WHERE a.state='published';

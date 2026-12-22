-- Optional. Run as the migration owner once. MySQL displays generated passwords.
-- Retain each generated password in your local credential manager.
CREATE USER 'life_story_reader'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;
CREATE USER 'life_story_editor'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;

GRANT SELECT ON life_story.dataset_version TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.source_file TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.region TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.category TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.population_observation TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.facility_count TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.culture_metrics TO 'life_story_reader'@'127.0.0.1';
GRANT SELECT ON life_story.public_article TO 'life_story_reader'@'127.0.0.1';

GRANT SELECT ON life_story.region TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT ON life_story.category TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT ON life_story.population_observation TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT ON life_story.facility_count TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT ON life_story.culture_metrics TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT,INSERT,UPDATE ON life_story.article_version TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT,INSERT,UPDATE ON life_story.article_verification TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT,INSERT,UPDATE ON life_story.article_workspace TO 'life_story_editor'@'127.0.0.1';

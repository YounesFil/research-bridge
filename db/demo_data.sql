-- Some example user data so the collection / notes / activity queries in
-- queries.sql have something to show. Run AFTER the OpenAlex import:
--     mysql -u root -p research_bridge < db/demo_data.sql
-- Papers are picked by query instead of hard coded ids, so it works on
-- anybody's copy of the data. Safe to re-run (it deletes its own rows first).

SET NAMES utf8mb4;

INSERT IGNORE INTO users (username) VALUES ('demo'), ('alice'), ('bob');

SET @demo  = (SELECT user_id FROM users WHERE username = 'demo');
SET @alice = (SELECT user_id FROM users WHERE username = 'alice');
SET @bob   = (SELECT user_id FROM users WHERE username = 'bob');

DELETE FROM collections WHERE user_id IN (@alice, @bob)
    OR (user_id = @demo AND name IN ('Vision: neurons to CNNs', 'LLM reading list'));
DELETE FROM notes WHERE user_id IN (@alice, @bob)
    OR (user_id = @demo AND content LIKE 'Classic. Good background%');

-- demo: 6 classic vision papers (neuroscience + computer vision)
INSERT INTO collections (user_id, name, description)
VALUES (@demo, 'Vision: neurons to CNNs', 'From Hubel and Wiesel to convolutional networks');
SET @c1 = LAST_INSERT_ID();
INSERT INTO collection_papers (collection_id, paper_id)
SELECT @c1, p.paper_id
FROM papers p
JOIN v_paper_main_field m ON m.paper_id = p.paper_id
WHERE p.is_stub = 0 AND m.field_name = 'Neuroscience'
  AND (p.title LIKE '%receptive field%' OR p.title LIKE '%visual cortex%')
ORDER BY p.cited_by_count DESC
LIMIT 3;
INSERT INTO collection_papers (collection_id, paper_id)
SELECT @c1, p.paper_id
FROM papers p
WHERE p.is_stub = 0 AND (p.title LIKE '%convolutional%' OR p.title LIKE '%ImageNet%')
ORDER BY p.cited_by_count DESC
LIMIT 3;

-- demo: LLM papers
INSERT INTO collections (user_id, name, description)
VALUES (@demo, 'LLM reading list', 'Large language model papers to read before the exam');
SET @c2 = LAST_INSERT_ID();
INSERT INTO collection_papers (collection_id, paper_id)
SELECT @c2, paper_id
FROM papers
WHERE is_stub = 0 AND (title LIKE '%language model%' OR title LIKE 'Attention Is All You Need%')
ORDER BY cited_by_count DESC
LIMIT 8;

-- alice: reinforcement learning
INSERT INTO collections (user_id, name, description)
VALUES (@alice, 'RL basics', NULL);
SET @c3 = LAST_INSERT_ID();
INSERT INTO collection_papers (collection_id, paper_id)
SELECT @c3, paper_id
FROM papers
WHERE is_stub = 0 AND title LIKE '%reinforcement learning%'
ORDER BY cited_by_count DESC
LIMIT 6;

-- bob: robot navigation
INSERT INTO collections (user_id, name, description)
VALUES (@bob, 'Robot navigation', 'SLAM and path planning');
SET @c4 = LAST_INSERT_ID();
INSERT INTO collection_papers (collection_id, paper_id)
SELECT @c4, paper_id
FROM papers
WHERE is_stub = 0 AND (title LIKE '%SLAM%' OR title LIKE '%navigation%')
ORDER BY cited_by_count DESC
LIMIT 6;

-- a few notes (the note triggers will log these in activity_log)
INSERT INTO notes (user_id, paper_id, content)
SELECT @alice, paper_id, 'Read section 3 again, the proof of convergence is the key part.'
FROM collection_papers WHERE collection_id = @c3 LIMIT 2;

INSERT INTO notes (user_id, paper_id, content)
SELECT @bob, paper_id, 'Compare with the loop closure method from the other paper.'
FROM collection_papers WHERE collection_id = @c4 LIMIT 3;

INSERT INTO notes (user_id, paper_id, content)
SELECT @demo, paper_id, 'Classic. Good background for the CNN papers in this collection.'
FROM collection_papers WHERE collection_id = @c1 LIMIT 2;

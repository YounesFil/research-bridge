-- ResearchBridge views, functions, procedures, triggers and events
-- load as root AFTER schema.sql:
--     mysql -u root -p research_bridge < db/routines.sql
-- (functions/triggers need SUPER when binary logging is on, that's why root)

SET NAMES utf8mb4;

-- =============================================================
-- VIEWS
-- =============================================================

-- topic with its whole hierarchy flattened back out. the app reads topics
-- through this view so the base tables can stay normalized.
CREATE OR REPLACE VIEW v_topic_hierarchy AS
SELECT t.topic_id,
       t.name,
       s.subfield_id,
       s.name AS subfield_name,
       f.field_id,
       f.name AS field_name,
       d.domain_id,
       d.name AS domain_name
FROM topics t
JOIN subfields s ON s.subfield_id = t.subfield_id
JOIN fields f    ON f.field_id = s.field_id
JOIN domains d   ON d.domain_id = f.domain_id;

-- pagerank with the position computed on the fly (1 = most influential)
CREATE OR REPLACE VIEW v_paper_influence AS
SELECT pr.paper_id,
       pr.score,
       ROW_NUMBER() OVER (ORDER BY pr.score DESC, pr.paper_id) AS rank_position
FROM paper_pagerank pr
JOIN papers p ON p.paper_id = pr.paper_id
WHERE p.is_stub = 0;

-- per author totals over the papers we actually imported
CREATE OR REPLACE VIEW v_author_stats AS
SELECT a.author_id,
       a.name,
       COUNT(*)                 AS paper_count,
       SUM(p.cited_by_count)    AS total_citations,
       MIN(p.publication_year)  AS first_year,
       MAX(p.publication_year)  AS last_year
FROM authors a
JOIN paper_authors pa ON pa.author_id = a.author_id
JOIN papers p         ON p.paper_id = pa.paper_id
WHERE p.is_stub = 0
GROUP BY a.author_id, a.name;

-- the "main" field of each paper = field of its highest scoring topic
CREATE OR REPLACE VIEW v_paper_main_field AS
SELECT paper_id, topic_id, field_id, field_name, domain_name
FROM (
    SELECT pt.paper_id, th.topic_id, th.field_id, th.field_name, th.domain_name,
           ROW_NUMBER() OVER (PARTITION BY pt.paper_id ORDER BY pt.score DESC, th.topic_id) AS rn
    FROM paper_topics pt
    JOIN v_topic_hierarchy th ON th.topic_id = pt.topic_id
) ranked
WHERE rn = 1;

-- per field summary, used on the dashboard and in a few report queries
CREATE OR REPLACE VIEW v_field_stats AS
SELECT th.field_id,
       th.field_name,
       th.domain_name,
       COUNT(DISTINCT p.paper_id)                     AS paper_count,
       ROUND(AVG(p.cited_by_count), 1)                AS avg_citations,
       ROUND(100 * AVG(COALESCE(p.is_oa, 0)), 1)      AS pct_open_access
FROM v_topic_hierarchy th
JOIN paper_topics pt ON pt.topic_id = th.topic_id
JOIN papers p        ON p.paper_id = pt.paper_id
WHERE p.is_stub = 0
GROUP BY th.field_id, th.field_name, th.domain_name;


DELIMITER $$

-- =============================================================
-- FUNCTIONS
-- =============================================================

-- h-index of an author = largest h so that h of their papers have >= h citations.
-- sort papers by citations desc, number them, h is the last row where citations >= row number
DROP FUNCTION IF EXISTS fn_author_h_index $$
CREATE FUNCTION fn_author_h_index(p_author_id VARCHAR(20))
RETURNS INT
READS SQL DATA
BEGIN
    DECLARE h INT;

    SELECT COALESCE(MAX(rn), 0) INTO h
    FROM (
        SELECT p.cited_by_count,
               ROW_NUMBER() OVER (ORDER BY p.cited_by_count DESC) AS rn
        FROM paper_authors pa
        JOIN papers p ON p.paper_id = pa.paper_id
        WHERE pa.author_id = p_author_id AND p.is_stub = 0
    ) ranked
    WHERE cited_by_count >= rn;

    RETURN h;
END $$

-- bibliographic coupling = how many references two papers have in common
DROP FUNCTION IF EXISTS fn_coupling_strength $$
CREATE FUNCTION fn_coupling_strength(p_a VARCHAR(20), p_b VARCHAR(20))
RETURNS INT
READS SQL DATA
BEGIN
    DECLARE n INT;

    SELECT COUNT(*) INTO n
    FROM citations x
    JOIN citations y ON y.cited_paper_id = x.cited_paper_id
    WHERE x.citing_paper_id = p_a AND y.citing_paper_id = p_b;

    RETURN n;
END $$

-- the field of a paper's highest scoring topic (NULL if it has no topics)
DROP FUNCTION IF EXISTS fn_paper_main_field $$
CREATE FUNCTION fn_paper_main_field(p_paper_id VARCHAR(20))
RETURNS VARCHAR(200)
READS SQL DATA
BEGIN
    DECLARE f_name VARCHAR(200) DEFAULT NULL;

    SELECT th.field_name INTO f_name
    FROM paper_topics pt
    JOIN v_topic_hierarchy th ON th.topic_id = pt.topic_id
    WHERE pt.paper_id = p_paper_id
    ORDER BY pt.score DESC, th.topic_id
    LIMIT 1;

    RETURN f_name;
END $$


-- =============================================================
-- PROCEDURES
-- =============================================================

-- used by the importer: insert/refresh a topic and its whole chain
-- domain -> field -> subfield -> topic in one call
DROP PROCEDURE IF EXISTS sp_upsert_topic $$
CREATE PROCEDURE sp_upsert_topic(
    IN p_topic_id    VARCHAR(20),  IN p_topic_name    VARCHAR(300),
    IN p_subfield_id SMALLINT,     IN p_subfield_name VARCHAR(200),
    IN p_field_id    SMALLINT,     IN p_field_name    VARCHAR(200),
    IN p_domain_id   SMALLINT,     IN p_domain_name   VARCHAR(200))
BEGIN
    INSERT INTO domains (domain_id, name) VALUES (p_domain_id, p_domain_name)
        ON DUPLICATE KEY UPDATE name = p_domain_name;

    INSERT INTO fields (field_id, name, domain_id) VALUES (p_field_id, p_field_name, p_domain_id)
        ON DUPLICATE KEY UPDATE name = p_field_name, domain_id = p_domain_id;

    INSERT INTO subfields (subfield_id, name, field_id) VALUES (p_subfield_id, p_subfield_name, p_field_id)
        ON DUPLICATE KEY UPDATE name = p_subfield_name, field_id = p_field_id;

    INSERT INTO topics (topic_id, name, subfield_id) VALUES (p_topic_id, p_topic_name, p_subfield_id)
        ON DUPLICATE KEY UPDATE name = p_topic_name, subfield_id = p_subfield_id;
END $$


-- Bridge Finder: shortest citation path between two papers.
-- Breadth first search over citations, ignoring direction (A cites B or B cites A
-- both count as a link). bfs_seen keeps every paper we reached, who we reached it
-- from, and at which depth. Since the PK is paper_id, INSERT IGNORE keeps only the
-- first (= shortest) way we got to each paper.
-- After the search, a recursive CTE follows parent_id back from the target to
-- the source to rebuild the path.
-- Result: one row per paper on the path, step 0 = source. parent_cites_child
-- tells the direction of the edge between that paper and the one before it.
-- Empty result if there is no path within p_max_hops.
DROP PROCEDURE IF EXISTS sp_shortest_citation_path $$
CREATE PROCEDURE sp_shortest_citation_path(
    IN p_source   VARCHAR(20),
    IN p_target   VARCHAR(20),
    IN p_max_hops INT)
BEGIN
    DECLARE d INT DEFAULT 0;
    DECLARE added INT DEFAULT 1;
    DECLARE found_it INT DEFAULT 0;
    DECLARE t_parent VARCHAR(20);
    DECLARE t_dir TINYINT;
    DECLARE t_depth INT;

    DROP TEMPORARY TABLE IF EXISTS bfs_seen;
    DROP TEMPORARY TABLE IF EXISTS bfs_frontier;
    CREATE TEMPORARY TABLE bfs_seen (
        paper_id           VARCHAR(20) PRIMARY KEY,
        parent_id          VARCHAR(20),
        parent_cites_child TINYINT,
        depth              INT
    );
    CREATE TEMPORARY TABLE bfs_frontier (paper_id VARCHAR(20) PRIMARY KEY);

    INSERT INTO bfs_seen VALUES (p_source, NULL, NULL, 0);
    INSERT INTO bfs_frontier VALUES (p_source);
    IF p_source = p_target THEN
        SET found_it = 1;
    END IF;

    WHILE found_it = 0 AND added > 0 AND d < p_max_hops DO
        -- papers the frontier cites
        INSERT IGNORE INTO bfs_seen (paper_id, parent_id, parent_cites_child, depth)
        SELECT c.cited_paper_id, c.citing_paper_id, 1, d + 1
        FROM bfs_frontier f
        JOIN citations c ON c.citing_paper_id = f.paper_id;
        SET added = ROW_COUNT();

        -- papers that cite the frontier
        INSERT IGNORE INTO bfs_seen (paper_id, parent_id, parent_cites_child, depth)
        SELECT c.citing_paper_id, c.cited_paper_id, 0, d + 1
        FROM bfs_frontier f
        JOIN citations c ON c.cited_paper_id = f.paper_id;
        SET added = added + ROW_COUNT();

        SET d = d + 1;
        DELETE FROM bfs_frontier;
        INSERT INTO bfs_frontier SELECT paper_id FROM bfs_seen WHERE depth = d;

        SELECT COUNT(*) INTO found_it FROM bfs_seen WHERE paper_id = p_target;
    END WHILE;

    IF found_it = 0 THEN
        -- same columns, zero rows
        SELECT 0 AS step, p_source AS paper_id, p_source AS parent_id, 0 AS parent_cites_child,
               '' AS title, 0 AS publication_year
        FROM DUAL WHERE FALSE;
    ELSE
        -- the anchor row comes from variables because MySQL won't let one
        -- query open the same temporary table twice
        SELECT parent_id, parent_cites_child, depth INTO t_parent, t_dir, t_depth
        FROM bfs_seen WHERE paper_id = p_target;

        WITH RECURSIVE walk (back_step, paper_id, parent_id, parent_cites_child) AS (
            SELECT 0, p_target, t_parent, t_dir
            UNION ALL
            SELECT w.back_step + 1, s.paper_id, s.parent_id, s.parent_cites_child
            FROM walk w
            JOIN bfs_seen s ON s.paper_id = w.parent_id
        )
        SELECT t_depth - w.back_step AS step, w.paper_id, w.parent_id, w.parent_cites_child,
               p.title, p.publication_year
        FROM walk w
        JOIN papers p ON p.paper_id = w.paper_id
        ORDER BY step;
    END IF;

    DROP TEMPORARY TABLE IF EXISTS bfs_seen;
    DROP TEMPORARY TABLE IF EXISTS bfs_frontier;
END $$


-- Reading path: what to read before a paper, in order.
--  1. ancestors = what the paper cites, and what those cite (2 levels, recursive CTE)
--  2. keep the p_max_papers - 1 ancestors that are cited most inside that pool,
--     plus the target itself
--  3. layer = longest chain of "B cites A" leading to the paper inside the
--     chosen set (recursive CTE again). layer 0 = cites nothing else in the set,
--     so it's foundational and should be read first
--  4. order by layer, then year, then citations. target always goes last
-- prereq_count / later_count are how many chosen papers it cites / is cited by.
DROP PROCEDURE IF EXISTS sp_reading_path $$
CREATE PROCEDURE sp_reading_path(IN p_paper_id VARCHAR(20), IN p_max_papers INT)
BEGIN
    DECLARE n_others INT DEFAULT GREATEST(p_max_papers - 1, 0);

    WITH RECURSIVE
    ancestors (paper_id, lvl) AS (
        SELECT p_paper_id, 0
        UNION DISTINCT
        SELECT c.cited_paper_id, a.lvl + 1
        FROM ancestors a
        JOIN citations c ON c.citing_paper_id = a.paper_id
        WHERE a.lvl < 2
    ),
    pool AS (
        SELECT DISTINCT a.paper_id
        FROM ancestors a
        JOIN papers p ON p.paper_id = a.paper_id
        WHERE p.is_stub = 0
    ),
    -- importance = how many papers in the pool cite it.
    -- STRAIGHT_JOIN because the optimizer thinks pool has ~6 rows and cross joins
    -- pool x pool first (3 sec on a survey paper with 800 refs, 30 ms like this)
    importance AS (
        SELECT c.cited_paper_id AS paper_id, COUNT(*) AS n
        FROM pool a
        STRAIGHT_JOIN citations c ON c.cited_paper_id = a.paper_id
        STRAIGHT_JOIN pool b ON b.paper_id = c.citing_paper_id
        GROUP BY c.cited_paper_id
    ),
    ranked AS (
        SELECT pool.paper_id,
               ROW_NUMBER() OVER (ORDER BY COALESCE(i.n, 0) DESC, p.cited_by_count DESC,
                                           pool.paper_id) AS rn
        FROM pool
        JOIN papers p ON p.paper_id = pool.paper_id
        LEFT JOIN importance i ON i.paper_id = pool.paper_id
        WHERE pool.paper_id <> p_paper_id
    ),
    chosen AS (
        SELECT paper_id FROM ranked WHERE rn <= n_others
        UNION ALL
        SELECT p_paper_id
    ),
    edges AS (
        SELECT c.citing_paper_id, c.cited_paper_id
        FROM citations c
        JOIN chosen a ON a.paper_id = c.citing_paper_id
        JOIN chosen b ON b.paper_id = c.cited_paper_id
    ),
    layers (paper_id, layer) AS (
        SELECT ch.paper_id, 0
        FROM chosen ch
        WHERE NOT EXISTS (SELECT 1 FROM edges e WHERE e.citing_paper_id = ch.paper_id)
        UNION DISTINCT
        SELECT e.citing_paper_id, l.layer + 1
        FROM layers l
        JOIN edges e ON e.cited_paper_id = l.paper_id
        WHERE l.layer < p_max_papers   -- stops a citation cycle from looping forever
    )
    SELECT ROW_NUMBER() OVER (
               ORDER BY (ch.paper_id = p_paper_id),
                        COALESCE(MAX(l.layer), 999),
                        COALESCE(p.publication_year, 9999),
                        p.cited_by_count DESC,
                        ch.paper_id) AS step,
           ch.paper_id,
           p.title,
           p.publication_year,
           MAX(l.layer) AS layer,
           (SELECT COUNT(*) FROM edges e WHERE e.citing_paper_id = ch.paper_id) AS prereq_count,
           (SELECT COUNT(*) FROM edges e WHERE e.cited_paper_id = ch.paper_id)  AS later_count
    FROM chosen ch
    JOIN papers p ON p.paper_id = ch.paper_id
    LEFT JOIN layers l ON l.paper_id = ch.paper_id
    GROUP BY ch.paper_id, p.title, p.publication_year, p.cited_by_count
    ORDER BY step;
END $$


-- PageRank over the citation graph (edge = citing -> cited), power iteration.
--   new(v) = (1-a)/N + a * ( sum over u citing v of old(u)/outdeg(u)  +  dangling/N )
-- a = 0.85 (damping). dangling = total score of papers that cite nothing (mostly stubs),
-- it gets spread evenly over every paper, same as networkx does.
-- Every paper that appears in citations is in the graph, but only non-stub
-- papers are saved into paper_pagerank.
-- (each temp table is only used once per statement, MySQL limitation again)
DROP PROCEDURE IF EXISTS sp_compute_pagerank $$
CREATE PROCEDURE sp_compute_pagerank(IN p_iterations INT)
BEGIN
    DECLARE i INT DEFAULT 0;
    DECLARE n INT;
    DECLARE dangling DOUBLE;
    DECLARE a DOUBLE DEFAULT 0.85;   -- damping factor (DOUBLE on purpose, decimal division rounds)
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    DROP TEMPORARY TABLE IF EXISTS pr_cur;
    DROP TEMPORARY TABLE IF EXISTS pr_inflow;
    CREATE TEMPORARY TABLE pr_cur (
        paper_id VARCHAR(20) PRIMARY KEY,
        outdeg   INT NOT NULL,
        score    DOUBLE NOT NULL
    );
    CREATE TEMPORARY TABLE pr_inflow (
        paper_id VARCHAR(20) PRIMARY KEY,
        inflow   DOUBLE NOT NULL
    );

    INSERT INTO pr_cur (paper_id, outdeg, score)
    SELECT paper_id, SUM(is_out), 0
    FROM (SELECT citing_paper_id AS paper_id, 1 AS is_out FROM citations
          UNION ALL
          SELECT cited_paper_id, 0 FROM citations) x
    GROUP BY paper_id;

    SELECT COUNT(*) INTO n FROM pr_cur;
    UPDATE pr_cur SET score = 1e0 / n;

    WHILE i < p_iterations AND n > 0 DO
        SELECT COALESCE(SUM(score), 0) INTO dangling FROM pr_cur WHERE outdeg = 0;

        DELETE FROM pr_inflow;
        INSERT INTO pr_inflow (paper_id, inflow)
        SELECT c.cited_paper_id, SUM(cur.score / cur.outdeg)
        FROM citations c
        JOIN pr_cur cur ON cur.paper_id = c.citing_paper_id
        GROUP BY c.cited_paper_id;

        UPDATE pr_cur
        LEFT JOIN pr_inflow f ON f.paper_id = pr_cur.paper_id
        SET pr_cur.score = (1 - a) / n + a * (COALESCE(f.inflow, 0) + dangling / n);

        SET i = i + 1;
    END WHILE;

    -- swap in the new scores all at once
    START TRANSACTION;
    DELETE FROM paper_pagerank;
    INSERT INTO paper_pagerank (paper_id, score)
    SELECT cur.paper_id, cur.score
    FROM pr_cur cur
    JOIN papers p ON p.paper_id = cur.paper_id
    WHERE p.is_stub = 0;
    COMMIT;

    DROP TEMPORARY TABLE IF EXISTS pr_cur;
    DROP TEMPORARY TABLE IF EXISTS pr_inflow;
END $$


-- copy a collection (and all its papers) under a new name, as one transaction.
-- if anything fails (bad id, duplicate name...) nothing is kept.
DROP PROCEDURE IF EXISTS sp_copy_collection $$
CREATE PROCEDURE sp_copy_collection(
    IN  p_user_id       INT,
    IN  p_collection_id INT,
    IN  p_new_name      VARCHAR(200),
    OUT p_new_id        INT)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    IF NOT EXISTS (SELECT 1 FROM collections
                   WHERE collection_id = p_collection_id AND user_id = p_user_id) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Collection not found';
    END IF;

    INSERT INTO collections (user_id, name, description)
    SELECT user_id, p_new_name, description
    FROM collections
    WHERE collection_id = p_collection_id;

    SET p_new_id = LAST_INSERT_ID();

    INSERT INTO collection_papers (collection_id, paper_id)
    SELECT p_new_id, paper_id
    FROM collection_papers
    WHERE collection_id = p_collection_id;

    COMMIT;
END $$


-- =============================================================
-- TRIGGERS
-- =============================================================

-- clean up collection names before the CHECK constraint looks at them
DROP TRIGGER IF EXISTS trg_collections_bi $$
CREATE TRIGGER trg_collections_bi BEFORE INSERT ON collections
FOR EACH ROW
BEGIN
    SET NEW.name = TRIM(NEW.name);
END $$

DROP TRIGGER IF EXISTS trg_collections_bu $$
CREATE TRIGGER trg_collections_bu BEFORE UPDATE ON collections
FOR EACH ROW
BEGIN
    SET NEW.name = TRIM(NEW.name);
END $$

-- activity log: every time a paper goes in/out of a collection or a note changes
DROP TRIGGER IF EXISTS trg_cp_ai $$
CREATE TRIGGER trg_cp_ai AFTER INSERT ON collection_papers
FOR EACH ROW
BEGIN
    INSERT INTO activity_log (user_id, action, paper_id, collection_id)
    SELECT c.user_id, 'add_to_collection', NEW.paper_id, NEW.collection_id
    FROM collections c
    WHERE c.collection_id = NEW.collection_id;
END $$

DROP TRIGGER IF EXISTS trg_cp_ad $$
CREATE TRIGGER trg_cp_ad AFTER DELETE ON collection_papers
FOR EACH ROW
BEGIN
    INSERT INTO activity_log (user_id, action, paper_id, collection_id)
    SELECT c.user_id, 'remove_from_collection', OLD.paper_id, OLD.collection_id
    FROM collections c
    WHERE c.collection_id = OLD.collection_id;
END $$

DROP TRIGGER IF EXISTS trg_notes_ai $$
CREATE TRIGGER trg_notes_ai AFTER INSERT ON notes
FOR EACH ROW
BEGIN
    INSERT INTO activity_log (user_id, action, paper_id)
    VALUES (NEW.user_id, 'note_created', NEW.paper_id);
END $$

DROP TRIGGER IF EXISTS trg_notes_au $$
CREATE TRIGGER trg_notes_au AFTER UPDATE ON notes
FOR EACH ROW
BEGIN
    IF NEW.content <> OLD.content THEN
        INSERT INTO activity_log (user_id, action, paper_id)
        VALUES (NEW.user_id, 'note_edited', NEW.paper_id);
    END IF;
END $$

DROP TRIGGER IF EXISTS trg_notes_ad $$
CREATE TRIGGER trg_notes_ad AFTER DELETE ON notes
FOR EACH ROW
BEGIN
    INSERT INTO activity_log (user_id, action, paper_id)
    VALUES (OLD.user_id, 'note_deleted', OLD.paper_id);
END $$


-- =============================================================
-- EVENTS  (need event_scheduler=ON, it is on by default in MySQL 8)
-- =============================================================

-- keep the activity log from growing forever, only the last 90 days matter
DROP EVENT IF EXISTS ev_trim_activity_log $$
CREATE EVENT ev_trim_activity_log
ON SCHEDULE EVERY 1 DAY
STARTS CURRENT_TIMESTAMP + INTERVAL 1 HOUR
DO
    DELETE FROM activity_log WHERE created_at < NOW() - INTERVAL 90 DAY $$

-- citations change whenever someone re-imports, so recompute PageRank weekly
-- (it can also be run by hand: CALL sp_compute_pagerank(50);)
DROP EVENT IF EXISTS ev_refresh_pagerank $$
CREATE EVENT ev_refresh_pagerank
ON SCHEDULE EVERY 1 WEEK
STARTS CURRENT_TIMESTAMP + INTERVAL 1 DAY
DO
    CALL sp_compute_pagerank(50) $$

DELIMITER ;

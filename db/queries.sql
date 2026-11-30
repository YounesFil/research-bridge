-- ResearchBridge: use case queries for the report
-- run after schema.sql, routines.sql, the import, and demo_data.sql:
--     mysql -u root -p research_bridge --table < db/queries.sql
--
-- Example papers are looked up by title, not hard coded ids, so the file
-- works on every team member's copy of the data.

SET @hubel = (SELECT paper_id FROM papers
              WHERE title LIKE 'Receptive fields, binocular interaction%' LIMIT 1);
SET @gpt3  = (SELECT paper_id FROM papers
              WHERE title = 'Language Models are Few-Shot Learners' LIMIT 1);
SET @resnet = (SELECT paper_id FROM papers
               WHERE title = 'Deep Residual Learning for Image Recognition'
               ORDER BY cited_by_count DESC LIMIT 1);
SET @last_full_year = (SELECT MAX(year) FROM paper_citation_history) - 1;


-- -----------------------------------------------------------------------
-- Q1. What are the 3 most cited papers in every field?
--     (window function: RANK partitioned by field)
-- -----------------------------------------------------------------------
SELECT field_name, field_rank, title, publication_year, cited_by_count
FROM (
    SELECT m.field_name,
           LEFT(p.title, 60) AS title,
           p.publication_year,
           p.cited_by_count,
           RANK() OVER (PARTITION BY m.field_name ORDER BY p.cited_by_count DESC) AS field_rank
    FROM papers p
    JOIN v_paper_main_field m ON m.paper_id = p.paper_id
    WHERE p.is_stub = 0
) ranked
WHERE field_rank <= 3
  AND field_name IN (SELECT field_name FROM v_field_stats WHERE paper_count >= 300)
ORDER BY field_name, field_rank;


-- -----------------------------------------------------------------------
-- Q2. Which fields borrow the most from OTHER fields?
--     citation flow between the main fields of the citing and cited paper
-- -----------------------------------------------------------------------
SELECT a.field_name AS citing_field,
       b.field_name AS cited_field,
       COUNT(*)     AS citations,
       ROUND(100 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY a.field_name), 1)
                    AS pct_of_citing_fields_outside_refs
FROM citations c
JOIN v_paper_main_field a ON a.paper_id = c.citing_paper_id
JOIN v_paper_main_field b ON b.paper_id = c.cited_paper_id
WHERE a.field_id <> b.field_id
GROUP BY a.field_name, b.field_name
ORDER BY citations DESC
LIMIT 12;


-- -----------------------------------------------------------------------
-- Q3. Who are the authors with the highest h-index inside our dataset?
--     (stored function fn_author_h_index + view v_author_stats)
-- -----------------------------------------------------------------------
SELECT name,
       paper_count,
       total_citations,
       fn_author_h_index(author_id) AS h_index,
       CONCAT(first_year, '-', last_year) AS active
FROM v_author_stats
WHERE paper_count >= 3
ORDER BY h_index DESC, total_citations DESC
LIMIT 12;


-- -----------------------------------------------------------------------
-- Q4. Which countries produce the most papers, and how cited are they?
--     a paper counts once per country even if it has 5 authors from there
-- -----------------------------------------------------------------------
SELECT country_code,
       COUNT(*)                  AS papers,
       SUM(cited_by_count)       AS total_citations,
       ROUND(AVG(cited_by_count)) AS avg_citations
FROM (
    SELECT DISTINCT i.country_code, p.paper_id, p.cited_by_count
    FROM paper_authors pa
    JOIN institutions i ON i.institution_id = pa.institution_id
    JOIN papers p       ON p.paper_id = pa.paper_id
    WHERE i.country_code IS NOT NULL AND p.is_stub = 0
) per_country
GROUP BY country_code
ORDER BY papers DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q5. Is research getting more international? share of papers with
--     authors from 2+ countries, per decade
-- -----------------------------------------------------------------------
WITH paper_countries AS (
    SELECT pa.paper_id, COUNT(DISTINCT i.country_code) AS n_countries
    FROM paper_authors pa
    JOIN institutions i ON i.institution_id = pa.institution_id
    WHERE i.country_code IS NOT NULL
    GROUP BY pa.paper_id
)
SELECT FLOOR(p.publication_year / 10) * 10      AS decade,
       COUNT(*)                                 AS papers_with_affiliation,
       SUM(pc.n_countries >= 2)                 AS international,
       ROUND(100 * AVG(pc.n_countries >= 2), 1) AS pct_international
FROM paper_countries pc
JOIN papers p ON p.paper_id = pc.paper_id
WHERE p.publication_year >= 1970
GROUP BY decade
ORDER BY decade;


-- -----------------------------------------------------------------------
-- Q6. Which institutions have the most highly cited work? (at least 5 papers)
-- -----------------------------------------------------------------------
SELECT i.name,
       i.country_code,
       COUNT(DISTINCT pa.paper_id)  AS papers,
       ROUND(AVG(p.cited_by_count)) AS avg_citations
FROM institutions i
JOIN paper_authors pa ON pa.institution_id = i.institution_id
JOIN papers p         ON p.paper_id = pa.paper_id
WHERE p.is_stub = 0
GROUP BY i.institution_id, i.name, i.country_code
HAVING COUNT(DISTINCT pa.paper_id) >= 5
ORDER BY avg_citations DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q7. Best venues by average citations (at least 10 papers), and their type
-- -----------------------------------------------------------------------
SELECT LEFT(v.name, 50) AS venue,
       v.venue_type,
       COUNT(*)                     AS papers,
       ROUND(AVG(p.cited_by_count)) AS avg_citations,
       MAX(p.cited_by_count)        AS best_paper_citations
FROM venues v
JOIN papers p ON p.venue_id = v.venue_id
WHERE p.is_stub = 0
GROUP BY v.venue_id, v.name, v.venue_type
HAVING COUNT(*) >= 10
ORDER BY avg_citations DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q8. How much research is open access, before vs after 2010, per field?
-- -----------------------------------------------------------------------
SELECT m.field_name,
       COUNT(*) AS papers,
       ROUND(100 * AVG(CASE WHEN p.publication_year <  2010 THEN p.is_oa END), 1) AS pct_oa_before_2010,
       ROUND(100 * AVG(CASE WHEN p.publication_year >= 2010 THEN p.is_oa END), 1) AS pct_oa_since_2010
FROM papers p
JOIN v_paper_main_field m ON m.paper_id = p.paper_id
WHERE p.is_stub = 0 AND p.is_oa IS NOT NULL
GROUP BY m.field_name
HAVING COUNT(*) >= 100
ORDER BY pct_oa_since_2010 DESC;


-- -----------------------------------------------------------------------
-- Q9. Which papers are gaining attention fastest? citations in the last
--     3 full years compared to the 3 years before that
-- -----------------------------------------------------------------------
SELECT LEFT(p.title, 55) AS title,
       p.publication_year,
       SUM(CASE WHEN h.year BETWEEN @last_full_year - 2 AND @last_full_year
                THEN h.cited_by_count ELSE 0 END) AS recent_3y,
       SUM(CASE WHEN h.year BETWEEN @last_full_year - 5 AND @last_full_year - 3
                THEN h.cited_by_count ELSE 0 END) AS previous_3y,
       ROUND(SUM(CASE WHEN h.year BETWEEN @last_full_year - 2 AND @last_full_year
                      THEN h.cited_by_count ELSE 0 END)
           / SUM(CASE WHEN h.year BETWEEN @last_full_year - 5 AND @last_full_year - 3
                      THEN h.cited_by_count ELSE 0 END), 1) AS growth
FROM paper_citation_history h
JOIN papers p ON p.paper_id = h.paper_id
GROUP BY p.paper_id, p.title, p.publication_year
HAVING previous_3y >= 200
ORDER BY growth DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q10. How far back does each field look? average age of the papers it cites
-- -----------------------------------------------------------------------
SELECT m.field_name,
       COUNT(*) AS references_counted,
       ROUND(AVG(a.publication_year - b.publication_year), 1) AS avg_reference_age,
       MAX(a.publication_year - b.publication_year)           AS oldest_reference_age
FROM citations c
JOIN papers a             ON a.paper_id = c.citing_paper_id
JOIN papers b             ON b.paper_id = c.cited_paper_id
JOIN v_paper_main_field m ON m.paper_id = a.paper_id
WHERE a.publication_year IS NOT NULL AND b.publication_year IS NOT NULL
GROUP BY m.field_name
HAVING COUNT(*) >= 500
ORDER BY avg_reference_age DESC;


-- -----------------------------------------------------------------------
-- Q11. Which papers are "underrated" by raw citation count? PageRank rank
--      vs citation rank (both inside our dataset)
-- -----------------------------------------------------------------------
WITH ranks AS (
    SELECT i.paper_id,
           i.rank_position AS pagerank_rank,
           RANK() OVER (ORDER BY p.cited_by_count DESC) AS citation_rank,
           p.title,
           p.publication_year,
           p.cited_by_count
    FROM v_paper_influence i
    JOIN papers p ON p.paper_id = i.paper_id
)
SELECT pagerank_rank, citation_rank,
       CAST(citation_rank AS SIGNED) - CAST(pagerank_rank AS SIGNED) AS places_gained,
       LEFT(title, 50) AS title, publication_year, cited_by_count,
       fn_paper_main_field(paper_id) AS main_field
FROM ranks
WHERE pagerank_rank <= 50
ORDER BY places_gained DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q12. Which pairs of papers are most similar by shared references?
--      (bibliographic coupling, self join on citations, checked with
--       the function fn_coupling_strength)
-- -----------------------------------------------------------------------
WITH pairs AS (
    SELECT x.citing_paper_id AS a, y.citing_paper_id AS b, COUNT(*) AS shared_refs
    FROM citations x
    JOIN citations y ON y.cited_paper_id = x.cited_paper_id
                    AND y.citing_paper_id > x.citing_paper_id
    GROUP BY x.citing_paper_id, y.citing_paper_id
    ORDER BY shared_refs DESC
    LIMIT 8
)
SELECT pairs.shared_refs,
       fn_coupling_strength(pairs.a, pairs.b) AS check_with_function,
       LEFT(pa.title, 45) AS paper_a,
       LEFT(pb.title, 45) AS paper_b
FROM pairs
JOIN papers pa ON pa.paper_id = pairs.a
JOIN papers pb ON pb.paper_id = pairs.b
ORDER BY pairs.shared_refs DESC;


-- -----------------------------------------------------------------------
-- Q13. Which pairs of papers get cited together most often? (co-citation)
-- -----------------------------------------------------------------------
SELECT COUNT(*) AS cited_together,
       LEFT(pa.title, 45) AS paper_a,
       LEFT(pb.title, 45) AS paper_b
FROM citations x
JOIN citations y ON y.citing_paper_id = x.citing_paper_id
                AND y.cited_paper_id > x.cited_paper_id
JOIN papers pa ON pa.paper_id = x.cited_paper_id
JOIN papers pb ON pb.paper_id = y.cited_paper_id
GROUP BY x.cited_paper_id, y.cited_paper_id, pa.title, pb.title
ORDER BY cited_together DESC
LIMIT 8;


-- -----------------------------------------------------------------------
-- Q14. Who works together most? co-author pairs with 3+ joint papers
--      (papers with more than 30 authors are skipped, they make too many pairs)
-- -----------------------------------------------------------------------
SELECT a1.name AS author_1,
       a2.name AS author_2,
       COUNT(*)              AS joint_papers,
       SUM(p.cited_by_count) AS joint_citations
FROM paper_authors x
JOIN paper_authors y ON y.paper_id = x.paper_id AND y.author_id > x.author_id
JOIN papers p        ON p.paper_id = x.paper_id
JOIN authors a1      ON a1.author_id = x.author_id
JOIN authors a2      ON a2.author_id = y.author_id
WHERE p.is_stub = 0
  AND x.paper_id IN (SELECT paper_id FROM paper_authors GROUP BY paper_id HAVING COUNT(*) <= 30)
GROUP BY x.author_id, y.author_id, a1.name, a2.name
HAVING COUNT(*) >= 3
ORDER BY joint_papers DESC, joint_citations DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q15. Which topics grew the most? papers per topic 2010-2016 vs 2017-2023
-- -----------------------------------------------------------------------
SELECT th.name AS topic,
       th.field_name,
       SUM(p.publication_year BETWEEN 2010 AND 2016) AS papers_2010_16,
       SUM(p.publication_year BETWEEN 2017 AND 2023) AS papers_2017_23,
       SUM(p.publication_year BETWEEN 2017 AND 2023)
         - SUM(p.publication_year BETWEEN 2010 AND 2016) AS change_
FROM paper_topics pt
JOIN v_topic_hierarchy th ON th.topic_id = pt.topic_id
JOIN papers p             ON p.paper_id = pt.paper_id
WHERE p.is_stub = 0
GROUP BY th.topic_id, th.name, th.field_name
ORDER BY change_ DESC
LIMIT 10;


-- -----------------------------------------------------------------------
-- Q16. Intellectual lineage of GPT-3: everything it cites, and what those
--      cite, up to 3 levels back (WITH RECURSIVE), counted per level / decade
-- -----------------------------------------------------------------------
WITH RECURSIVE lineage (paper_id, depth) AS (
    SELECT @gpt3, 0
    UNION DISTINCT
    SELECT c.cited_paper_id, l.depth + 1
    FROM lineage l
    JOIN citations c ON c.citing_paper_id = l.paper_id
    WHERE l.depth < 3
),
first_seen AS (
    SELECT paper_id, MIN(depth) AS depth FROM lineage GROUP BY paper_id
)
SELECT f.depth,
       FLOOR(p.publication_year / 10) * 10 AS decade,
       COUNT(*) AS papers
FROM first_seen f
JOIN papers p ON p.paper_id = f.paper_id
WHERE f.depth > 0 AND p.publication_year IS NOT NULL
GROUP BY f.depth, decade
ORDER BY f.depth, decade;


-- -----------------------------------------------------------------------
-- Q17. How does a 1962 neuroscience paper connect to GPT-3?
--      (Bridge Finder stored procedure: BFS + recursive CTE)
-- -----------------------------------------------------------------------
CALL sp_shortest_citation_path(@hubel, @gpt3, 6);


-- -----------------------------------------------------------------------
-- Q18. I want to understand ResNet. What should I read first, and in what
--      order? (reading path stored procedure)
-- -----------------------------------------------------------------------
CALL sp_reading_path(@resnet, 8);


-- -----------------------------------------------------------------------
-- Q19. For each user collection: what should they read next?
--      papers (not in the collection yet) that cite at least 2 of its papers
-- -----------------------------------------------------------------------
WITH suggestions AS (
    SELECT cp.collection_id,
           c.citing_paper_id AS paper_id,
           COUNT(*) AS cites_how_many,
           ROW_NUMBER() OVER (PARTITION BY cp.collection_id
                              ORDER BY COUNT(*) DESC, MAX(p.cited_by_count) DESC) AS rn
    FROM collection_papers cp
    JOIN citations c ON c.cited_paper_id = cp.paper_id
    JOIN papers p    ON p.paper_id = c.citing_paper_id
    WHERE p.is_stub = 0
      AND c.citing_paper_id NOT IN (SELECT paper_id FROM collection_papers x
                                    WHERE x.collection_id = cp.collection_id)
    GROUP BY cp.collection_id, c.citing_paper_id
    HAVING COUNT(*) >= 2
)
SELECT u.username, col.name AS collection, s.cites_how_many, LEFT(p.title, 55) AS suggestion
FROM suggestions s
JOIN collections col ON col.collection_id = s.collection_id
JOIN users u         ON u.user_id = col.user_id
JOIN papers p        ON p.paper_id = s.paper_id
WHERE s.rn <= 3
ORDER BY u.username, col.name, s.rn;


-- -----------------------------------------------------------------------
-- Q20. User activity summary: collections, saved papers, notes and the last
--      thing each user did (activity_log is only written by triggers)
-- -----------------------------------------------------------------------
SELECT u.username,
       (SELECT COUNT(*) FROM collections c WHERE c.user_id = u.user_id) AS collections,
       (SELECT COUNT(*) FROM collection_papers cp
          JOIN collections c ON c.collection_id = cp.collection_id
         WHERE c.user_id = u.user_id)                                   AS saved_papers,
       (SELECT COUNT(*) FROM notes n WHERE n.user_id = u.user_id)       AS notes,
       (SELECT CONCAT(l.action, ' @ ', l.created_at) FROM activity_log l
         WHERE l.user_id = u.user_id
         ORDER BY l.created_at DESC, l.log_id DESC LIMIT 1)            AS last_activity
FROM users u
ORDER BY u.username;

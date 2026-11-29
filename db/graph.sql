-- ResearchBridge graph-intelligence migration (MySQL 8).
-- Adds precomputed PageRank storage over the citation graph. Load after
-- schema.sql against the research_bridge database, e.g.:
--     mysql -u rb_app -p research_bridge < db/graph.sql
--
-- The table is populated by `python -m graphml.build` (run from backend/).

SET NAMES utf8mb4;

-- PageRank influence score per non-stub paper, with its rank over the dataset.
-- rank_position is dense from 1 (most influential) so the API can order and
-- page without re-sorting. Rows cascade away if their paper is deleted.
CREATE TABLE IF NOT EXISTS paper_pagerank (
    paper_id       VARCHAR(20)  NOT NULL,
    score          DOUBLE       NOT NULL,
    rank_position  INT          NOT NULL,
    PRIMARY KEY (paper_id),
    KEY idx_pr_rank (rank_position),
    CONSTRAINT fk_pr_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

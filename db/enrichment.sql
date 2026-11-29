-- ResearchBridge enrichment migration (MySQL 8).
--
-- Adds the OpenAlex enrichment fields: open-access links and venue on papers,
-- a per-year citation history table, and author affiliation / works_count.
--
-- MySQL 8 has no "ADD COLUMN IF NOT EXISTS", so the ALTER statements below are
-- written to be run exactly once; re-running them raises "Duplicate column
-- name". The idempotent path is the Python applier in ingestion/enrich.py
-- (ensure_schema), which consults information_schema and adds only what is
-- missing, so it is safe to run repeatedly. Running the enrichment pass
--     .venv\Scripts\python.exe -m ingestion.enrich
-- applies this migration automatically before enriching.

SET NAMES utf8mb4;

-- Open-access links and publication venue on each paper.
ALTER TABLE papers
    ADD COLUMN oa_url  VARCHAR(1000) NULL,
    ADD COLUMN pdf_url VARCHAR(1000) NULL,
    ADD COLUMN is_oa   BOOLEAN       NULL,
    ADD COLUMN venue   VARCHAR(500)  NULL;

-- Per-year citation history for a paper (OpenAlex counts_by_year).
CREATE TABLE IF NOT EXISTS paper_citation_history (
    paper_id        VARCHAR(20)  NOT NULL,
    year            SMALLINT     NOT NULL,
    cited_by_count  INT          NOT NULL,
    PRIMARY KEY (paper_id, year),
    CONSTRAINT fk_cith_paper FOREIGN KEY (paper_id)
        REFERENCES papers(paper_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Author affiliation (most recent institution seen) and total works count.
ALTER TABLE authors
    ADD COLUMN affiliation VARCHAR(500) NULL,
    ADD COLUMN works_count INT          NULL;

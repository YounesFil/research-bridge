-- ResearchBridge semantic discovery migration (MySQL 8).
-- Adds the precomputed content-based map of papers produced by
-- backend/semantic/build.py. Load against the research_bridge database, e.g.:
--     mysql -u rb_app -p research_bridge < db/semantic.sql
--
-- Each row places one paper in a 2D layout (x, y) and assigns it a cluster,
-- both derived from the LSA embedding of its title and abstract. The table is
-- refreshed in full by the build script via upsert, so it is safe to re-run.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS paper_map (
    paper_id  VARCHAR(20)  NOT NULL PRIMARY KEY,
    x         FLOAT        NOT NULL,
    y         FLOAT        NOT NULL,
    cluster   SMALLINT     NOT NULL,
    CONSTRAINT fk_map_paper FOREIGN KEY (paper_id)
        REFERENCES papers(paper_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

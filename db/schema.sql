-- ResearchBridge schema (MySQL 8)
-- run as root after bootstrap.sql:
--     mysql -u root -p research_bridge < db/schema.sql
-- then load db/routines.sql (views, functions, procedures, triggers, events)
--
-- Most ids come straight from OpenAlex (W... papers, A... authors, T... topics,
-- S... venues, I... institutions) so re-importing never creates duplicates.
-- Everything is in 3NF: the topic taxonomy is split into
-- domain -> field -> subfield -> topic, and venue / institution are their own
-- tables instead of free text columns.

SET NAMES utf8mb4;

-- drop children first so this file can be re-run
DROP TABLE IF EXISTS activity_log;
DROP TABLE IF EXISTS notes;
DROP TABLE IF EXISTS collection_papers;
DROP TABLE IF EXISTS collections;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS paper_map;
DROP TABLE IF EXISTS paper_pagerank;
DROP TABLE IF EXISTS paper_citation_history;
DROP TABLE IF EXISTS citations;
DROP TABLE IF EXISTS paper_topics;
DROP TABLE IF EXISTS topics;
DROP TABLE IF EXISTS subfields;
DROP TABLE IF EXISTS fields;
DROP TABLE IF EXISTS domains;
DROP TABLE IF EXISTS paper_authors;
DROP TABLE IF EXISTS authors;
DROP TABLE IF EXISTS institutions;
DROP TABLE IF EXISTS papers;
DROP TABLE IF EXISTS venues;


-- ---------------------------------------------------------------
-- Topic taxonomy (OpenAlex has 4 domains, 26 fields, ~250 subfields)
-- ---------------------------------------------------------------

CREATE TABLE domains (
    domain_id  SMALLINT      NOT NULL,
    name       VARCHAR(200)  NOT NULL,
    PRIMARY KEY (domain_id),
    UNIQUE KEY uq_domain_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE fields (
    field_id   SMALLINT      NOT NULL,
    name       VARCHAR(200)  NOT NULL,
    domain_id  SMALLINT      NOT NULL,
    PRIMARY KEY (field_id),
    UNIQUE KEY uq_field_name (name),
    KEY idx_field_domain (domain_id),
    CONSTRAINT fk_field_domain FOREIGN KEY (domain_id) REFERENCES domains(domain_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE subfields (
    subfield_id  SMALLINT      NOT NULL,
    name         VARCHAR(200)  NOT NULL,
    field_id     SMALLINT      NOT NULL,
    PRIMARY KEY (subfield_id),
    KEY idx_subfield_field (field_id),
    CONSTRAINT fk_subfield_field FOREIGN KEY (field_id) REFERENCES fields(field_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- a topic only stores its subfield, field and domain are reached by joining up
CREATE TABLE topics (
    topic_id     VARCHAR(20)   NOT NULL,
    name         VARCHAR(300)  NOT NULL,
    subfield_id  SMALLINT      NOT NULL,
    PRIMARY KEY (topic_id),
    KEY idx_topic_subfield (subfield_id),
    CONSTRAINT fk_topic_subfield FOREIGN KEY (subfield_id) REFERENCES subfields(subfield_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- ---------------------------------------------------------------
-- Papers, venues, authors, institutions
-- ---------------------------------------------------------------

-- journal / conference / repository (arXiv) a paper was published in
CREATE TABLE venues (
    venue_id    VARCHAR(20)   NOT NULL,
    name        VARCHAR(500)  NOT NULL,
    venue_type  VARCHAR(30)   NULL,
    PRIMARY KEY (venue_id),
    KEY idx_venue_name (name(100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- is_stub = 1 means some imported paper cites it but we haven't fetched its
-- own metadata yet. we still need the row so the citation FK works.
CREATE TABLE papers (
    paper_id          VARCHAR(20)    NOT NULL,
    title             TEXT           NULL,
    doi               VARCHAR(255)   NULL,
    publication_year  SMALLINT       NULL,
    abstract          MEDIUMTEXT     NULL,
    cited_by_count    INT            NOT NULL DEFAULT 0,
    venue_id          VARCHAR(20)    NULL,
    is_oa             BOOLEAN        NULL,
    oa_url            VARCHAR(1000)  NULL,
    pdf_url           VARCHAR(1000)  NULL,
    is_stub           BOOLEAN        NOT NULL DEFAULT FALSE,
    ingested_at       TIMESTAMP      NULL,
    created_at        TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (paper_id),
    KEY idx_papers_doi (doi),
    KEY idx_papers_year (publication_year),
    KEY idx_papers_cited (cited_by_count),
    KEY idx_papers_stub (is_stub),
    KEY idx_papers_venue (venue_id),
    FULLTEXT KEY ft_papers_title_abstract (title, abstract),
    CONSTRAINT fk_paper_venue FOREIGN KEY (venue_id) REFERENCES venues(venue_id) ON DELETE SET NULL,
    CONSTRAINT chk_paper_year CHECK (publication_year IS NULL OR publication_year BETWEEN 1000 AND 2100),
    CONSTRAINT chk_paper_cited CHECK (cited_by_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE institutions (
    institution_id    VARCHAR(20)   NOT NULL,
    name              VARCHAR(500)  NOT NULL,
    country_code      CHAR(2)       NULL,
    institution_type  VARCHAR(30)   NULL,
    PRIMARY KEY (institution_id),
    KEY idx_inst_country (country_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE authors (
    author_id  VARCHAR(20)   NOT NULL,
    name       VARCHAR(500)  NOT NULL,
    orcid      VARCHAR(50)   NULL,
    PRIMARY KEY (author_id),
    KEY idx_authors_name (name(100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- authorship. the institution is stored here and not on authors because an
-- author can move, so the affiliation depends on (paper, author) together.
CREATE TABLE paper_authors (
    paper_id         VARCHAR(20)  NOT NULL,
    author_id        VARCHAR(20)  NOT NULL,
    author_position  SMALLINT     NULL,
    institution_id   VARCHAR(20)  NULL,
    PRIMARY KEY (paper_id, author_id),
    KEY idx_pa_author (author_id),
    KEY idx_pa_inst (institution_id),
    CONSTRAINT fk_pa_paper  FOREIGN KEY (paper_id)       REFERENCES papers(paper_id)             ON DELETE CASCADE,
    CONSTRAINT fk_pa_author FOREIGN KEY (author_id)      REFERENCES authors(author_id)           ON DELETE CASCADE,
    CONSTRAINT fk_pa_inst   FOREIGN KEY (institution_id) REFERENCES institutions(institution_id) ON DELETE SET NULL,
    CONSTRAINT chk_pa_position CHECK (author_position IS NULL OR author_position >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- which topics a paper is about, score is OpenAlex's relevance (0 to 1)
CREATE TABLE paper_topics (
    paper_id  VARCHAR(20)   NOT NULL,
    topic_id  VARCHAR(20)   NOT NULL,
    score     DECIMAL(6,5)  NULL,
    PRIMARY KEY (paper_id, topic_id),
    KEY idx_pt_topic (topic_id),
    CONSTRAINT fk_pt_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT fk_pt_topic FOREIGN KEY (topic_id) REFERENCES topics(topic_id) ON DELETE CASCADE,
    CONSTRAINT chk_pt_score CHECK (score IS NULL OR score BETWEEN 0 AND 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- citation edge: citing_paper_id cites cited_paper_id (self-referencing M:N on papers)
-- PK covers "what does X cite", idx_cit_cited covers "who cites X"
CREATE TABLE citations (
    citing_paper_id  VARCHAR(20)  NOT NULL,
    cited_paper_id   VARCHAR(20)  NOT NULL,
    PRIMARY KEY (citing_paper_id, cited_paper_id),
    KEY idx_cit_cited (cited_paper_id),
    CONSTRAINT fk_cit_citing FOREIGN KEY (citing_paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT fk_cit_cited  FOREIGN KEY (cited_paper_id)  REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT chk_cit_no_self CHECK (citing_paper_id <> cited_paper_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- how many citations a paper got each year (OpenAlex counts_by_year)
CREATE TABLE paper_citation_history (
    paper_id        VARCHAR(20)  NOT NULL,
    year            SMALLINT     NOT NULL,
    cited_by_count  INT          NOT NULL,
    PRIMARY KEY (paper_id, year),
    CONSTRAINT fk_cith_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT chk_cith_year CHECK (year BETWEEN 1000 AND 2100),
    CONSTRAINT chk_cith_count CHECK (cited_by_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- ---------------------------------------------------------------
-- Precomputed results from the python build scripts
-- ---------------------------------------------------------------

-- PageRank score (python -m graphml.build). the rank itself is not stored,
-- the view v_paper_influence computes it with RANK() so it can't go stale.
CREATE TABLE paper_pagerank (
    paper_id  VARCHAR(20)  NOT NULL,
    score     DOUBLE       NOT NULL,
    PRIMARY KEY (paper_id),
    KEY idx_pr_score (score),
    CONSTRAINT fk_pr_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT chk_pr_score CHECK (score >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2D position + cluster of each paper for the research map (python -m semantic.build)
CREATE TABLE paper_map (
    paper_id  VARCHAR(20)  NOT NULL,
    x         FLOAT        NOT NULL,
    y         FLOAT        NOT NULL,
    cluster   SMALLINT     NOT NULL,
    PRIMARY KEY (paper_id),
    CONSTRAINT fk_map_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT chk_map_cluster CHECK (cluster >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- ---------------------------------------------------------------
-- User data (the CRUD part of the app)
-- ---------------------------------------------------------------

CREATE TABLE users (
    user_id     INT           NOT NULL AUTO_INCREMENT,
    username    VARCHAR(100)  NOT NULL,
    created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_users_username (username),
    CONSTRAINT chk_username CHECK (CHAR_LENGTH(TRIM(username)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE collections (
    collection_id  INT           NOT NULL AUTO_INCREMENT,
    user_id        INT           NOT NULL,
    name           VARCHAR(200)  NOT NULL,
    description    TEXT          NULL,
    created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (collection_id),
    UNIQUE KEY uq_coll_user_name (user_id, name),
    CONSTRAINT fk_coll_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT chk_coll_name CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE collection_papers (
    collection_id  INT          NOT NULL,
    paper_id       VARCHAR(20)  NOT NULL,
    added_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (collection_id, paper_id),
    KEY idx_cp_paper (paper_id),
    CONSTRAINT fk_cp_coll  FOREIGN KEY (collection_id) REFERENCES collections(collection_id) ON DELETE CASCADE,
    CONSTRAINT fk_cp_paper FOREIGN KEY (paper_id)      REFERENCES papers(paper_id)           ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE notes (
    note_id     INT        NOT NULL AUTO_INCREMENT,
    user_id     INT        NOT NULL,
    paper_id    VARCHAR(20) NOT NULL,
    content     TEXT       NOT NULL,
    created_at  TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP  NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (note_id),
    KEY idx_notes_user (user_id),
    KEY idx_notes_paper (paper_id),
    CONSTRAINT fk_notes_user  FOREIGN KEY (user_id)  REFERENCES users(user_id)   ON DELETE CASCADE,
    CONSTRAINT fk_notes_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
    CONSTRAINT chk_note_content CHECK (CHAR_LENGTH(TRIM(content)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- filled only by the triggers in routines.sql (who did what and when).
-- no FK on paper_id/collection_id on purpose, the log should survive deletes.
CREATE TABLE activity_log (
    log_id         INT          NOT NULL AUTO_INCREMENT,
    user_id        INT          NOT NULL,
    action         VARCHAR(30)  NOT NULL,
    paper_id       VARCHAR(20)  NULL,
    collection_id  INT          NULL,
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (log_id),
    KEY idx_log_user_time (user_id, created_at),
    CONSTRAINT fk_log_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT chk_log_action CHECK (action IN ('add_to_collection', 'remove_from_collection',
                                                'note_created', 'note_edited', 'note_deleted'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

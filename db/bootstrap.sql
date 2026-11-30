-- ResearchBridge: database bootstrap.
-- Run ONCE as a MySQL administrator (root):
--     mysql -u root -p < db/bootstrap.sql
--
-- It creates the application database and a dedicated least-privilege user.
-- schema.sql and routines.sql are loaded after this, also as root (creating
-- functions and triggers needs SUPER when binary logging is on).

CREATE DATABASE IF NOT EXISTS research_bridge
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

-- Local-development placeholder password. Use a real secret for any shared or
-- hosted database and keep it only in backend/.env (which is never committed).
CREATE USER IF NOT EXISTS 'rb_app'@'localhost' IDENTIFIED BY 'rb_local_dev';

-- Data access for the running application. EXECUTE is for CALLing the stored
-- procedures/functions in routines.sql (Bridge Finder, reading path, PageRank...).
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON research_bridge.* TO 'rb_app'@'localhost';

FLUSH PRIVILEGES;

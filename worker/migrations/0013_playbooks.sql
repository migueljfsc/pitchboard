-- A folder can be published as a playbook: one read-only link to the boards inside it.
--
-- The same shape as a board's link (0004): a slug that points at the folder and follows it, so
-- a board added or edited later shows the next time the link is opened. Clearing the column
-- withdraws the link; publishing again mints a new slug. A sport's root is never published —
-- the Worker refuses it — so the column is only ever set on a folder a coach made.

ALTER TABLE projects ADD COLUMN share_slug TEXT;

CREATE UNIQUE INDEX projects_share_slug ON projects(share_slug) WHERE share_slug IS NOT NULL;

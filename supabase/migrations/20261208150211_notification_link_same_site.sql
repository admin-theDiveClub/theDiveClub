-- A notification's link stays on the site (audit B3, 8 Dec).
--
-- The check let a link through when it began with "/" and not "//". A browser
-- reads a backslash in a web address as a slash, so "/\evil.example" is
-- "//evil.example": another site. It also drops a tab or a line break inside
-- an address, so "/<tab>/evil.example" is the same. The sign-in page's ?next=
-- had the same gap (scripts/tdc.js, safeNext, fixed with this).
--
-- Now: begins with one "/", the next character neither "/" nor "\", and no
-- backslash, space or control character anywhere. Every link the site writes
-- is a path with ids in it; production's 340 links all pass (read 8 Dec).
--
-- Claude's wording of the rule; the fix itself is the audit's.

alter table public.tbl_notifications drop constraint tbl_notifications_link_check;
alter table public.tbl_notifications add constraint tbl_notifications_link_check check (
	link is null
	or (link ~~ '/%' and link !~ '^/[/\\]' and link !~ '[\\[:space:][:cntrl:]]')
);

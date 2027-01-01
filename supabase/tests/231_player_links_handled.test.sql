-- Every table that names a player or a login is handled (B9's risk, and CLAUDE.md idea 9):
--
--   each foreign key to tbl_players, read from the catalogue, is named in the merge
--   (private.tdc_merge_players), and either in the deletion (private.tdc_delete_account) or
--   below as history the deletion keeps on purpose
--   each foreign key to auth.users cascades or empties, so deleting the login is never refused
--
-- A new table that points at either fails here until it is given its place.
begin;
\ir _helpers.psql
select plan(3);

-- What a deleted player's row keeps pointing at: their matches and frames, their places in
-- events and teams, the money records (tax, 5 years), and the retired team join requests (nothing
-- writes that table any more: 144 checks it)
create temporary table kept (t text primary key) on commit drop;
insert into kept values
	('tbl_matches'), ('tbl_frames'), ('tbl_frame_participants'), ('tbl_match_events'), ('tbl_match_side_players'),
	('tbl_match_result_override'), ('tbl_frame_edit'), ('tbl_frame_change_accept'), ('tbl_deleted_matches'),
	('tbl_league_match_squad'), ('tbl_league_match_order'), ('tbl_members'), ('tbl_entities'), ('tbl_redeem_codes'),
	('tbl_team_join_requests');

create temporary view player_links as
select c.conrelid::regclass::text as t, a.attname::text as col
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
where c.contype = 'f' and c.confrelid = 'public.tbl_players'::regclass;

select is((select array_agg(t || '.' || col order by t, col) from player_links l
		where (select prosrc from pg_proc where oid = 'private.tdc_merge_players'::regproc) !~ ('public\.' || l.t || '\M')),
	null, 'every table pointing at a player is named in the merge');

select is((select array_agg(t || '.' || col order by t, col) from player_links l
		where l.t <> 'tbl_players'
			and (select prosrc from pg_proc where oid = 'private.tdc_delete_account'::regproc) !~ ('public\.' || l.t || '\M')
			and not exists (select 1 from kept k where k.t = l.t)),
	null, 'and in the deletion, or kept by it on purpose');

select is((select array_agg(c.conrelid::regclass::text || '.' || a.attname order by 1)
		from pg_constraint c
		join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
		join pg_class r on r.oid = c.conrelid
		where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
			and r.relnamespace <> 'auth'::regnamespace and c.confdeltype not in ('c', 'n')),
	null, 'every table pointing at a login lets it go');

select * from finish();
rollback;

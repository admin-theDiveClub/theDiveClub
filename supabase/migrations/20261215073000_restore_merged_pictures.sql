-- A picture lost to a merge made before 20261215070000, put back (UV, 15 Dec:
-- "Yes, restore it"; one account on production). The file was never deleted: it
-- is in the folder of the signup record the merge removed, and storage remembers
-- which login uploaded it. Only an account with no picture now, and only a file
-- whose folder is nobody's: taking a picture off deletes its file, so one still
-- there was not taken off. The newest, should there be several.
update public.tbl_players p
set avatar_folder = split_part(f.name, '/', 1)::uuid,
	avatar_path = f.name
from (
	select distinct on (o.owner_id) o.owner_id, o.name
	from storage.objects o
	where o.bucket_id = 'player-avatars'
		and split_part(o.name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
		and not exists (select 1 from public.tbl_players x where x.id::text = split_part(o.name, '/', 1))
	order by o.owner_id, o.created_at desc
) f
where f.owner_id = p.user_id::text
	and p.avatar_path is null;

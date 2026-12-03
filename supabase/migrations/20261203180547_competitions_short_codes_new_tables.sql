-- Competitions redesign, step 4: the short-code maker reads the new tables
-- (STATUS-detail RD1, "Step 4 teaches the short-code maker the new tables";
-- docs/design/competitions.md §3.1, a league's code on its series, §3.2, a
-- tournament's on its competition).
--
-- private.tdc_new_short_code picks a free code for a new tournament, league
-- or wallpaper. It still looked for a clash in the old tbl_tournaments and
-- tbl_leagues, which the copy backs keep current, so it worked; it now looks
-- where the codes are kept and where their unique indexes are:
-- tbl_competitions for a tournament, tbl_series for a league (each index
-- covers the whole table, so the whole table is searched). Patched from the
-- definition on a fresh reset; only those two lookups change. A wallpaper's
-- is unchanged. Its callers (tdc_put_tournament, tdc_put_league,
-- tdc_save_wallpaper) are unchanged.
--
-- private.tdc_short_code_on_create goes: it was the old tables' trigger
-- function, and stage 3 (20261203170321, 20261203171225) dropped the last
-- trigger that called it. Nothing else names it.

CREATE OR REPLACE FUNCTION private.tdc_new_short_code(p_kind text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	c_letters constant text := 'BCDFGHJKMNPQRSTVWXYZ23456789';
	v_code text;
	v_taken boolean;
begin
	loop
		select string_agg(substr(c_letters, 1 + floor(random() * length(c_letters))::int, 1), '')
			into v_code
			from generate_series(1, 5);

		if p_kind = 'tournament' then
			select exists (select 1 from public.tbl_competitions where short_code = v_code) into v_taken;
		elsif p_kind = 'wallpaper' then
			select exists (select 1 from public.tbl_wallpapers where short_code = v_code) into v_taken;
		else
			select exists (select 1 from public.tbl_series where short_code = v_code) into v_taken;
		end if;

		exit when not v_taken;
	end loop;
	return v_code;
end;
$function$;

drop function private.tdc_short_code_on_create();

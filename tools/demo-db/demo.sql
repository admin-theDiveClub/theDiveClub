-- The demo's own, in a phone's copy alone: after the site's tables and functions
-- (make.mjs; scripts/demo-db.js calls these two).

-- A new account's player, as the site makes it; not for tdc_demo_add's, who has one
create trigger on_auth_user_created_create_player after insert on auth.users
	for each row when (coalesce(current_setting('tdc.demo_adds', true), '') = '')
	execute function public.tdc_create_player_for_new_user();

-- One thing a page asks, { n, fn, args } or { n, read }: what public.tdc_demo does
-- with each, with nothing to undo, as nobody else is here. n gives it its own ids,
-- the same whenever it is run again. → { data, wrote } or { error }
create function public.tdc_demo_ask(p_ask jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
	v_got     record;
	v_message text;
	v_code    text;
	v_detail  text;
	v_hint    text;
begin
	perform set_config('tdc.demo', (p_ask->>'n')::bigint || ':0', true);
	perform setseed((((p_ask->>'n')::bigint * 7919) % 100003) / 100003.0);
	if p_ask ? 'read' then
		return jsonb_build_object('data', private.tdc_demo_read(p_ask->'read'), 'wrote', false);
	end if;
	select * into v_got from private.tdc_demo_call(p_ask->>'fn', p_ask->'args');
	return jsonb_build_object('data', v_got.answer, 'wrote', v_got.wrote);
exception when others then
	get stacked diagnostics v_message = message_text, v_code = returned_sqlstate, v_detail = pg_exception_detail, v_hint = pg_exception_hint;
	return jsonb_build_object('error', jsonb_build_object('message', v_message, 'code', v_code, 'details', nullif(v_detail, ''), 'hint', nullif(v_hint, '')));
end;
$$;

-- Somebody real brought in, by their own id, with an account, as everybody the
-- site's search finds has: { id, user_id, display_name, first_name, last_name, avatar_path }
create function public.tdc_demo_add(p_person jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
	v_user uuid := coalesce((p_person->>'user_id')::uuid, gen_random_uuid());
begin
	if exists (select 1 from public.tbl_players where id = (p_person->>'id')::uuid) then return; end if;
	perform set_config('tdc.demo_adds', 'on', true);
	insert into auth.users (id, aud, role, email) values (v_user, 'authenticated', 'authenticated', v_user || '@demo.invalid');
	insert into public.tbl_players (id, user_id, display_name, first_name, last_name, avatar_path, player_type)
	values ((p_person->>'id')::uuid, v_user, p_person->>'display_name', p_person->>'first_name', p_person->>'last_name', p_person->>'avatar_path', 'member');
	perform set_config('tdc.demo_adds', '', true);
end;
$$;

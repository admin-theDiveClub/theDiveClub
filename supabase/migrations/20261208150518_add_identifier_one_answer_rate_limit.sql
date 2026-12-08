-- Adding an ID, phone or email to your own account: one answer, and a rate
-- limit (audit B5, 8 Dec).
--
-- tdc_add_my_identifier said "This is already registered to another account"
-- when the number was somebody else's and "This is already on your account"
-- when it was the caller's own, so anybody signed in could ask, number by
-- number, whether an SA ID, a phone or an email belongs to a player here.
--
-- Now every such refusal is one answer: the function returns null and adds
-- nothing (the account card says "That could not be added…", account-card.js).
-- It no longer says whose the number is. A refusal can still be read by
-- elimination (a well-formed number that is not mine and is not added is
-- somebody's), which is what the rate limit is for: five refusals in an hour,
-- then "Too many tries" until the hour has passed. Five and an hour are
-- Claude's; a number written wrongly is refused for its form, as before, and
-- does not count.
--
-- Null, not an exception: a raise undoes everything the call wrote, the row
-- that counts the try with it.
--
-- tdc_add_my_identifier is patched from the latest text (a freshly reset
-- database): the count before the insert, and the unique_violation branch.

create table public.tbl_identifier_attempts (
	id           bigint generated always as identity primary key,
	user_id      uuid not null references auth.users (id) on delete cascade,
	attempted_at timestamptz not null default now()
);
create index tbl_identifier_attempts_user_at on public.tbl_identifier_attempts (user_id, attempted_at);
alter table public.tbl_identifier_attempts enable row level security;
revoke all on public.tbl_identifier_attempts from anon, authenticated;
comment on table public.tbl_identifier_attempts is
	'A refused try at adding an identifier to one''s own account (tdc_add_my_identifier): the rate limit counts these. By account, not player, so a merge has nothing to move. Read and written by that function only; rows older than a day go on the account''s next try.';

CREATE OR REPLACE FUNCTION public.tdc_add_my_identifier(p_kind text, p_value text, p_issuing_country text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
	v_user_id    uuid := auth.uid();
	v_player_id  uuid;
	v_value      text;
	v_country    text;
	v_new_id     uuid;
	v_tries      integer;
begin
	if v_user_id is null then
		raise exception 'TDC (Error): not signed in.';
	end if;

	select id into v_player_id from public.tbl_players where user_id = v_user_id;
	if v_player_id is null then
		raise exception 'TDC (Error): no player profile found for this account.';
	end if;

	if p_kind is null or p_kind not in ('sa_id', 'passport', 'phone', 'email') then
		raise exception 'TDC (Error): unknown identifier type "%".', p_kind;
	end if;

	-- Five refusals in an hour, then none until the hour has passed (audit B5):
	-- a refusal can still be read as "somebody else holds it", so the number
	-- of them is what is kept small
	delete from public.tbl_identifier_attempts
	where user_id = v_user_id and attempted_at < now() - interval '1 day';
	select count(*) into v_tries from public.tbl_identifier_attempts
	where user_id = v_user_id and attempted_at > now() - interval '1 hour';
	if v_tries >= 5 then
		raise exception 'Too many tries. Please wait an hour and try again, or speak to staff.';
	end if;

	v_value   := private.tdc_normalize_identifier(p_kind, p_value);
	v_country := case when p_kind = 'passport' then upper(trim(p_issuing_country)) end;

	begin
		insert into public.tbl_player_identifiers (player_id, kind, value, issuing_country, created_by)
		values (v_player_id, p_kind, v_value, v_country, v_user_id)
		returning id into v_new_id;
	exception
		when unique_violation then
			-- One answer whoever holds it (audit B5): nothing added, and nothing
			-- said of whose it is. Answered with null, not raised, so the try
			-- is kept: a raise would undo its row with everything else.
			insert into public.tbl_identifier_attempts (user_id) values (v_user_id);
			return null;
		when check_violation then
			raise exception 'That doesn''t look like a valid %. Please check it and try again.',
				case p_kind
					when 'sa_id'    then 'SA ID number'
					when 'passport' then 'passport number and country'
					when 'phone'    then 'phone number'
					else 'email address'
				end;
	end;

	return v_new_id;
end;
$function$;

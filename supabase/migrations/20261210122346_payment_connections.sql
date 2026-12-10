-- Payments, Stage 1 step 1: a venue's payment accounts (docs/design/payments.md §4, §11;
-- docs/systems/payments.md; DECISIONS 10 Dec, "Payments: every payment buys credits; each club its
-- own account" and "Each event carries its own payment setup").
--
-- An account is where a venue's online payments land: The Dive Club's PayFast account first. A venue
-- may hold several (UV, 10 Dec: a club has many directors), one of them its default, which takes the
-- general top-ups (the Add credits card, later the shop and the till).
--
--   1. tbl_payment_connections: name, provider (PayFast), Sandbox or Live, the state, the merchant ID
--      and key, the Vault id of the passphrase, default, and when the details last passed Check.
--   2. The passphrase is a secret (CLAUDE.md §1): kept encrypted in Supabase Vault, never sent to a
--      page, read only by the payments edge function through tdc_payments_account_secret, which the
--      service key alone may call.
--   3. Who may manage a venue's accounts: private.tdc_can_manage_payments, the one place. The site
--      owner only for now (the design's Stage 1); Stage 5 widens it to a club's owner.
--
-- The states (UV, 10 Dec):
--   not_connected  nothing offered
--   testing        the details are in; Pay is offered only to whoever may manage payments (the site
--                  owner: UV's R10 on production, before anybody else sees Pay)
--   live           Pay offered to everybody. Only once the details have passed Check (step 3)
--   paused         Pay hidden everywhere at the venue
-- A change to the merchant ID, the key, the passphrase or Sandbox/Live clears the last Check and
-- takes a live account back to testing (Claude's, agreed in the plan of 10 Dec).
--
-- Test payments run only on the local copy; on production a sandbox account is refused by the
-- payments edge function (the database cannot tell which copy it is), and the card offers Sandbox
-- only on the local copy.
--
-- No column names a player, so private.tdc_merge_players is untouched.

-- ─── 1. The accounts ───
create table public.tbl_payment_connections (
	id                    uuid primary key default gen_random_uuid(),
	venue_id              uuid not null references public.tbl_venues (id) on delete restrict,
	name                  text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
	provider              text not null default 'payfast' check (provider in ('payfast')),
	mode                  text not null default 'live' check (mode in ('sandbox', 'live')),
	state                 text not null default 'not_connected' check (state in ('not_connected', 'testing', 'live', 'paused')),
	merchant_id           text check (merchant_id ~ '^[0-9]{1,20}$'),
	merchant_key          text check (merchant_key ~ '^[A-Za-z0-9]{1,64}$'),
	-- vault.secrets (id): no foreign key into Vault's own schema, which the API never sees
	passphrase_secret_id  uuid unique,
	is_default            boolean not null default false,
	-- When the details last passed Check (a signed call to the provider; step 3). Live needs it.
	checked_at            timestamptz,
	created_at            timestamptz not null default now(),
	created_by            uuid references auth.users (id) on delete set null,
	updated_at            timestamptz not null default now(),
	updated_by            uuid references auth.users (id) on delete set null,

	constraint tbl_payment_connections_details_for_state check (
		state = 'not_connected'
		or (merchant_id is not null and merchant_key is not null and passphrase_secret_id is not null)
	),
	constraint tbl_payment_connections_checked_for_live check (state <> 'live' or checked_at is not null)
);

comment on table public.tbl_payment_connections is
	'Payments (20261210122346): a venue''s payment accounts, one its default. The passphrase is in Vault (passphrase_secret_id). Read and written only through the tdc_ payment account functions.';

-- One default per venue.
create unique index tbl_payment_connections_one_default on public.tbl_payment_connections (venue_id) where is_default;
create index tbl_payment_connections_venue_idx on public.tbl_payment_connections (venue_id, created_at);

alter table public.tbl_payment_connections enable row level security;
-- No policies: every read and write goes through the functions below.
revoke all on public.tbl_payment_connections from anon, authenticated;
grant select on public.tbl_payment_connections to service_role;

-- The Dive Club starts with one account, its default (the design's §4).
insert into public.tbl_payment_connections (venue_id, name, is_default)
select id, 'The Dive Club', true from public.tbl_venues where slug = 'the-dive-club';

-- ─── 2. Who may manage a venue's accounts: the one place (CLAUDE.md §5, idea 4) ───
-- The site owner, for now (the design's Stage 1). The venue is asked already, so Stage 5 widens this
-- function alone. Never null.
create function private.tdc_can_manage_payments(p_venue_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select p_venue_id is not null and coalesce(private.tdc_is_site_owner(), false);
$$;

revoke execute on function private.tdc_can_manage_payments(uuid) from public, anon, authenticated;

-- An account as the card sees it: the passphrase only as whether one is saved.
create function private.tdc_payment_account_json(p_row public.tbl_payment_connections)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'id',               p_row.id,
		'venue_id',         p_row.venue_id,
		'name',             p_row.name,
		'provider',         p_row.provider,
		'mode',             p_row.mode,
		'state',            p_row.state,
		'merchant_id',      p_row.merchant_id,
		'merchant_key',     p_row.merchant_key,
		'passphrase_saved', p_row.passphrase_secret_id is not null,
		'is_default',       p_row.is_default,
		'checked_at',       p_row.checked_at,
		'updated_at',       p_row.updated_at
	);
$$;

revoke execute on function private.tdc_payment_account_json(public.tbl_payment_connections) from public, anon, authenticated;

-- The account, locked, if the caller may manage its venue's payments; a plain refusal otherwise.
create function private.tdc_payment_account_for_change(p_account_id uuid)
returns public.tbl_payment_connections
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_row public.tbl_payment_connections%rowtype;
begin
	if auth.uid() is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	select * into v_row from public.tbl_payment_connections where id = p_account_id for update;
	if v_row.id is null then
		raise exception 'TDC (Error): that payment account isn''t recognised.';
	end if;
	if not private.tdc_can_manage_payments(v_row.venue_id) then
		raise exception 'Only the site owner can manage payment accounts, for now.';
	end if;
	return v_row;
end;
$$;

revoke execute on function private.tdc_payment_account_for_change(uuid) from public, anon, authenticated;

-- ─── 3. The card: a venue's accounts ───
-- { may_manage, accounts }. Somebody who may not manage them is told so, with no accounts, rather
-- than refused, so a page can ask without first working out who may.
create function public.tdc_payment_accounts(p_venue_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
	if auth.uid() is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	if not private.tdc_can_manage_payments(p_venue_id) then
		return jsonb_build_object('may_manage', false, 'accounts', '[]'::jsonb);
	end if;
	return jsonb_build_object(
		'may_manage', true,
		'accounts', coalesce((
			select jsonb_agg(private.tdc_payment_account_json(c) order by c.is_default desc, c.created_at)
			from public.tbl_payment_connections c
			where c.venue_id = p_venue_id
		), '[]'::jsonb)
	);
end;
$$;

-- ─── 4. The card: an account's details (Save) ───
-- p_account_id null adds an account to p_venue_id (its first is its default); otherwise p_venue_id is
-- ignored and the account's venue stands. A blank merchant ID or key clears it, which a connected
-- account refuses (its state needs them). p_make_default makes it the venue's default; the default
-- is changed only by making another the default, so a venue with accounts always has one.
create function public.tdc_save_payment_account(
	p_account_id    uuid,
	p_venue_id      uuid,
	p_name          text,
	p_mode          text,
	p_merchant_id   text,
	p_merchant_key  text,
	p_make_default  boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_old    public.tbl_payment_connections%rowtype;
	v_row    public.tbl_payment_connections%rowtype;
	v_name   text := btrim(coalesce(p_name, ''));
	v_id     text := nullif(regexp_replace(coalesce(p_merchant_id, ''), '\s', '', 'g'), '');
	v_key    text := nullif(btrim(coalesce(p_merchant_key, '')), '');
	v_first  boolean;
	v_moved  boolean;
begin
	if auth.uid() is null then
		raise exception 'TDC (Error): not signed in.';
	end if;
	if v_name = '' or char_length(v_name) > 60 then
		raise exception 'Please give the account a name, 60 characters at most.';
	end if;
	if p_mode is null or p_mode not in ('sandbox', 'live') then
		raise exception 'Please choose Sandbox or Live.';
	end if;
	if v_id is not null and v_id !~ '^[0-9]{1,20}$' then
		raise exception 'The merchant ID is digits only, as PayFast shows it.';
	end if;
	if v_key is not null and v_key !~ '^[A-Za-z0-9]{1,64}$' then
		raise exception 'The merchant key is letters and digits only, as PayFast shows it.';
	end if;

	if p_account_id is null then
		if not exists (select 1 from public.tbl_venues where id = p_venue_id) then
			raise exception 'TDC (Error): that venue isn''t recognised.';
		end if;
		if not private.tdc_can_manage_payments(p_venue_id) then
			raise exception 'Only the site owner can manage payment accounts, for now.';
		end if;
		-- One at a time per venue, so two first accounts can't both become the default.
		perform pg_advisory_xact_lock(hashtextextended('payment_accounts:' || p_venue_id::text, 0));
		v_first := not exists (select 1 from public.tbl_payment_connections where venue_id = p_venue_id);
		if not v_first and coalesce(p_make_default, false) then
			update public.tbl_payment_connections set is_default = false where venue_id = p_venue_id and is_default;
		end if;
		insert into public.tbl_payment_connections
			(venue_id, name, mode, merchant_id, merchant_key, is_default, created_by, updated_by)
		values
			(p_venue_id, v_name, p_mode, v_id, v_key, v_first or coalesce(p_make_default, false), auth.uid(), auth.uid())
		returning * into v_row;
		return private.tdc_payment_account_json(v_row);
	end if;

	v_old := private.tdc_payment_account_for_change(p_account_id);
	if v_old.state <> 'not_connected' and (v_id is null or v_key is null) then
		raise exception 'A connected account needs its merchant ID and key. Set it to Not connected first to clear them.';
	end if;

	-- Different details are not the ones Check passed (step 3)
	v_moved := v_id is distinct from v_old.merchant_id or v_key is distinct from v_old.merchant_key or p_mode <> v_old.mode;

	if coalesce(p_make_default, false) and not v_old.is_default then
		perform pg_advisory_xact_lock(hashtextextended('payment_accounts:' || v_old.venue_id::text, 0));
		update public.tbl_payment_connections set is_default = false where venue_id = v_old.venue_id and is_default;
	end if;

	update public.tbl_payment_connections
	set name         = v_name,
		mode         = p_mode,
		merchant_id  = v_id,
		merchant_key = v_key,
		is_default   = is_default or coalesce(p_make_default, false),
		checked_at   = case when v_moved then null else checked_at end,
		state        = case when v_moved and state = 'live' then 'testing' else state end,
		updated_at   = now(),
		updated_by   = auth.uid()
	where id = v_old.id
	returning * into v_row;

	return private.tdc_payment_account_json(v_row);
end;
$$;

-- ─── 5. The card: the passphrase, into Vault ───
-- Never returned, never readable through the API. A new one clears the last Check and takes a live
-- account back to testing.
create function public.tdc_set_payment_passphrase(p_account_id uuid, p_passphrase text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_old       public.tbl_payment_connections%rowtype := private.tdc_payment_account_for_change(p_account_id);
	v_secret_id uuid := v_old.passphrase_secret_id;
	v_row       public.tbl_payment_connections%rowtype;
begin
	if p_passphrase is null or p_passphrase = '' or char_length(p_passphrase) > 100 then
		raise exception 'Please paste the passphrase, as PayFast shows it.';
	end if;
	if p_passphrase <> btrim(p_passphrase) or p_passphrase ~ '[[:cntrl:]]' then
		raise exception 'The passphrase has a space or a line break at an end, or a character PayFast doesn''t use. Please paste it again.';
	end if;

	if v_secret_id is null then
		v_secret_id := vault.create_secret(p_passphrase, 'payments:' || v_old.id::text, 'The passphrase of payment account ' || v_old.id::text || ' (tbl_payment_connections).');
	else
		perform vault.update_secret(v_secret_id, p_passphrase);
	end if;

	update public.tbl_payment_connections
	set passphrase_secret_id = v_secret_id,
		checked_at = null,
		state      = case when state = 'live' then 'testing' else state end,
		updated_at = now(),
		updated_by = auth.uid()
	where id = v_old.id
	returning * into v_row;

	return private.tdc_payment_account_json(v_row);
end;
$$;

-- ─── 6. The card: the state ───
create function public.tdc_set_payment_state(p_account_id uuid, p_state text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_old public.tbl_payment_connections%rowtype := private.tdc_payment_account_for_change(p_account_id);
	v_row public.tbl_payment_connections%rowtype;
begin
	if p_state is null or p_state not in ('not_connected', 'testing', 'live', 'paused') then
		raise exception 'TDC (Error): unknown payment account state.';
	end if;
	if p_state <> 'not_connected' and (v_old.merchant_id is null or v_old.merchant_key is null or v_old.passphrase_secret_id is null) then
		raise exception 'Fill in the merchant ID, key and passphrase first.';
	end if;
	if p_state = 'live' and v_old.checked_at is null then
		raise exception 'Check the details with PayFast first. Live is offered once they pass.';
	end if;

	update public.tbl_payment_connections
	set state = p_state, updated_at = now(), updated_by = auth.uid()
	where id = v_old.id
	returning * into v_row;

	return private.tdc_payment_account_json(v_row);
end;
$$;

-- ─── 7. The payments edge function alone: an account with its passphrase ───
-- In public because the edge function calls it over the API; locked down by its grant instead
-- (service_role only), as tdc_claim_pushes is (docs/systems/notifications.md). Null for an
-- unknown account.
create function public.tdc_payments_account_secret(p_account_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select jsonb_build_object(
		'id',           c.id,
		'venue_id',     c.venue_id,
		'name',         c.name,
		'provider',     c.provider,
		'mode',         c.mode,
		'state',        c.state,
		'merchant_id',  c.merchant_id,
		'merchant_key', c.merchant_key,
		'passphrase',   (select s.decrypted_secret from vault.decrypted_secrets s where s.id = c.passphrase_secret_id)
	)
	from public.tbl_payment_connections c
	where c.id = p_account_id;
$$;

-- ─── Who can call these ───
revoke execute on function public.tdc_payment_accounts(uuid)                                      from public, anon;
revoke execute on function public.tdc_save_payment_account(uuid, uuid, text, text, text, text, boolean) from public, anon;
revoke execute on function public.tdc_set_payment_passphrase(uuid, text)                          from public, anon;
revoke execute on function public.tdc_set_payment_state(uuid, text)                               from public, anon;
revoke execute on function public.tdc_payments_account_secret(uuid)                               from public, anon, authenticated;

grant execute on function public.tdc_payment_accounts(uuid)                                      to authenticated;
grant execute on function public.tdc_save_payment_account(uuid, uuid, text, text, text, text, boolean) to authenticated;
grant execute on function public.tdc_set_payment_passphrase(uuid, text)                          to authenticated;
grant execute on function public.tdc_set_payment_state(uuid, text)                               to authenticated;
grant execute on function public.tdc_payments_account_secret(uuid)                               to service_role;

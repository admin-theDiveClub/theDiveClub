-- Any number may be interested; only the confirmed take a place (migration
-- interested_take_no_place, UV 8 Dec, ui-list 193, STATUS TP3).
--   a player puts themselves down as interested past the maximum
--   confirming is refused once every place is confirmed, except for a player
--     already confirmed
--   the director adds anybody to Interested, and to Confirmed while there is
--     a place; a move onto Confirmed, or Paid confirming them, the same
--   pasted walk-ins go onto Interested past the maximum; onto Confirmed they
--     are skipped as full, as before
--   the venue page counts every entrant not withdrawn, as before (its
--     confirmed count taken back out, 20261210151652)
begin;
\ir _helpers.psql
select plan(23);

select tests.create_user('Ip Dee') as dee \gset
select tests.create_user('Ip Ann') as ann \gset
select tests.create_user('Ip Bob') as bob \gset
select tests.create_user('Ip Cat') as cat \gset
select tests.create_user('Ip Dan') as dan \gset
select tests.create_user('Ip Eve') as eve \gset

insert into public.tbl_venues (name, slug) values ('Ip Club', 'ip-club') returning id as club \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'club', :'dee', 'admin');

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Ip Cup', tests.rules(), p_max_entrants => 2,
	p_entry_mode => 'self_confirm', p_is_listed => true) as t \gset
select public.tdc_update_tournament(:'t', p_status => 'open');
select public.tdc_set_tournament_venues(:'t', array[:'club']::uuid[]);

-- 1. Interested past the maximum.
select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t');
select tests.sign_in(:'bob');
select public.tdc_enter_tournament(:'t');
select tests.sign_in(:'cat');
select public.tdc_enter_tournament(:'t');
select is((select count(*)::integer from public.tbl_tournament_entrants where tournament_id = :'t' and status = 'interested'), 3,
	'three put themselves down as interested in a tournament of two places');

-- 2. Confirming, up to the maximum.
select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t', 'confirmed');
select tests.sign_in(:'bob');
select public.tdc_enter_tournament(:'t', 'confirmed');
select tests.sign_in(:'cat');
select throws_ok(format($$ select public.tdc_enter_tournament(%L, 'confirmed') $$, :'t'),
	'This tournament is full (2 of 2). You can still put yourself down as interested.',
	'confirming is refused once every place is confirmed');
select is((select status from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = tests.player_of(:'cat')), 'interested',
	'and the refused player is still interested');
select tests.sign_in(:'ann');
select lives_ok(format($$ select public.tdc_enter_tournament(%L, 'confirmed') $$, :'t'),
	'a player already confirmed is not counted against themselves');
select lives_ok(format($$ select public.tdc_enter_tournament(%L) $$, :'t'),
	'pressing I''m interested again is not refused either');
select is((select status from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = tests.player_of(:'ann')), 'confirmed',
	'and does not lower them');

-- 3. Withdrawing and coming back as interested, while it is full.
select tests.sign_in(:'cat');
select public.tdc_withdraw_from_tournament(:'t');
select lives_ok(format($$ select public.tdc_enter_tournament(%L) $$, :'t'),
	'coming back as interested is never refused as full');

-- 4. The director adding an account.
select tests.sign_in(:'dee');
select lives_ok(format($$ select public.tdc_add_entrant(%L, %L, 'interested') $$, :'t', tests.player_of(:'dan')),
	'the director adds anybody to Interested while it is full');
select throws_ok(format($$ select public.tdc_add_entrant(%L, %L, 'confirmed') $$, :'t', tests.player_of(:'eve')),
	'This tournament is full (2 of 2 confirmed). Add them to Interested, or raise the maximum.',
	'adding to Confirmed is refused once every place is confirmed');
select lives_ok(format($$ select public.tdc_add_entrant(%L, %L, 'confirmed') $$, :'t', tests.player_of(:'ann')),
	'adding somebody already confirmed is not refused');

-- 5. Moving an entry onto Confirmed.
select id as e_cat from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = tests.player_of(:'cat') \gset
select id as e_ann from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = tests.player_of(:'ann') \gset
select id as e_bob from public.tbl_tournament_entrants where tournament_id = :'t' and player_id = tests.player_of(:'bob') \gset
select throws_ok(format($$ select public.tdc_set_entrant(%L, p_status => 'confirmed') $$, :'e_cat'),
	'This tournament is full (2 of 2 confirmed). Raise the maximum, or move somebody off Confirmed first.',
	'a move onto Confirmed is refused once every place is confirmed');
select public.tdc_update_tournament(:'t', p_paid_confirms => true);
select throws_ok(format($$ select public.tdc_set_entrant(%L, p_paid => true) $$, :'e_cat'),
	'This tournament is full (2 of 2 confirmed). Raise the maximum, or move somebody off Confirmed first.',
	'so is Paid, where Paid confirms');
select lives_ok(format($$ select public.tdc_set_entrant(%L, p_status => 'interested', p_paid => true) $$, :'e_cat'),
	'Paid with the entry''s own status moves nobody, and is not refused');
select lives_ok(format($$ select public.tdc_set_entrant(%L, p_status => 'confirmed', p_paid => true) $$, :'e_ann'),
	'a confirmed entry kept on Confirmed is not refused');
select public.tdc_set_entrant(:'e_bob', p_status => 'interested');
select lives_ok(format($$ select public.tdc_set_entrant(%L, p_status => 'confirmed') $$, :'e_cat'),
	'once a place is free, the move goes through');
select is((select string_agg(status, '|' order by status) from public.tbl_tournament_entrants
	where tournament_id = :'t' and player_id in (tests.player_of(:'ann'), tests.player_of(:'bob'), tests.player_of(:'cat'))),
	'confirmed|confirmed|interested', 'Ann and Cat confirmed, Bob interested');

-- 6. Pasted walk-ins.
select is((select string_agg(coalesce(skipped, 'added'), '|' order by name)
	from public.tdc_add_walk_in_entrants(:'t', '{Wa,Wb}', 'interested')), 'added|added',
	'pasted walk-ins go onto Interested while it is full');
select is((select count(*)::integer from public.tbl_tournament_entrants e join public.tbl_players p on p.id = e.player_id
	where e.tournament_id = :'t' and p.display_name in ('Wa', 'Wb') and e.status = 'interested'), 2,
	'and are on Interested');
select is((select skipped from public.tdc_add_walk_in_entrants(:'t', '{Wc}')), 'the tournament is full',
	'onto Confirmed (no status said) they are skipped as full, as before');
select throws_ok(format($$ select * from public.tdc_add_walk_in_entrants(%L, '{Wd}', 'withdrawn') $$, :'t'),
	'TDC (Error): walk-ins are added as interested or confirmed.', 'no other status');

-- 7. The venue page.
select tests.sign_out();
select is(public.tdc_venue_competitions(:'club') -> 'tournaments' -> 0 ->> 'entrants', '6',
	'the venue page counts every entrant not withdrawn, past the maximum');
select is(public.tdc_venue_competitions(:'club') -> 'tournaments' -> 0 -> 'confirmed', null,
	'and no confirmed count of its own (20261210151652)');

-- 8. Nothing past the maximum on Confirmed.
select is((select count(*)::integer from public.tbl_tournament_entrants where tournament_id = :'t' and status = 'confirmed'), 2,
	'Confirmed never passed the maximum');

select * from finish();
rollback;

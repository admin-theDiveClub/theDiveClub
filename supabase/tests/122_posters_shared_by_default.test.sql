-- A tournament's poster is shared by default (migration 20261128153158).
--
-- UV, 28 Nov: "tournament posters should be shared by default and only
-- hidden when marked by TD as hidden". Every tournament has its poster from
-- the moment it is created, shared; the TD hides it and can share it again.
begin;
\ir _helpers.psql
select plan(10);

select tests.create_user('Psd Dee') as dee \gset
select tests.create_user('Psd Ann') as ann \gset

select tests.sign_in(:'dee');
select public.tdc_create_tournament('Psd Night', tests.rules()) as t \gset
select tests.sign_out();

select is((select count(*)::integer from public.tbl_tournament_posters where tournament_id = :'t'), 1,
	'a new tournament has its poster at once');
select is((select is_public from public.tbl_tournament_posters where tournament_id = :'t'), true,
	'shared');

-- A stranger and a player can open it without anybody pressing a button.
select tests.sign_in_anon();
select is((select count(*)::integer from public.tdc_tournament_poster(:'t')), 1, 'a stranger can open it');
select is((select snapshot ->> 'name' from public.tdc_tournament_poster(:'t')), 'Psd Night', 'and it is the live poster');
select tests.sign_out();
select tests.sign_in(:'ann');
select is((select count(*)::integer from public.tdc_tournament_poster(:'t')), 1, 'so can a player');
select tests.sign_out();

-- Hidden by the TD: only the people running it.
select tests.sign_in(:'dee');
select public.tdc_unpublish_poster(:'t');
select is((select is_public from public.tdc_tournament_poster(:'t')), false, 'hidden, the TD still sees it');
select tests.sign_out();
select tests.sign_in(:'ann');
select is((select count(*)::integer from public.tdc_tournament_poster(:'t')), 0, 'the player does not');
select tests.sign_out();

-- Shared again.
select tests.sign_in(:'dee');
select public.tdc_publish_poster(:'t', true, true, true);
select tests.sign_out();
select tests.sign_in_anon();
select is((select count(*)::integer from public.tdc_tournament_poster(:'t')), 1, 'shared again, a stranger can open it');
select tests.sign_out();

-- The next night copies a hidden poster as hidden: the TD's choice carries.
select tests.sign_in(:'dee');
select public.tdc_unpublish_poster(:'t');
select public.tdc_set_tournament_recurring(:'t', true);
select public.tdc_next_tournament(:'t', now() + interval '7 days') as t2 \gset
select is((select is_public from public.tdc_tournament_poster(:'t2')), false,
	'the next night of a hidden poster stays hidden');
select tests.sign_out();

-- What makes the poster row (since stage 3, row 5, the tournament's write
-- helper) cannot be called through the API.
select is(has_function_privilege('authenticated', 'private.tdc_put_tournament(public.tbl_tournaments)', 'execute'), false,
	'what makes it is not callable by a signed-in user');

select * from finish();
rollback;

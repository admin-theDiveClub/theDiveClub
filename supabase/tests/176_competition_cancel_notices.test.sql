-- PM10 (migration 20261212074050_competition_cancel_notices; DECISIONS 11 Dec, "Cancelling a
-- tournament: a button asking its name, Uncancel, everyone told").
--   Cancelled: everyone on the Co-ordinators card told once, with what went back (or that nothing
--   was paid), whoever pressed it included; the list's others told it is cancelled
--   Uncancelled: everyone on the list told it is back on, the refunded that they can pay again; not
--   one who withdrew, nor whoever pressed it
begin;
\ir _helpers.psql
select plan(29);

select tests.create_user('PM10 Owner') as owner \gset
select tests.create_user('PM10 Director') as dir \gset
select tests.create_user('PM10 Referee') as ref \gset
select tests.create_user('PM10 Ann') as ann \gset
select tests.create_user('PM10 Bob') as bob \gset
select tests.create_user('PM10 Cyril') as cy \gset
select tests.create_user('PM10 Dee') as dee \gset
select tests.create_user('PM10 Eve') as eve \gset
select tests.player_of(:'dir') as pdir, tests.player_of(:'ref') as pref, tests.player_of(:'ann') as pann,
	tests.player_of(:'bob') as pbob, tests.player_of(:'cy') as pcy, tests.player_of(:'dee') as pdee, tests.player_of(:'eve') as peve \gset

select id as dc from public.tbl_venues where slug = 'the-dive-club' \gset
insert into public.tbl_venue_staff (venue_id, user_id, role) values (:'dc', :'owner', 'owner');
select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 200, 'Test credits', 'pm10-ann-200') \gset ignored_
select public.tdc_staff_adjust_credits(:'dc', :'pbob', 200, 'Test credits', 'pm10-bob-200') \gset ignored_

-- The tournament: the director on its list too; a referee who is also a director (told once); Ann
-- and Bob in, Cyril withdrawn, Dee and Eve a pair
select tests.sign_in(:'dir');
select public.tdc_create_tournament('PM10 Cup', tests.rules(), p_entry_fee_credits => 50, p_entry_mode => 'interested') as t \gset
select public.tdc_add_competition_role(:'t', :'pref', 'referee') \gset ignored_
select public.tdc_add_competition_role(:'t', :'pref', 'director') \gset ignored_
select tests.sign_out();
insert into public.tbl_competition_venues (competition_id, venue_id, position) values (:'t', :'dc', 1);
select tests.sign_in(:'dir');
select public.tdc_set_competition_payments(:'t', true) \gset ignored_
select public.tdc_enter_tournament(:'t') \gset ignored_
select tests.sign_in(:'bob');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as bob_entry \gset
select tests.sign_in(:'cy');
select public.tdc_enter_tournament(:'t') \gset ignored_
select tests.sign_out();
update public.tbl_entries e set status = 'withdrawn' from public.tbl_entities en
where en.id = e.entity_id and e.competition_id = :'t' and en.solo_player_id = :'pcy';
insert into public.tbl_entities (kind, competition_id) values ('pair', :'t') returning id as pair \gset
insert into public.tbl_members (player_id, entity_id, competition_id, seat, status)
values (:'pdee', :'pair', :'t', 1, 'active'), (:'peve', :'pair', :'t', 2, 'withdrawn');
-- (no tournament takes pairs yet, STATUS TP2: the old tables' copy of entries can't hold one)
alter table public.tbl_entries disable trigger tbl_entries_a_mirror_back;
insert into public.tbl_entries (competition_id, entity_id, status) values (:'t', :'pair', 'confirmed');
alter table public.tbl_entries enable trigger tbl_entries_a_mirror_back;
select tests.sign_in(:'ann');
select public.tdc_enter_tournament(:'t') \gset ignored_
select (public.tdc_my_entry_payment(:'t'))->'entry'->>'id' as ann_entry \gset
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_out();

-- What a player was told since the last look: "title | words", in order; then forgotten
create function pg_temp.told(p_player uuid) returns text language sql as $$
	select coalesce(string_agg(title || ' | ' || body, ' ; ' order by created_at), 'nothing')
	from public.tbl_notifications where player_id = p_player and kind in ('tournament_cancelled', 'tournament_back_on');
$$;

-- 1. Cancelled with Ann's payment made
delete from public.tbl_notifications;
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is(pg_temp.told(:'pdir'), 'PM10 Cup cancelled | 1 payment, 50 credits, back to players', 'the director who cancelled it is told, once, with the counts');
select is(pg_temp.told(:'pref'), 'PM10 Cup cancelled | 1 payment, 50 credits, back to players', 'a co-ordinator with two roles is told once');
select is(pg_temp.told(:'pann'), 'nothing', 'Ann, refunded, is not told twice');
select is((select title from public.tbl_notifications where player_id = :'pann' and kind = 'entry_refunded'), '50 credits back for PM10 Cup', 'she has her refund''s notice');
select is(pg_temp.told(:'pbob'), 'PM10 Cup cancelled | You were on its list.', 'Bob, nothing paid, is told it is cancelled');
select is(pg_temp.told(:'pdee'), 'PM10 Cup cancelled | You were on its list.', 'a pair''s player is told');
select is(pg_temp.told(:'peve'), 'nothing', 'one who withdrew from the pair is not');
select is(pg_temp.told(:'pcy'), 'nothing', 'Cyril, withdrawn, is not told');
select is((select distinct category || ' ' || link from public.tbl_notifications where kind = 'tournament_cancelled'),
	'tournament /competition/?c=' || :'t', 'under Tournaments, opening its page');

-- 2. Cancelled while cancelled: nobody is told again
delete from public.tbl_notifications;
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is((select count(*)::int from public.tbl_notifications), 0, 'cancelled while cancelled: nobody told');

-- 3. Uncancelled: Automatic
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_auto_status => true);
select tests.sign_out();
select is(private.tdc_tournament_status(:'t'), 'open', 'uncancelled, it reads from where it stands');
select is(pg_temp.told(:'pann'), 'PM10 Cup is back on | It is no longer cancelled, and you are still on the list. Your payment went back to your credits, so you can pay again on its page.',
	'Ann is told it is back on, and that she can pay again');
select is(pg_temp.told(:'pbob'), 'PM10 Cup is back on | It is no longer cancelled, and you are still on the list.', 'Bob is told it is back on');
select is(pg_temp.told(:'pdee'), 'PM10 Cup is back on | It is no longer cancelled, and you are still on the list.', 'the pair''s player too');
select is(pg_temp.told(:'pcy'), 'nothing', 'Cyril, withdrawn, is not told');
select is(pg_temp.told(:'pdir'), 'nothing', 'the director on the list, who pressed it, is not told');
select is(pg_temp.told(:'pref'), 'nothing', 'a co-ordinator not on the list is not told');

-- 4. A second cancel tells again: nothing paid this time, by the other director
delete from public.tbl_notifications;
select tests.sign_in(:'ref');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is(pg_temp.told(:'pref'), 'PM10 Cup cancelled | Nothing was paid on the site, so nothing goes back.', 'the second cancel tells who pressed it, nothing paid');
select is(pg_temp.told(:'pdir'), 'PM10 Cup cancelled | Nothing was paid on the site, so nothing goes back.', 'and the other director, on the list too, once');
select is(pg_temp.told(:'pann'), 'PM10 Cup cancelled | You were on its list.', 'Ann, who had not paid again, is told it is cancelled');

-- 5. Uncancelled by a status set by hand counts as uncancelling
delete from public.tbl_notifications;
select tests.sign_in(:'ref');
select public.tdc_update_tournament(:'t', p_status => 'open');
select tests.sign_out();
select is(pg_temp.told(:'pbob'), 'PM10 Cup is back on | It is no longer cancelled, and you are still on the list.', 'set to Open by hand: the list is told');
select is(pg_temp.told(:'pdir'), 'PM10 Cup is back on | It is no longer cancelled, and you are still on the list.', 'the director on the list is told when another uncancels it');

-- 6. Two payments, and Ann paid again before the cancel after
select tests.sign_in(:'ann');
select public.tdc_pay_with_credits('entry', :'ann_entry') \gset ignored_
select tests.sign_in(:'bob');
select public.tdc_pay_with_credits('entry', :'bob_entry') \gset ignored_
select tests.sign_out();
delete from public.tbl_notifications;
select tests.sign_in(:'owner');
select public.tdc_staff_adjust_credits(:'dc', :'pann', 1, 'Test credits', 'pm10-ann-1') \gset ignored_
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
select is(pg_temp.told(:'pdir'), 'PM10 Cup cancelled | 2 payments, 100 credits, back to players', 'two payments, counted together');
select is(pg_temp.told(:'pbob'), 'nothing', 'Bob, refunded now, has the refund''s notice alone');

-- 7. Paid by hand since: told it is back on, not to pay again
update public.tbl_entries set paid_at = now() where id = :'bob_entry';
delete from public.tbl_notifications;
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_auto_status => true);
select tests.sign_out();
select is(pg_temp.told(:'pbob'), 'PM10 Cup is back on | It is no longer cancelled, and you are still on the list.', 'Bob, marked paid meanwhile, is not told to pay again');
select ok(pg_temp.told(:'pann') like '%you can pay again on its page.', 'Ann is');

-- 8. Cancelled, then set to Finished: not back on, nobody told
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'cancelled');
select tests.sign_out();
delete from public.tbl_notifications;
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'complete');
select tests.sign_out();
select is((select count(*)::int from public.tbl_notifications), 0, 'to Finished: nobody is told');

-- 9. Other changes of status tell nobody; nor can the notices' functions be called from outside
select tests.sign_in(:'dir');
select public.tdc_update_tournament(:'t', p_status => 'open');
select tests.sign_out();
select is((select count(*)::int from public.tbl_notifications where kind in ('tournament_cancelled', 'tournament_back_on')), 0, 'Finished to Open: nobody is told');
select ok(not has_function_privilege('authenticated', 'private.tdc_tournament_list_players(uuid)', 'execute')
	and not has_function_privilege('authenticated', 'private.tdc_competition_uncancelled()', 'execute'), 'the new functions are not anyone''s to call');

select * from finish();
rollback;

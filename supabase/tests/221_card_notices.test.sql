-- notify-card's two database functions (B7, FA9, FA16, FA25): tdc_card_notice_check,
-- asked as the caller, and tdc_card_notices, the service key's writer.
begin;
\ir _helpers.psql
select plan(35);

select tests.create_user('Notice Alice') as alice \gset
select tests.create_user('Notice Bob') as bob \gset
select tests.create_user('Notice Carol') as carol \gset
select tests.create_user('Notice Director') as td \gset
select tests.player_of(:'alice') as alice_p \gset
select tests.player_of(:'bob') as bob_p \gset
select tests.player_of(:'td') as td_p \gset

select tests.make_tournament('Notice Open', tests.rules()) as t \gset
insert into public.tbl_competition_roles (tournament_id, competition_id, player_id, role) values
	(:'t', :'t', :'td_p', 'director');

select tests.sign_in(:'alice');
select public.tdc_create_match(:'bob_p', tests.rules()) as m \gset
select public.tdc_create_match(:'bob_p', tests.rules()) as m_dw \gset
select public.tdc_create_match(:'bob_p', tests.rules()) as m_td \gset
select tests.sign_out();
select tests.put_on_draw(:'t', 1, :'m_dw');
select tests.put_on_draw(:'t', 2, :'m_td');
update public.tbl_competitions set status = 'in_progress', status_manual = true where id = :'t';

select tests.sign_in(:'alice');
select public.tdc_record_frame(x.id, n, '{"winner_side": "home", "result_event": "win"}')
from (values (:'m'::uuid), (:'m_dw'::uuid), (:'m_td'::uuid)) x(id) cross join generate_series(1, 2) n;

-- ─── Who may ask ───

select is(public.tdc_card_notice_check(:'m', 'opponent_added')->>'ok', 'true', 'the maker may tell of a match they made');
select tests.sign_in(:'bob');
select is(public.tdc_card_notice_check(:'m', 'opponent_added')->>'ok', 'false', 'somebody else may not');
select is(public.tdc_card_notice_check(:'m', 'submitted')->>'ok', 'false', 'nothing submitted: nothing to tell');

select tests.sign_in(:'alice');
select public.tdc_submit_card(:'m');
select public.tdc_card_notice_check(:'m', 'submitted') as g \gset
select is((:'g'::jsonb)->>'ok', 'true', 'her own submission: yes');
select is((:'g'::jsonb)->'card'->>'state', 'awaiting', 'the card says it waits on Bob');
select is((:'g'::jsonb)->>'home_score', '2', 'the score is counted');
select is(((:'g'::jsonb)->>'me')::uuid, :'alice_p'::uuid, 'and says who she is');
select tests.sign_in(:'bob');
select is(public.tdc_card_notice_check(:'m', 'submitted')->>'ok', 'false', 'Bob did not submit it');
select is(public.tdc_card_notice_check(:'m', 'agreed')->>'ok', 'false', 'nor agree it, yet');
select public.tdc_answer_card(:'m', false, 'Frame two was mine');
select public.tdc_card_notice_check(:'m', 'disputed') as g \gset
select is((:'g'::jsonb)->>'ok', 'true', 'his dispute: yes');
select is((:'g'::jsonb)->>'note', 'Frame two was mine', 'with its reason');

select tests.sign_in(:'carol');
select is(public.tdc_card_notice_check(:'m', 'time_set')->>'ok', 'false', 'a stranger cannot tell of a time');
select tests.sign_in(:'alice');
select is(public.tdc_card_notice_check(:'m', 'time_set')->>'ok', 'true', 'a player in a social match can');

-- FA16: the director, not playing
select tests.sign_in(:'td');
select is(public.tdc_card_notice_check(:'m_td', 'time_set')->>'ok', 'true', 'the director may tell of a time they set');
select tests.sign_in(:'alice');
select is(public.tdc_card_notice_check(:'m_td', 'time_set')->>'ok', 'false', 'in a tournament the time is not the player''s');
select tests.sign_in(:'td');
select public.tdc_submit_card(:'m_td');
select public.tdc_card_notice_check(:'m_td', 'submitted') as g \gset
select is((:'g'::jsonb)->>'ok', 'true', 'FA25: the director submitting is heard');
select is((:'g'::jsonb)->'card'->>'published', 'true', 'and the card says it published');

-- FA25: a tournament's dispute window publishes on submission
select tests.sign_in(:'alice');
select public.tdc_submit_card(:'m_dw');
select public.tdc_card_notice_check(:'m_dw', 'submitted') as g \gset
select is((:'g'::jsonb)->'card'->>'published', 'true', 'a published submission says so');
select is((:'g'::jsonb)->'card'->>'can_object', 'true', 'and that it can be objected to');

-- Too old
select tests.sign_out();
update public.tbl_match_events set created_at = now() - interval '20 minutes' where match_id = :'m_dw';
select tests.sign_in(:'alice');
select is(public.tdc_card_notice_check(:'m_dw', 'submitted')->>'ok', 'false', 'a submission twenty minutes old is not news');

-- Deleted
select public.tdc_create_match(:'bob_p', tests.rules()) as m_del \gset
select public.tdc_delete_match(:'m_del');
select is(public.tdc_card_notice_check(:'m_del', 'deleted')->>'ok', 'true', 'whoever deleted it may tell');
select tests.sign_in(:'bob');
select is(public.tdc_card_notice_check(:'m_del', 'deleted')->>'ok', 'false', 'nobody else');

-- A team card: the sides one press signed for (BACKLOG §3 row 6). A social team
-- match needing no approval signs the other side in the same moment.
select tests.sign_in(:'alice');
select public.tdc_start_match(array[:'bob_p'::uuid, :'alice_p'], array[tests.player_of(:'carol'), :'td_p'], 'team',
	tests.rules() || '{"approval_mode":"none"}', null, null, 'Sharks', 'Jets') as m_team \gset
select public.tdc_record_frame(:'m_team', 1, '{"status":"complete","winner_side":"home","result_event":"win"}');
select public.tdc_submit_card(:'m_team', 'home');
select public.tdc_card_notice_check(:'m_team', 'submitted') as g \gset
select is((:'g'::jsonb)->>'ok', 'true', 'the captain who signed may tell');
select is((:'g'::jsonb)->'signed', '["away", "home"]'::jsonb, 'both sides, signed in one press');
select is(public.tdc_card_notice_check(:'m', 'submitted')->'signed', '[]'::jsonb, 'a singles card signs no side');

-- ─── The writer ───

select throws_ok(format($$ select public.tdc_card_notices(%L, 'card_submitted', %L, now(), false, '[]') $$, :'m', :'bob_p'),
	'42501', null, 'a player cannot write notices');

select tests.sign_out();
set local role service_role;
select is(public.tdc_card_notices(:'m', 'card_submitted', :'alice_p', now() - interval '1 minute', false,
	jsonb_build_array(jsonb_build_object('player_id', :'bob_p', 'title', 'Scorecard to check', 'body', 'Alice submitted 2 – 0.', 'link', '/match/?id=' || :'m'))),
	1, 'Bob is told');
select is(public.tdc_card_notices(:'m', 'card_submitted', :'alice_p', now() - interval '1 minute', false,
	jsonb_build_array(jsonb_build_object('player_id', :'bob_p', 'title', 'Scorecard to check', 'body', 'Other words', 'link', '/match/?id=' || :'m'))),
	0, 'a repeat of the same event writes nothing');
select is(public.tdc_card_notices(:'m', 'card_submitted', :'alice_p', now() + interval '1 second', false,
	jsonb_build_array(jsonb_build_object('player_id', :'bob_p', 'title', 'Scorecard to check', 'body', 'Alice submitted 2 – 1.', 'link', '/match/?id=' || :'m'))),
	1, 'a later submission is news');
select is(public.tdc_card_notices(:'m', 'card_submitted', :'alice_p', now() - interval '1 minute', false,
	jsonb_build_array(jsonb_build_object('player_id', :'alice_p', 'title', 'Scorecard to check', 'body', 'x', 'link', '/match/?id=' || :'m'))),
	0, 'nobody is told what they did themselves');
select is(public.tdc_card_notices(:'m', 'match_time', :'alice_p', now() - interval '10 minutes', true,
	jsonb_build_array(jsonb_build_object('player_id', :'bob_p', 'title', 'Match time set', 'body', 'Alice set the match for Tue.', 'link', '/match/?id=' || :'m'))),
	1, 'a time');
select is(public.tdc_card_notices(:'m', 'match_time', :'alice_p', now() - interval '10 minutes', true,
	jsonb_build_array(jsonb_build_object('player_id', :'bob_p', 'title', 'Match time set', 'body', 'Alice set the match for Wed.', 'link', '/match/?id=' || :'m'))),
	1, 'another time is news');
select is(public.tdc_card_notices(:'m', 'match_time', :'alice_p', now() - interval '10 minutes', true,
	jsonb_build_array(jsonb_build_object('player_id', :'alice_p', 'title', 'Match time set', 'body', 'Alice set the match for Wed.', 'link', '/match/?id=' || :'m'))),
	1, 'whoever set a time is told too (UV, 1 Jan)');
select is(public.tdc_card_notices(null, 'match_deleted', :'alice_p', now() - interval '1 minute', true,
	jsonb_build_array(jsonb_build_object('player_id', :'bob_p', 'title', 'Match deleted', 'body', 'Alice deleted a match.', 'link', '/matches/'))),
	1, 'a deleted match, with nothing to point at');
reset role;
select is((select category from public.tbl_notifications where player_id = :'bob_p' and kind = 'card_submitted' limit 1), 'match',
	'under the Matches switch (FA9)');

select * from finish();
rollback;

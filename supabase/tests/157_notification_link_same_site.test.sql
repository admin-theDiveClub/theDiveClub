-- A notification's link stays on the site (migration 20261208150211, audit
-- B3): one "/" first, then neither "/" nor "\", and no backslash, space or
-- control character anywhere. A browser reads "/\evil.example" as
-- "//evil.example", and drops a tab or a line break inside an address.
begin;
\ir _helpers.psql
select plan(11);

select tests.create_user('Link Ann') as ann \gset
select tests.player_of(:'ann') as pann \gset

create function tests.link_kept(p_player uuid, p_link text)
returns boolean
language plpgsql
as $$
begin
	insert into public.tbl_notifications (player_id, category, kind, title, link)
	values (p_player, 'match', 'test', 'A test', p_link);
	return true;
exception when check_violation then
	return false;
end;
$$;

select ok(tests.link_kept(:'pann', null), 'no link is kept');
select ok(tests.link_kept(:'pann', '/'), 'the home page is kept');
select ok(tests.link_kept(:'pann', '/match/?id=0b2c1c1e-5d1c-4a51-9a52-0d6d5a5c0f11&frame=3#card'), 'a page of the site with its query and its place is kept');
select ok(tests.link_kept(:'pann', '/competition/?c=abc&k=league'), 'a competition''s page is kept');

select ok(not tests.link_kept(:'pann', 'https://evil.example/'), 'another site is refused');
select ok(not tests.link_kept(:'pann', '//evil.example'), 'two slashes are refused, as before');
select ok(not tests.link_kept(:'pann', '/\evil.example'), 'a slash then a backslash is refused');
select ok(not tests.link_kept(:'pann', '/match/\..\evil'), 'a backslash anywhere is refused');
select ok(not tests.link_kept(:'pann', E'/\t/evil.example'), 'a tab, which a browser drops, is refused');
select ok(not tests.link_kept(:'pann', E'/\n/evil.example'), 'a line break is refused');
select ok(not tests.link_kept(:'pann', '/match/ ?id=1'), 'a space is refused');

select * from finish();
rollback;

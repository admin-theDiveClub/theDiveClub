-- What a demo asks of the database (docs/systems/foundations.md, "Demo mode"). It
-- runs in the browser, and what it does there is tools/demo-db/test.mjs; here:
--
--   outside a demo an id is any id; in one, the same at every run
--   every table's id comes from there
begin;
\ir _helpers.psql
select plan(5);

select ok(private.tdc_new_id() <> private.tdc_new_id() and private.tdc_new_id()::text !~ '^de3[0-9a-f]{5}-[0-9a-f]{4}-[0-9a-f]{4}-8000-', 'outside a demo an id is any id');
select set_config('tdc.demo', '7:0', true) as demo \gset
select private.tdc_new_id() as first \gset
select ok(:'first' ~ '^de3[0-9a-f]{5}-[0-9a-f]{4}-[0-9a-f]{4}-8000-', 'in one it is the demo''s');
select ok(private.tdc_new_id() <> :'first', 'the next is another');
select set_config('tdc.demo', '7:0', true) as demo \gset
select is(private.tdc_new_id(), :'first'::uuid, 'and the same act run again makes the same ones');
select set_config('tdc.demo', '', true) as demo \gset

select is((select string_agg(c.table_name || '.' || c.column_name, ', ') from information_schema.columns c
	where c.table_schema = 'public' and c.column_default like '%gen_random_uuid()%'), null, 'every table''s id comes from private.tdc_new_id, so a demo''s come out the same each time');

select * from finish();
rollback;

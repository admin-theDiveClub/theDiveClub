-- A demo no longer runs here (UV, 14 Dec; docs/design/demo-in-the-phone.md, step 6).
--
-- Every demo runs in the browser now, the switch on a real event with them, so the
-- function that ran one here and undid it goes (20261213160000), and what only it
-- and the phone's copy used: those are tools/demo-db/demo.sql's from now on, word
-- for word, and reach the phone from there.
--
-- What stays: private.tdc_new_id, every table's id; private.tdc_in_demo, which the
-- limit on events asks (20261214071500), both run by the phone's copy too; and
-- tdc_demo_copy, which reads a real event for a demo of it (20261214190000).
--
-- Push it once 20261214190000's pages are live: before them the switch on a real
-- event called tdc_demo.

drop function public.tdc_demo(jsonb, jsonb);
drop function public.tdc_demo_make(text, text, jsonb, text, uuid[], uuid[], text, text);
drop function private.tdc_demo_people(integer);
drop function private.tdc_demo_call(text, jsonb);
drop function private.tdc_demo_read(jsonb);
drop function private.tdc_demo_row(jsonb, text, text);
drop function private.tdc_demo_off(text);

comment on function private.tdc_in_demo() is
	'Whether this is the copy a demo runs on, in a browser: set there alone (public.tdc_demo_ask, tools/demo-db/demo.sql).';

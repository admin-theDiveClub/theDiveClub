-- Basil's Friday Super Comp of 27 Nov 2026: its draw put back (UV, 6 Dec: "I
-- just made a mistake on the tournament ... See if you can undo it please").
--
-- Third place was switched off on the tournament page's Format card on 6 Dec,
-- which clears a played draw (tdc_clear_draw): its 31 places deleted, its 16
-- played matches kept but taken off the draw (loose_round), and the draw no
-- longer making itself (auto_draw off). Its
-- entries were not touched (the same 3 confirmed, 32 interested and 2 withdrawn
-- as in the 3 Dec backup).
--
-- Put back from the backup of 3 Dec (private-data/backup-2026-12-03-stage3,
-- tbl_fixtures for stage dcee524d…): every place as it was, its id, its
-- entries, its match and its number. Putting a place back with its match links
-- the match again (private.tdc_tournament_match_link clears loose_round), and
-- the old table's copy follows (the mirror back). Third place and auto_draw on
-- again, as the backup has them (its draw had no third-place match then either).
-- Nothing else changes.
--
-- Does nothing where the tournament or its round is missing (the local copy)
-- or already has a draw; refuses, changing nothing, if any match or entry the
-- draw names is gone.

do $$
declare
	v_competition constant uuid := '4d0b23de-2304-4d7a-8715-b6f456d159a5';
	v_stage       constant uuid := 'dcee524d-a042-43e6-9625-18a5a39ecc8e';
	v_matches     constant uuid[] := array['5eddbd32-8eae-4916-8b98-d8fd71b83255', '56d9e075-0132-47de-9589-5a21976771d9', '0c0850fb-400c-40f6-b0d4-c398d39377d5', '1c2b580b-bb3a-4100-af47-10daf2a3c909', '4955b4ab-03a5-41a9-a166-24a0f985bdad', '5b602235-8b24-41e2-8f82-c6b04f680454', 'c124ec7d-45f1-41a8-82b1-13e874eacb86', '4e7c6896-eae2-47a8-a9fe-1d8495aa9b2c', 'b35f5e2e-8ad5-4863-b052-4adf4d16bad6', '645cdc1f-ccb8-4585-b66d-b570b5a8432f', '7904abe9-6112-4dfb-869a-ffcf6a1c9edc', '73cf3fea-f61a-4dae-9886-a0ec2f8e668c', '214a074d-0a6f-465f-ad30-6d02ca1f2ee3', '6af94827-4b85-49d6-a3f6-79e6fa225096', '6f5c81a7-2973-4072-b03d-0ab815d10006', 'c5f89576-28c0-492a-b54c-68c0dd3ade4d']::uuid[];
	v_entries     constant uuid[] := array['2054e206-38cf-4488-9473-bc325c04547d', '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', 'b36d2811-a300-4ccd-8d24-6bdf25586af5', 'd3ccbb6a-dfb7-44be-9d7d-ee57552c6302', '68b620a0-7c08-44e8-bcff-c75592e3b6da', '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', '8806c9ab-4290-4754-97c4-a916cabf0b33', '87e5aa06-cf3c-4026-aabc-582a57e167af', '8f26e38d-c530-497d-83c3-a88147af60ec', '1e2d3707-dbc5-454a-ac5a-c8239b58fd4d', '455177f2-83d6-41ff-a550-56c5f7100975', 'f5fa4277-191e-462d-b53a-7b1e7ceefda8', '90c08a07-ef81-4d39-ae1c-9dc84d5c3b36', '3094b478-7633-4745-99a6-df92031b0fa5', 'c42f4d21-418c-4472-83c7-d580883634a8', '496492b0-42a5-4d53-9e50-3b0af13aaaa5', 'c434c1c9-3055-4f6d-a493-f47fb5995fcf']::uuid[];
	v_loose       integer;
begin
	if not exists (select 1 from public.tbl_stages where id = v_stage and competition_id = v_competition) then
		raise notice 'Basil''s 27 Nov draw: the tournament is not here, nothing done.';
		return;
	end if;
	if exists (select 1 from public.tbl_fixtures where stage_id = v_stage) then
		raise notice 'Basil''s 27 Nov draw: it already has a draw, nothing done.';
		return;
	end if;
	if (select count(*) from public.tbl_matches where id = any(v_matches) and competition_id = v_competition) <> 16 then
		raise exception 'Basil''s 27 Nov draw: a match it names is gone, nothing done.';
	end if;
	if (select count(*) from public.tbl_entries where id = any(v_entries) and competition_id = v_competition) <> 17 then
		raise exception 'Basil''s 27 Nov draw: an entry it names is gone, nothing done.';
	end if;

	insert into public.tbl_fixtures (id, created_at, created_by, stage_id, bracket, round, position, pool, home_source_type, home_source_ref, away_source_type, away_source_ref, home_entry_id, away_entry_id, match_id, advanced_entry_id, advance_reason, match_number, scheduled_at, venue_id, external_ref, no_table, notes)
	values
		('fb5afadc-b31b-4616-9714-cb043fb3e9d8', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 3, 4, null, 'winner_of', '9845417a-6d13-40dc-8793-46ac8a3ba2b6', 'winner_of', '0df5f571-b68a-4b1b-be23-726b96d8cdf6', '2054e206-38cf-4488-9473-bc325c04547d', '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', '5eddbd32-8eae-4916-8b98-d8fd71b83255', null, null, 30, null, null, null, false, null),
		('a465b84d-14e7-4454-9670-7076b287f883', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 3, 2, null, 'winner_of', 'e7e13b55-b0c5-4c64-960a-4995b4542de3', 'winner_of', 'cd8acd9f-f008-4502-80ef-cd25fb5cde6b', 'b36d2811-a300-4ccd-8d24-6bdf25586af5', 'd3ccbb6a-dfb7-44be-9d7d-ee57552c6302', '56d9e075-0132-47de-9589-5a21976771d9', null, null, 27, null, null, null, false, null),
		('e785f4f6-d071-4bc1-bd0c-76a0114e85f8', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 3, 1, null, 'winner_of', '64624f0e-c524-41a2-ab84-109e7ef85057', 'winner_of', 'cb9c7829-7cce-4c8b-9126-2e3a878e8ba9', '68b620a0-7c08-44e8-bcff-c75592e3b6da', '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', '0c0850fb-400c-40f6-b0d4-c398d39377d5', null, null, 28, null, null, null, false, null),
		('2b09a6c7-eef6-4f68-8fc5-a5ccabec5516', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 4, 1, null, 'winner_of', 'e785f4f6-d071-4bc1-bd0c-76a0114e85f8', 'winner_of', 'a465b84d-14e7-4454-9670-7076b287f883', '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', 'b36d2811-a300-4ccd-8d24-6bdf25586af5', '1c2b580b-bb3a-4100-af47-10daf2a3c909', null, null, 31, null, null, null, false, null),
		('263489f1-498b-4569-8389-7cea031b4d2f', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 3, 3, null, 'winner_of', '6f503600-e1f3-4e0b-a376-f374c906623b', 'winner_of', 'acb3e22c-1655-43a1-89c2-a0d700097d0f', '8806c9ab-4290-4754-97c4-a916cabf0b33', '87e5aa06-cf3c-4026-aabc-582a57e167af', '4955b4ab-03a5-41a9-a166-24a0f985bdad', null, null, 29, null, null, null, false, null),
		('c27bef12-7bfd-480b-b8a5-673058ef6cc2', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 4, 2, null, 'winner_of', '263489f1-498b-4569-8389-7cea031b4d2f', 'winner_of', 'fb5afadc-b31b-4616-9714-cb043fb3e9d8', '87e5aa06-cf3c-4026-aabc-582a57e167af', '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', '5b602235-8b24-41e2-8f82-c6b04f680454', null, null, 32, null, null, null, false, null),
		('d4d20721-e6a8-458c-bfc6-dde6d0b453c4', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 5, 1, null, 'winner_of', '2b09a6c7-eef6-4f68-8fc5-a5ccabec5516', 'winner_of', 'c27bef12-7bfd-480b-b8a5-673058ef6cc2', 'b36d2811-a300-4ccd-8d24-6bdf25586af5', '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', 'c124ec7d-45f1-41a8-82b1-13e874eacb86', null, null, 33, null, null, null, false, null),
		('c748a892-fe33-4c94-9938-799f49498c2e', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 2, null, 'entry', '68b620a0-7c08-44e8-bcff-c75592e3b6da', 'entry', '8f26e38d-c530-497d-83c3-a88147af60ec', '68b620a0-7c08-44e8-bcff-c75592e3b6da', '8f26e38d-c530-497d-83c3-a88147af60ec', '4e7c6896-eae2-47a8-a9fe-1d8495aa9b2c', null, null, 18, null, null, null, false, null),
		('cb9c7829-7cce-4c8b-9126-2e3a878e8ba9', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 2, null, 'winner_of', '775e1558-39a9-44a5-865c-613c711a2217', 'winner_of', '4cdaa26c-f8db-4083-a1f7-203070e13705', '1e2d3707-dbc5-454a-ac5a-c8239b58fd4d', '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', 'b35f5e2e-8ad5-4863-b052-4adf4d16bad6', null, null, 19, null, null, null, false, null),
		('e7e13b55-b0c5-4c64-960a-4995b4542de3', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 3, null, 'winner_of', 'c14e96e6-a3c9-494d-bbbc-08e2556cf390', 'winner_of', 'cb8292d6-23ea-4a18-be96-f63b3f360868', 'b36d2811-a300-4ccd-8d24-6bdf25586af5', '455177f2-83d6-41ff-a550-56c5f7100975', '645cdc1f-ccb8-4585-b66d-b570b5a8432f', null, null, 20, null, null, null, false, null),
		('64624f0e-c524-41a2-ab84-109e7ef85057', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 1, null, 'winner_of', '6d84f8b5-b0ba-4e08-8d13-e235f6c55763', 'winner_of', 'c748a892-fe33-4c94-9938-799f49498c2e', 'f5fa4277-191e-462d-b53a-7b1e7ceefda8', '68b620a0-7c08-44e8-bcff-c75592e3b6da', '7904abe9-6112-4dfb-869a-ffcf6a1c9edc', null, null, 26, null, null, null, false, null),
		('a691fbba-c943-463c-bbc8-833764bac6ee', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 11, null, 'entry', '87e5aa06-cf3c-4026-aabc-582a57e167af', null, null, '87e5aa06-cf3c-4026-aabc-582a57e167af', null, null, '87e5aa06-cf3c-4026-aabc-582a57e167af', 'bye', null, null, null, null, false, null),
		('6252050c-2494-4bb8-8dd5-e0b374b3eeb0', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 12, null, 'entry', '90c08a07-ef81-4d39-ae1c-9dc84d5c3b36', null, null, '90c08a07-ef81-4d39-ae1c-9dc84d5c3b36', null, null, '90c08a07-ef81-4d39-ae1c-9dc84d5c3b36', 'bye', null, null, null, null, false, null),
		('2b74ed9f-09c8-4034-bfbe-875a9ecfb98b', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 13, null, 'entry', '3094b478-7633-4745-99a6-df92031b0fa5', null, null, '3094b478-7633-4745-99a6-df92031b0fa5', null, null, '3094b478-7633-4745-99a6-df92031b0fa5', 'bye', null, null, null, null, false, null),
		('ecef78d6-2968-4412-b845-f1ed203cc9cf', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 14, null, 'entry', '2054e206-38cf-4488-9473-bc325c04547d', null, null, '2054e206-38cf-4488-9473-bc325c04547d', null, null, '2054e206-38cf-4488-9473-bc325c04547d', 'bye', null, null, null, null, false, null),
		('1c46e96e-c080-4c83-8c5c-bd0ba61b0a8d', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 15, null, 'entry', '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', null, null, '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', null, null, '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', 'bye', null, null, null, null, false, null),
		('f1e711e7-e1df-4ba6-8c04-dd0178151a80', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 16, null, 'entry', 'c42f4d21-418c-4472-83c7-d580883634a8', null, null, 'c42f4d21-418c-4472-83c7-d580883634a8', null, null, 'c42f4d21-418c-4472-83c7-d580883634a8', 'bye', null, null, null, null, false, null),
		('6d84f8b5-b0ba-4e08-8d13-e235f6c55763', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 1, null, 'entry', 'f5fa4277-191e-462d-b53a-7b1e7ceefda8', null, null, 'f5fa4277-191e-462d-b53a-7b1e7ceefda8', null, null, 'f5fa4277-191e-462d-b53a-7b1e7ceefda8', 'bye', null, null, null, null, false, null),
		('775e1558-39a9-44a5-865c-613c711a2217', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 3, null, 'entry', '1e2d3707-dbc5-454a-ac5a-c8239b58fd4d', null, null, '1e2d3707-dbc5-454a-ac5a-c8239b58fd4d', null, null, '1e2d3707-dbc5-454a-ac5a-c8239b58fd4d', 'bye', null, null, null, null, false, null),
		('4cdaa26c-f8db-4083-a1f7-203070e13705', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 4, null, 'entry', '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', null, null, '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', null, null, '9de89bc0-ab7f-42e7-a9f9-271da29a0eb0', 'bye', null, null, null, null, false, null),
		('c14e96e6-a3c9-494d-bbbc-08e2556cf390', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 5, null, 'entry', 'b36d2811-a300-4ccd-8d24-6bdf25586af5', null, null, 'b36d2811-a300-4ccd-8d24-6bdf25586af5', null, null, 'b36d2811-a300-4ccd-8d24-6bdf25586af5', 'bye', null, null, null, null, false, null),
		('cb8292d6-23ea-4a18-be96-f63b3f360868', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 6, null, 'entry', '455177f2-83d6-41ff-a550-56c5f7100975', null, null, '455177f2-83d6-41ff-a550-56c5f7100975', null, null, '455177f2-83d6-41ff-a550-56c5f7100975', 'bye', null, null, null, null, false, null),
		('d6c6f810-9dd8-4c8d-a08f-f994dc347913', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 7, null, 'entry', '496492b0-42a5-4d53-9e50-3b0af13aaaa5', null, null, '496492b0-42a5-4d53-9e50-3b0af13aaaa5', null, null, '496492b0-42a5-4d53-9e50-3b0af13aaaa5', 'bye', null, null, null, null, false, null),
		('4967ce72-483c-42ee-b5d2-0b715f9fc057', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 8, null, 'entry', 'd3ccbb6a-dfb7-44be-9d7d-ee57552c6302', null, null, 'd3ccbb6a-dfb7-44be-9d7d-ee57552c6302', null, null, 'd3ccbb6a-dfb7-44be-9d7d-ee57552c6302', 'bye', null, null, null, null, false, null),
		('8f8a8658-f7a8-4dcc-81dd-a62d4ecf0b48', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 9, null, 'entry', '8806c9ab-4290-4754-97c4-a916cabf0b33', null, null, '8806c9ab-4290-4754-97c4-a916cabf0b33', null, null, '8806c9ab-4290-4754-97c4-a916cabf0b33', 'bye', null, null, null, null, false, null),
		('1d84de82-2884-4f74-b673-f3df02f269f6', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 1, 10, null, 'entry', 'c434c1c9-3055-4f6d-a493-f47fb5995fcf', null, null, 'c434c1c9-3055-4f6d-a493-f47fb5995fcf', null, null, 'c434c1c9-3055-4f6d-a493-f47fb5995fcf', 'bye', null, null, null, null, false, null),
		('cd8acd9f-f008-4502-80ef-cd25fb5cde6b', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 4, null, 'winner_of', 'd6c6f810-9dd8-4c8d-a08f-f994dc347913', 'winner_of', '4967ce72-483c-42ee-b5d2-0b715f9fc057', '496492b0-42a5-4d53-9e50-3b0af13aaaa5', 'd3ccbb6a-dfb7-44be-9d7d-ee57552c6302', '73cf3fea-f61a-4dae-9886-a0ec2f8e668c', null, null, 21, null, null, null, false, null),
		('6f503600-e1f3-4e0b-a376-f374c906623b', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 5, null, 'winner_of', '8f8a8658-f7a8-4dcc-81dd-a62d4ecf0b48', 'winner_of', '1d84de82-2884-4f74-b673-f3df02f269f6', '8806c9ab-4290-4754-97c4-a916cabf0b33', 'c434c1c9-3055-4f6d-a493-f47fb5995fcf', '214a074d-0a6f-465f-ad30-6d02ca1f2ee3', null, null, 22, null, null, null, false, null),
		('acb3e22c-1655-43a1-89c2-a0d700097d0f', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 6, null, 'winner_of', 'a691fbba-c943-463c-bbc8-833764bac6ee', 'winner_of', '6252050c-2494-4bb8-8dd5-e0b374b3eeb0', '87e5aa06-cf3c-4026-aabc-582a57e167af', '90c08a07-ef81-4d39-ae1c-9dc84d5c3b36', '6af94827-4b85-49d6-a3f6-79e6fa225096', null, null, 23, null, null, null, false, null),
		('9845417a-6d13-40dc-8793-46ac8a3ba2b6', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 7, null, 'winner_of', '2b74ed9f-09c8-4034-bfbe-875a9ecfb98b', 'winner_of', 'ecef78d6-2968-4412-b845-f1ed203cc9cf', '3094b478-7633-4745-99a6-df92031b0fa5', '2054e206-38cf-4488-9473-bc325c04547d', '6f5c81a7-2973-4072-b03d-0ab815d10006', null, null, 24, null, null, null, false, null),
		('0df5f571-b68a-4b1b-be23-726b96d8cdf6', '2026-11-27 18:59:01.495969+00', null, 'dcee524d-a042-43e6-9625-18a5a39ecc8e', 'main', 2, 8, null, 'winner_of', '1c46e96e-c080-4c83-8c5c-bd0ba61b0a8d', 'winner_of', 'f1e711e7-e1df-4ba6-8c04-dd0178151a80', '6ec012f2-db31-40d5-a5a3-a8219bc2aa1e', 'c42f4d21-418c-4472-83c7-d580883634a8', 'c5f89576-28c0-492a-b54c-68c0dd3ade4d', null, null, 25, null, null, null, false, null);

	update public.tbl_stages set auto_draw = true, third_place = true where id = v_stage;

	select count(*) into v_loose from public.tbl_matches where id = any(v_matches) and loose_round is not null;
	if v_loose > 0 then
		raise exception 'Basil''s 27 Nov draw: % matches still off the draw after it was put back, nothing done.', v_loose;
	end if;
end;
$$;

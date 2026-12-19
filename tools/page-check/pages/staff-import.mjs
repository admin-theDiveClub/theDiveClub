// Import from CueScore (UV, 18 Dec; /staff/import/, staff-import.js, docs/design/cuescore.md):
//   venue-owner  The Dive Club's owner: its tile on the staff page; the link box; a preview
//                (made up, synthetic names: the edge function is stood in for, so no
//                CueScore and no database write), its event, table with a difference in red,
//                knockout and players (the linked and suggested two are the seed's players: each
//                row shows them with a picture that opens their profile); a player's card,
//                opening who they are now, changed to a new walk-in; Save, then Done with each
//                new walk-in's link; nothing wider than the screen; a team round robin's preview
//                (its teams, a score brought in otherwise, its Round 1 beside it)
//   player       told the page is not theirs
//   signed-out   asked to sign in
// The edge function itself (the owner only, its preview and Save) is checked on the local
// stack by calling it; the database's part by supabase/tests/206_cuescore_import.test.sql.

const PREVIEW = {
	event: {
		v: 1, cuescore_id: 5000001, url: 'https://cuescore.com/tournament/Cue+Test+Open/5000001', name: 'Cue Test Open, a long event name to wrap on a phone',
		starts_on: '2026-03-01', ends_on: '2026-03-02', finished: true, cuescore_status: 'Active', organiser: 'Cue Club', venue: 'Cue Hall',
		game: { sport: 'cue_sports', discipline: 'blackball', label: 'Blackball' }, race_to: 3, break_rule: 'alternate',
		win: { type: 'fixed_frames', target: 3, draws: false }, kind: 'tournament', format: 'groups_knockout', format_label: 'Groups then knockout',
		meetings: 1, groups: 2, through: 1, third_place: false, grand_final_reset: false, team_size: 0, rotation: null, seeds: [],
		players: [{ id: '101', name: 'Cue Alpha' }, { id: '102', name: 'Cue Bravo' }, { id: '103', name: 'Cue Charlie Longsurname-Doublebarrel' }, { id: '104', name: 'Cue Delta' }],
		teams: [],
		matches: [
			{ id: '1', no: 1, bracket: 'group', round: 1, group: 1, a: '101', b: '102', sa: 2, sb: 1, state: 'played', winner: 'a' },
			{ id: '2', no: 2, bracket: 'group', round: 1, group: 2, a: '103', b: '104', sa: 0, sb: 0, state: 'void', winner: null, nil: true },
			{ id: '3', no: 3, bracket: 'main', round: 1, group: null, a: '101', b: '103', sa: 3, sb: 0, state: 'played', winner: 'a' }
		],
		standings: [
			{ group: 1, position: 1, id: '101', name: 'Cue Alpha', played: 1, won: 1, drawn: 0, lost: 0, fw: 2, fl: 1 },
			{ group: 1, position: 2, id: '102', name: 'Cue Bravo', played: 1, won: 0, drawn: 0, lost: 1, fw: 1, fl: 2 },
			{ group: 2, position: 1, id: '103', name: 'Cue Charlie Longsurname-Doublebarrel', played: 1, won: 0, drawn: 0, lost: 0, fw: 0, fl: 0 },
			{ group: 2, position: 2, id: '104', name: 'Cue Delta', played: 1, won: 1, drawn: 0, lost: 0, fw: 0, fl: 0 }
		],
		counts: { players: 4, teams: 0, matches: 3, played: 2, frames: 6, frame_detail: false, frame_detail_matches: 0 }, problems: []
	},
	players: [
		{ id: '101', name: 'Cue Alpha', state: 'linked', player_id: '00000000-0000-4000-8000-000000000101', player: { display_name: 'Cue Alpha', has_account: true } },
		{ id: '102', name: 'Cue Bravo', state: 'suggested', player_id: '00000000-0000-4000-8000-000000000102', player: { display_name: 'C Bravo', has_account: false } },
		{ id: '103', name: 'Cue Charlie Longsurname-Doublebarrel', state: 'new', player_id: null, player: null },
		{ id: '104', name: 'Cue Delta', state: 'new', player_id: null, player: null }
	],
	problems: [], already: null, can_save: true, error: null,
	report: { table: {
		101: { matches_played: 1, matches_won: 1, matches_drawn: 0, matches_lost: 0, frames_won: 2, frames_lost: 1 },
		102: { matches_played: 1, matches_won: 0, matches_drawn: 0, matches_lost: 1, frames_won: 1, frames_lost: 2 },
		103: { matches_played: 0, matches_won: 0, matches_drawn: 0, matches_lost: 0, frames_won: 0, frames_lost: 0 },
		104: { matches_played: 0, matches_won: 0, matches_drawn: 0, matches_lost: 0, frames_won: 0, frames_lost: 0 } } }
};
const DONE = { ...PREVIEW, saved: true, can_save: false, report: { competition_id: '00000000-0000-4000-8000-000000000999', matches: ['a', 'b'],
	new: [{ cuescore_id: '103', player_id: '00000000-0000-4000-8000-000000000103', name: 'Cue Charlie Longsurname-Doublebarrel' },
		{ cuescore_id: '104', player_id: '00000000-0000-4000-8000-000000000104', name: 'Cue Delta' }] } };
// A team round robin (CueScore format 128): its teams in the format line, a score brought in
// otherwise than CueScore shows it, and the round where each team played itself beside it
const TEAMS = { ...PREVIEW, event: { ...PREVIEW.event, cuescore_id: 5000007, name: 'Cue Team Championships', format: 'team_round_robin',
	format_label: 'Team round robin', team_size: 2, reserves: 1, groups: 1, through: 0, standings: [], matches: [],
	teams: [{ id: '801', name: 'Cue Team One', players: ['101', '102', '103'], captain: '101' }, { id: '802', name: 'Cue Team Two', players: ['104'], captain: '104' }],
	counts: { teams: 2, players: 4, played: 1, frames: 4, frame_detail: true, frame_detail_matches: 0 },
	notes: ['Cue Team One v Cue Team Two: CueScore 2–1, its frames 3–1. The frames come in as played, CueScore’s score over them as the director’s.'],
	inner: { name: 'Cue Team Championships · Round 1', round_name: 'Round 1', groups: 2, group_names: { 1: 'Cue Team One', 2: 'Cue Team Two' },
		seeds: ['101', '104', '102'], players: ['101', '102', '104'], played: 1, frames: 1,
		matches: [{ id: '91', no: 1, bracket: 'group', round: 1, group: 1, a: '101', b: '102', sa: 1, sb: 0, state: 'played', frames: 1 },
			{ id: '92', no: 2, bracket: 'group', round: 1, group: 1, a: '101', b: '103', sa: 0, sb: 0, state: 'void', frames: 0 }] } },
	report: { table: {} } };

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const wide = () => document.documentElement.scrollWidth > innerWidth + 1 ? 'the page is wider than the screen' : null;
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
export default {
	db: 'local',
	as: ['venue-owner', 'player', 'signed-out'],
	path: (seed, visitor) => visitor === 'venue-owner' ? '/staff/' : '/staff/import/',
	ready: '!!document.querySelector("main")',
	steps: (seed, visitor) => {
		// The linked and suggested players are real local players, so their pictures and profiles are read
		const p1 = seed.players[0].player_id, p2 = seed.players[1].player_id;
		const real = (o) => JSON.stringify(o).replaceAll('00000000-0000-4000-8000-000000000101', p1).replaceAll('00000000-0000-4000-8000-000000000102', p2);
		if (visitor === 'player') return [{ name: 'the page refuses', expect: '#status-msg.error', expectError: true, shot: true }];
		if (visitor === 'signed-out') return [{ name: 'asked to sign in', expect: 'dialog.cc.si[open]', shot: true }];
		return [
			step('its tile', `const t = await until(() => { const x = $('#import-tile'); return x && !x.hidden && x; }); return t ? null : 'no tile';`),
			{ name: 'the link box', goto: '/staff/import/', expect: '#import-ask:not([hidden]) #import-link', shot: true },
			step('a preview', `
				window.__sent = [];
				supabaseClient.functions.invoke = async (name, opts) => { window.__sent.push([name, opts.body]); await sleep(300); return { data: opts.body.save ? ${real(DONE)} : ${real(PREVIEW)}, error: null }; };
				$('#import-link').value = 'https://cuescore.com/tournament/Cue+Test+Open/5000001';
				$('#import-preview').click();
				if (!(await until(() => $('.staff-import-save')))) return 'no Save: ' + $('#status-msg').textContent;
				const h = $$('#import h3').map((x) => x.textContent).join();
				if (h !== 'Group A,Group B,Knockout,Players') return h;
				if (!$('.staff-import-table tr.is-diff')) return 'Delta’s difference is not flagged';
				if (!/0–0 nobody played/.test($$('.staff-import-table')[1].textContent)) return 'the 0–0 is not noted';
				const rows = $$('.staff-import-players .mg-person-row');
				if (rows.length !== 4) return 'not a row a player';
				if (!rows[0].querySelector('.pic-link[data-profile="${p1}"]') || !rows[1].querySelector('.pic-link[data-profile="${p2}"]')) return 'a linked or suggested row has no profile to open';
				if (!/CueScore: Cue Alpha/.test(rows[0].textContent)) return 'CueScore name not under ours: ' + rows[0].textContent;
				if (rows[2].querySelector('.pic-link')) return 'a new walk-in has a profile already';
				return wide();`, { shot: 'full' }),
			step('a player’s card', `
				$$('.staff-import-players .mg-person-row')[1].click();
				if (!(await until(() => $(C + 'input[type=search]')))) return 'no card';
				if (!$(C + 'a.person[href*="${p2}"]')) return 'the card does not open who they are now';
				await sleep(500); return null;`, { shot: true }),
			step('made a new walk-in', `
				[...$$(C + 'button')].find((b) => /new walk-in/.test(b.textContent)).click();
				if (!(await until(() => !$(C)))) return 'the card stayed';
				const r = $$('.staff-import-players .mg-person-row')[1].textContent;
				return /New walk-in/.test(r) ? null : r;`),
			step('Save, then Done', `
				$('.staff-import-save').click();
				if (!(await until(() => $('.staff-import-done')))) return 'no Done: ' + $('#status-msg').textContent;
				const sent = window.__sent.at(-1)[1];
				if (!sent.save || sent.choices['102'] !== null || sent.choices['101'] !== '${p1}') return JSON.stringify(sent.choices);
				if ($$('.staff-import-share a').length !== 2) return 'not a link a new walk-in';
				if (!$('.staff-import-share a').href.includes('/players/?p=00000000-0000-4000-8000-000000000103')) return $('.staff-import-share a').href;
				return wide();`, { shot: 'full' }),
			{ name: 'the box again', goto: '/staff/import/', expect: '#import-ask:not([hidden]) #import-link' },
			step('a team round robin', `
				supabaseClient.functions.invoke = async () => { await sleep(300); return { data: ${real(TEAMS)}, error: null }; };
				$('#import-link').value = 'https://cuescore.com/tournament/Cue+Team+Championships/5000007';
				$('#import-preview').click();
				if (!(await until(() => $('.staff-import-save')))) return 'no Save: ' + $('#status-msg').textContent;
				const h = $$('#import h3').map((x) => x.textContent).join('|');
				if (h !== 'Brought in otherwise than CueScore shows it|And beside it: Cue Team Championships · Round 1|Players') return h;
				if (!/Team round robin: 2 teams, 2 a side and up to 1 reserve, each pair once/.test($('.staff-import-event').textContent)) return 'the format line: ' + $('.staff-import-event').textContent;
				if (!/Cue Team One, Cue Team Two/.test($$('#import .staff-import-stage')[1].textContent)) return 'Round 1 does not name its groups';
				if (!/1 pair CueScore gave nobody/.test($$('#import .staff-import-stage')[1].textContent)) return 'the unplayed pair is not said';
				return wide();`, { shot: 'full' }),
			{ name: 'the box a third time', goto: '/staff/import/', expect: '#import-ask:not([hidden]) #import-link' },
			step('the log as it builds', `
				// The edge function's stream: a step at a time, then the result
				const say = ['From CueScore: Cue Team Championships', 'Read as ours: Team round robin, 2 teams, 4 players, 1 match played, 3 frames',
					'Players: 2 linked, 2 new walk-ins', 'Writing 1 match, 3 frames', 'Built, then undone: a preview keeps nothing'];
				supabaseClient.functions.invoke = async (name, opts) => {
					if (!opts.body.stream) return { data: null, error: new Error('not asked to stream') };
					const enc = new TextEncoder();
					const body = new ReadableStream({ async start(c) {
						for (const step of say) { c.enqueue(enc.encode('data: ' + JSON.stringify({ step }) + '\\n\\n')); await sleep(250); }
						c.enqueue(enc.encode('data: ' + JSON.stringify({ result: ${real(TEAMS)} }) + '\\n\\n'));
						c.close();
					} });
					return { data: new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }), error: null };
				};
				$('#import-link').value = 'https://cuescore.com/tournament/Cue+Team+Championships/5000007';
				$('#import-preview').click();
				if (!(await until(() => $$('#import-log li').length >= 2))) return 'no log while it builds';
				if (!$('#import-log li:last-child.is-now')) return 'the step under way is not marked';
				if (!(await until(() => $('.staff-import-save')))) return 'no Save: ' + $('#status-msg').textContent;
				const lines = $$('#import-log li').map((x) => x.textContent);
				if (lines.join('|') !== say.join('|')) return 'the log: ' + lines.join('|');
				if ($('#import-log .is-now')) return 'a step is still marked under way';
				return wide();`, { shot: 'full' }),
			step('a stream that fails', `
				supabaseClient.functions.invoke = async () => {
					const enc = new TextEncoder();
					const body = new ReadableStream({ start(c) {
						c.enqueue(enc.encode('data: {"step":"From CueScore: Cue Team Championships"}\\n\\n'));
						c.enqueue(enc.encode('data: {"error":"TDC (Error): CueScore did not answer."}\\n\\n'));
						c.close();
					} });
					return { data: new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }), error: null };
				};
				$('#import-preview').click();
				if (!(await until(() => $('#import-log li.is-failed')))) return 'the failure is not in the log';
				if (!/CueScore did not answer/.test($('#status-msg').textContent)) return 'the status: ' + $('#status-msg').textContent;
				return null;`, { shot: true, expectError: true }),
			{ name: 'the box a fourth time', goto: '/staff/import/', expect: '#import-ask:not([hidden]) #import-link' },
			// A question in the log (UV, 19 Dec: "ask for the way forward in the log"): its choices
			// buttons, Save off; an answer runs the preview again with it, and Save comes on
			step('a question in the log', `
				const Q = { key: 'one:101+105', line: 'Cue Alpha is on CueScore twice in this event (101, 105), each our Cue Alpha.', answer: null,
					choices: [{ answer: 'two', label: 'Two people: 105 a new walk-in' }, { answer: 'same', label: 'The same person' },
						{ answer: 'ours', label: 'One of ours…', pick: '102' }] };
				window.__sent = [];
				supabaseClient.functions.invoke = async (name, opts) => {
					window.__sent.push(opts.body);
					await sleep(200);
					const r = JSON.parse(JSON.stringify(${real(PREVIEW)}));
					if (!(opts.body.answers || {})[Q.key]) { r.questions = [Q]; r.can_save = false; delete r.report; }
					return { data: r, error: null };
				};
				$('#import-link').value = 'https://cuescore.com/tournament/Cue+Test+Open/5000001';
				$('#import-preview').click();
				if (!(await until(() => $('#import-log li.is-ask')))) return 'no question in the log';
				if ($('.staff-import-save')) return 'Save is on with a question open';
				const buttons = $$('#import-log .staff-import-ask button').map((b) => b.textContent);
				if (buttons.join('|') !== 'Two people: 105 a new walk-in|The same person|One of ours…') return 'the choices: ' + buttons.join('|');
				if (!$('#import-log .staff-import-ask button.is-on')?.textContent.startsWith('Two people')) return 'the first way forward is not chosen already';
				if (!$('#import-log .staff-import-again')) return 'no Preview again with these';
				return wide();`, { shot: true }),
			step('one of ours opens the card', `
				$$('#import-log .staff-import-ask button')[2].click();
				if (!(await until(() => $(C + 'input[type=search]')))) return 'no card';
				if (!/Cue Bravo/.test($(C).textContent)) return 'not the player the question names';
				$('dialog.mg-card[open] .mg-card-close, dialog.mg-card[open] [data-close]')?.click();
				TDCCard.close();
				await until(() => !$(C));
				return null;`),
			step('a choice, then Preview again with these', `
				const sentBefore = window.__sent.length;
				[...$$('#import-log .staff-import-ask button')].find((b) => b.textContent === 'The same person').click();
				await sleep(300);
				if (window.__sent.length !== sentBefore) return 'a tap ran the preview; it should only choose';
				if ($('#import-log .staff-import-ask button.is-on')?.textContent !== 'The same person') return 'the tap did not choose it';
				$('#import-log .staff-import-again').click();
				if (!(await until(() => $('.staff-import-save')))) return 'no Save after the answers';
				const sent = window.__sent.at(-1);
				if (!sent.answers || sent.answers['one:101+105'] !== 'same') return 'the answer was not sent: ' + JSON.stringify(sent.answers);
				if ($('#import-log li.is-ask')) return 'the question is still asked';
				$('.staff-import-save').click();
				if (!(await until(() => window.__sent.at(-1).save))) return 'Save was not sent';
				return window.__sent.at(-1).answers['one:101+105'] === 'same' ? null : 'Save did not send the answer';`)
		];
	}
};

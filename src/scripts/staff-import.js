// Import from CueScore (/staff/import/; docs/design/cuescore.md, UV 18 Dec): The Dive Club's
// owner pastes a CueScore event's link, sees it in our format, and saves it as one of ours.
//
// Preview: the edge function cuescore-import fetches the event, reads it, and builds it in
// the database and rolls it back, so the page shows what Save makes: the event, its stages
// (a table with CueScore's standings and ours side by side, any difference in red; a
// knockout round by round), the counts, and each CueScore player as Linked, Suggested or a
// New walk-in. A player's row opens its card: one of ours instead, or a new walk-in.
// Nothing is kept until Save, which fetches it again and builds it for good. Done says where
// it is, and each new walk-in with the link to their page, to share. While either builds, the
// log under the link says each step as the database finishes it (UV, 19 Dec: "a progress log
// so I know what's happening"). Where the import has more than one way forward, the log's last
// line asks, its choices buttons, and an answer runs the preview again with it; Save stays off
// until every question has one (UV, 19 Dec: "ask for the way forward in the log").
// Needs: supabaseClient.js, tdc.js, parts/common.js, card.js (parts.css), staff-common.js.

TDCLoader.hold((async () => {
	const AREA = 'StaffImport';
	const form = document.getElementById('import-ask'), linkEl = document.getElementById('import-link');
	const box = document.getElementById('import'), statusEl = document.getElementById('status-msg');
	const logEl = document.getElementById('import-log');
	if (!form || !linkEl || !box || !statusEl || !logEl) {
		TDC.error(AREA, 'the page is missing its link box, its preview or its status line.');
		return;
	}
	if (!(await TDC.requireSession(AREA))) return;
	TDCCard.area = AREA;

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const some = (n, word, many) => Number(n || 0).toLocaleString('en-ZA') + ' ' + (n === 1 ? word : many || word + 's');
	const STATE = { linked: 'Linked', suggested: 'Suggested', new: 'New walk-in' };
	// A button on a message pill: to an event's page
	const opens = (id, words) => { const a = node('a', 'btn btn-secondary btn-sm', words || 'Open it'); a.href = '/competition/?c=' + encodeURIComponent(id); return a; };

	// Only the owner gets anything back from the function; the page says so before a paste
	const { data: owner, error: ownerError } = await supabaseClient.rpc('tdc_can_edit_titles');
	if (ownerError) { TDC.showSupabaseError(AREA, ownerError, statusEl); return; }
	if (!owner) {
		form.hidden = true;
		TDC.status(statusEl, 'Only The Dive Club’s owner can bring events in from CueScore.', 'error');
		return;
	}

	let link = '', last = null;
	// The owner's players: CueScore id → one of ours, or null for a new walk-in
	let choices = {};
	// The owner's answers to the log's questions: its key → the answer
	let answers = {};

	// The edge function; its own words when it refuses. It answers as it builds: a step at a
	// time into the log, then the result (a stream of server-sent events). A plain answer is the
	// result alone (a function deployed before the log)
	async function ask(body) {
		logStart();
		const { data, error } = await supabaseClient.functions.invoke('cuescore-import', { body: { ...body, stream: true } });
		if (error) {
			let said = null;
			try { said = (await error.context.json()).error; } catch (e) { /* no words came back */ }
			const err = new Error(said || 'TDC (Error): could not reach the import (' + (error.message || 'no answer') + ').');
			logEnd(err.message);
			throw err;
		}
		if (!(typeof Response !== 'undefined' && data instanceof Response)) { logEnd(); return data; }
		const reader = data.body.getReader(), decoder = new TextDecoder();
		let buffer = '', result = null, failed = null;
		const take = (chunk) => {
			for (const line of chunk.split('\n')) {
				if (!line.startsWith('data: ')) continue;
				const o = JSON.parse(line.slice(6));
				if (o.step) logStep(o.step);
				else if (o.error) failed = o.error;
				else if (o.result) result = o.result;
			}
		};
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			let at;
			while ((at = buffer.indexOf('\n\n')) >= 0) { take(buffer.slice(0, at)); buffer = buffer.slice(at + 2); }
		}
		if (buffer.trim()) take(buffer);
		if (failed || !result) {
			const err = new Error(failed || 'TDC (Error): the import stopped before it said how it ended.');
			logEnd(err.message);
			throw err;
		}
		logEnd();
		return result;
	}

	// The log: a line a step, the newest marked as the one under way
	function logStart() {
		logEl.replaceChildren();
		logEl.hidden = false;
	}
	function logStep(line) {
		const last = logEl.lastElementChild;
		if (last) last.classList.remove('is-now');
		logEl.append(node('li', 'is-now', line));
	}
	function logEnd(failed) {
		const last = logEl.lastElementChild;
		if (last) last.classList.remove('is-now');
		if (failed) logEl.append(node('li', 'is-failed', failed));
		if (!logEl.children.length) logEl.hidden = true;
	}
	// The questions at the log's end: what was found, and a button a way forward, the recommended
	// one chosen already (filled). A tap only chooses (UV, 19 Dec: "I should be able to set
	// decisions on all issues before the import starts again"); Preview again with these runs
	// it once with every answer. One of ours opens that CueScore player's card, and its pick
	// stands as the choice
	function logAsk(questions) {
		const set = {};   // key → the answer chosen here
		const chosen = (q) => set[q.key] ?? q.recommended ?? (q.choices.find((c) => !c.pick) || {}).answer;
		const lines = questions.map((q) => {
			const li = node('li', 'is-ask', q.line);
			const pick = TDCParts.choices((q.choices || []).map((c) => [c.answer, c.label]), chosen(q), (a) => {
				const c = q.choices.find((x) => x.answer === a);
				if (!c.pick) { set[q.key] = a; return; }
				// One of ours: the card; its pick stands as the choice, else the choice goes back
				pick.set(chosen(q));
				const p = (last.players || []).find((x) => x.id === c.pick);
				if (!p) { TDC.error(AREA, 'the player ' + c.pick + ' the question names is not in the preview.', null, statusEl); return; }
				choose(p, () => { if (choices[p.id] !== undefined) set[q.key] = a; pick.set(chosen(q)); redraw(); });
			}, q.line);
			pick.el.classList.add('staff-import-ask');
			li.append(pick.el);
			return li;
		});
		const go = node('button', 'btn btn-primary staff-import-again', 'Preview again with these');
		go.type = 'button';
		go.addEventListener('click', () => {
			if (out) { TDC.status(statusEl, 'Still working on the last one. Wait for it to finish.', 'error'); return; }
			// One of ours stands as the player's choice; every other answer is sent
			for (const q of questions) {
				const a = chosen(q), c = (q.choices || []).find((x) => x.answer === a);
				if (c && !c.pick) answers[q.key] = a;
			}
			preview();
		});
		const end = node('li', 'is-ask-go');
		end.append(go);
		logEl.append(...lines, end);
		logEl.hidden = false;
	}

	// A big event takes a while: 190 matches of 25 frames about 11 s locally since the bulk
	// writer (19 Dec), a league of 420 matches 35 s on the live database before it. So the dots wait as long as Supabase lets a function run (150 s), not their usual 20 s,
	// which gave up while the import carried on, and a second press queued behind the first.
	// One call at a time: a press while one is out is told so
	const WAIT = 170000;
	let out = false;
	async function waitFor(button, call) {
		if (out) { TDC.status(statusEl, 'Still working on the last one. Wait for it to finish.', 'error'); return null; }
		out = true;
		try {
			const work = call();
			if (typeof TDCDots !== 'undefined') TDCDots.serve(button, work, { status: statusEl, leaves: true, timeout: WAIT });
			return await work;
		} finally { out = false; }
	}

	form.addEventListener('submit', (e) => {
		e.preventDefault();
		if (out) { TDC.status(statusEl, 'Still working on the last one. Wait for it to finish.', 'error'); return; }
		link = linkEl.value.trim();
		if (!link) { TDC.status(statusEl, 'Paste a CueScore event’s link first.', 'error'); return; }
		choices = {};
		answers = {};
		preview();
	});

	async function preview() {
		box.replaceChildren();
		TDC.status(statusEl, 'Reading it from CueScore and building it, to show.', '');
		try {
			const r = await waitFor(form.querySelector('button'), () => ask({ link, choices: Object.keys(choices).length ? choices : null,
				answers: Object.keys(answers).length ? answers : null }));
			if (!r) return;   // one still out, and said so
			last = r;
			await readOurs(last.players || []);
		} catch (err) {
			TDC.showSupabaseError(AREA, err, statusEl);
			return;
		}
		TDC.status(statusEl, '', '');
		if ((last.questions || []).length) logAsk(last.questions);
		draw(last);
	}

	// Who each linked or suggested player is here, with their picture (UV, 18 Dec: "the one of
	// ours should be filled and profile ready to be clicked"). Read as the tournament page reads
	// its players' pictures; a person picked on a player's card comes with theirs
	const ours = new Map();   // our player id → { id, display_name, avatar_path, first_name, last_name, player_type, user_id }
	async function readOurs(list) {
		const ids = [...new Set(list.map((p) => p.player_id).filter((id) => id && !ours.has(id)))];
		for (let i = 0; i < ids.length; i += 100) {
			const { data, error } = await supabaseClient.from('tbl_players')
				.select('id, display_name, avatar_path, first_name, last_name, player_type, user_id').in('id', ids.slice(i, i + 100));
			if (error) throw error;
			for (const x of data || []) ours.set(x.id, x);
		}
	}

	// ─── The preview ───
	function draw(r) {
		const e = r.event, rep = r.report || {};
		const names = new Map([...(e.players || []).map((p) => [p.id, p.name]), ...(e.teams || []).map((t) => [t.id, t.name])]);
		const parts = [];

		// Why it cannot come in, first: already here, not supported, or the build's refusal
		const pill = node('div', 'staff-import-said');
		if (r.already) {
			TDCParts.message(pill, 'Already on our site: ' + r.already.name + '.', { hint: 'It came in before, or its matches are there. Save is off.',
				buttons: [opens(r.already.competition_id)] });
			parts.push(pill);
		} else if ((r.problems || []).length) {
			pill.classList.add('is-error');
			TDCParts.message(pill, 'Not supported yet, so Save is off.', { hint: r.problems.join(' ') });
			parts.push(pill);
		} else if ((r.questions || []).length) {
			TDCParts.message(pill, 'Set the log’s questions, then Preview again with these.');
			parts.push(pill);
		} else if (r.error) {
			pill.classList.add('is-error');
			TDCParts.message(pill, 'It cannot come in as it is, so Save is off.', { hint: r.error });
			parts.push(pill);
		}

		parts.push(eventCard(e), counts(e));
		if ((e.notes || []).length) parts.push(notes(e));
		parts.push(...stages(e, rep, names));
		if (e.inner) parts.push(inner(e));
		parts.push(players(r));
		if (r.can_save) {
			const save = node('button', 'btn btn-primary staff-import-save', 'Save');
			save.type = 'button';
			save.addEventListener('click', () => doSave(save));
			parts.push(save, node('p', 'hint', 'Save brings it in as it shows here, and publishes it. It tells nobody.'));
		}
		box.replaceChildren(...parts);
	}

	function eventCard(e) {
		const card = node('section', 'staff-import-event');
		const head = node('h2', null, e.name);
		const days = [e.starts_on, e.ends_on].filter(Boolean).map((d) => TDC.when.date(d));
		const win = e.win ? (e.win.type === 'fixed_frames' ? some(e.win.target, 'frame') + ' a match' + (e.win.draws ? ', draws stand' : '') : 'Race to ' + e.win.target) : '';
		const source = node('a', null, 'On CueScore');
		source.href = e.url || 'https://cuescore.com/tournament/?id=' + e.cuescore_id;
		source.target = '_blank';
		source.rel = 'noopener';
		card.append(head, TDCParts.facts([
			['Dates', [...new Set(days)].join(' – ')],
			['Organiser', e.organiser],
			['CueScore venue', e.venue],
			['Game', e.game ? e.game.label : 'TDC (Error): no game'],
			['Win', win],
			['Format', e.format_label + (e.format === 'groups_knockout' ? ': ' + some(e.groups, 'group') + ', ' + e.through + ' through from each' : '')
				+ (e.format === 'round_robin' && e.meetings > 1 ? ', each pair ' + e.meetings + ' times' : '') + (e.grand_final_reset ? ', with a reset final' : '')
				+ (e.format === 'team_round_robin' ? ': ' + some((e.teams || []).length, 'team') + ', ' + e.team_size + ' a side' + (e.reserves ? ' and up to ' + some(e.reserves, 'reserve') : '') + ', each pair once' : '')],
			['Finished', e.finished ? 'Yes, every match settled' : 'Not yet' + (e.cuescore_status ? ' (CueScore says ' + e.cuescore_status + ')' : '')],
			['Source', source]
		]));
		return card;
	}

	function counts(e) {
		const c = e.counts || {};
		const p = node('p', 'staff-import-counts');
		p.textContent = [e.format === 'team_league' || e.format === 'team_round_robin' ? some(c.teams, 'team') : null, some(c.players, 'player'), some(c.played, 'match', 'matches') + ' played',
			some(c.frames, 'frame'), c.frame_detail ? (c.frame_detail_matches ? 'frame detail on ' + some(c.frame_detail_matches, 'match', 'matches') + ', kept as scores' : 'frame by frame') : 'no frame detail']
			.filter(Boolean).join(' · ');
		return p;
	}

	// What comes in otherwise than CueScore shows it
	function notes(e) {
		const sec = node('section', 'staff-import-stage');
		sec.append(node('h3', null, 'Brought in otherwise than CueScore shows it'));
		const list = node('ul', 'hint');
		for (const n of e.notes) list.append(node('li', null, n));
		sec.append(list);
		return sec;
	}

	// The round where each team played itself, a tournament of its own beside the event (UV, 19 Dec)
	function inner(e) {
		const x = e.inner;
		const sec = node('section', 'staff-import-stage');
		sec.append(node('h3', null, 'And beside it: ' + x.name), TDCParts.facts([
			['Format', some(x.groups, 'group') + ', each a team’s own players, everybody once; no knockout'],
			['Groups', Object.values(x.group_names).join(', ')],
			['Matches', some(x.played, 'match', 'matches') + ' played, one frame each' + (x.matches.length > x.played ? '; ' + some(x.matches.length - x.played, 'pair') + ' CueScore gave nobody, left unplayed' : '')]
		]));
		return sec;
	}

	// A table, CueScore's beside ours; a knockout, round by round
	function stages(e, rep, names) {
		const out = [];
		const table = rep.table || {};
		const hasTable = ['round_robin', 'groups_knockout', 'team_league'].includes(e.format);
		if (hasTable && e.standings.length) {
			const groups = [...new Set(e.standings.map((s) => s.group))].filter((g) => e.format !== 'groups_knockout' || g <= e.groups);
			for (const g of groups) out.push(standings(e, g, groups.length > 1, table));
		}
		const ko = e.matches.filter((m) => !['group', 'league'].includes(m.bracket));
		if (ko.length) out.push(bracket(ko, names));
		return out;
	}

	function standings(e, group, several, table) {
		const sec = node('section', 'staff-import-stage');
		sec.append(node('h3', null, several ? 'Group ' + String.fromCharCode(64 + group) : e.format === 'team_league' ? 'The table' : 'Standings'));
		const t = node('table', 'tdc-table staff-import-table');
		const head = node('tr');
		head.append(...['', e.format === 'team_league' ? 'Team' : 'Player', 'CueScore', 'Ours'].map((w) => { const h = node('th', null, w); h.scope = 'col'; return h; }));
		const thead = node('thead');
		thead.append(head);
		const body = node('tbody');
		const said = (s) => (s ? s.won + '–' + (s.drawn ? s.drawn + '–' : '') + s.lost + ' · ' + s.fw + '–' + s.fl : '–');
		let differ = 0;
		for (const row of e.standings.filter((s) => s.group === group)) {
			const o = table[row.id];
			const ours = o ? { won: o.matches_won, drawn: o.matches_drawn, lost: o.matches_lost, fw: o.frames_won, fl: o.frames_lost, played: o.matches_played } : null;
			const diff = [];
			const note = [];
			if (!ours) diff.push('not in our table');
			else {
				if (ours.played !== row.played) (row.played - ours.played === nilOf(e, row.id) ? note : diff).push('played ' + ours.played + ', CueScore ' + row.played);
				if (ours.won !== row.won || ours.drawn !== row.drawn || ours.lost !== row.lost) diff.push('won–lost differs');
				if ((row.fw || row.fl) && (ours.fw !== row.fw || ours.fl !== row.fl)) diff.push('frames differ');
			}
			const tr = node('tr', diff.length ? 'is-diff' : '');
			const name = node('td', 'is-name', row.name);
			if (diff.length || note.length) name.append(node('span', 'sub', diff.length ? diff.join('; ') : note.join('; ') + ' (a 0–0 nobody played)'));
			tr.append(node('td', 'is-pos', String(row.position || '')), name, node('td', null, said(row)), node('td', null, said(ours)));
			body.append(tr);
			if (diff.length) differ++;
		}
		t.append(thead, body);
		const wrap = node('div', 'table-scroll');
		wrap.append(t);
		sec.append(wrap, node('p', differ ? 'staff-import-differ' : 'hint', differ ? some(differ, 'row') + ' not as CueScore has it.' : 'Ours as CueScore’s: won–lost · frames.'));
		return sec;
	}
	// CueScore's 0–0s nobody played, which its table counts played and ours does not
	const nilOf = (e, id) => e.matches.filter((m) => m.nil && (m.a === id || m.b === id)).length;

	function bracket(ko, names) {
		const sec = node('section', 'staff-import-stage');
		sec.append(node('h3', null, 'Knockout'));
		const label = { main: 'Round', losers: 'Losers’ round', third_place: 'Third place' };
		const rounds = new Map();
		for (const m of ko) {
			const k = m.bracket + ':' + Math.abs(m.round);
			if (!rounds.has(k)) rounds.set(k, []);
			rounds.get(k).push(m);
		}
		for (const [k, list] of rounds) {
			const [b, n] = k.split(':');
			const d = node('details', 'staff-import-round');
			const played = list.filter((m) => m.state === 'played').length;
			d.append(node('summary', null, (b === 'third_place' ? label[b] : label[b] + ' ' + n) + ' · ' + some(list.length, 'match', 'matches') + (played < list.length ? ', ' + played + ' played' : '')));
			for (const m of list.sort((x, y) => x.no - y.no)) {
				const row = node('div', 'staff-import-match');
				const side = (id, won) => node('span', won ? 'is-won' : '', id ? names.get(id) || 'TDC (Error): ' + id : 'Bye');
				const score = m.state === 'played' ? m.sa + '–' + m.sb : m.state === 'award' ? (m.a && m.b ? 'w/o' : 'bye') : m.state === 'open' ? 'to play' : 'not played';
				row.append(side(m.a, m.winner === 'a'), node('span', 'is-score', score), side(m.b, m.winner === 'b'));
				d.append(row);
			}
			sec.append(d);
		}
		return sec;
	}

	// ─── Who each CueScore player is here ───
	function players(r) {
		const sec = node('section', 'staff-import-players');
		const list = r.players || [];
		const tally = list.reduce((a, p) => { const k = choices[p.id] !== undefined ? (choices[p.id] ? 'linked' : 'new') : p.player_id ? p.state : 'new'; a[k] = (a[k] || 0) + 1; return a; }, {});
		sec.append(node('h3', null, 'Players'), node('p', 'hint', [tally.linked && some(tally.linked, 'linked'), tally.suggested && some(tally.suggested, 'suggested'), tally.new && some(tally.new, 'new walk-in')].filter(Boolean).join(' · ') + '. Tap one to change who they are here.'));
		const rows = node('div', 'staff-rows');
		for (const p of list) rows.append(playerRow(p));
		sec.append(rows);
		return sec;
	}

	// The one of ours a row stands for: as read, or as the preview named them (no picture)
	function oursOf(p, chosen) {
		if (!chosen) return null;
		if (ours.has(chosen)) return ours.get(chosen);
		const was = p.player && chosen === p.player_id ? p.player : null;
		return { id: chosen, display_name: was ? was.display_name : 'One of ours', avatar_path: null, user_id: was && was.has_account ? true : null };
	}

	// A row: the one of ours they will be, picture and all (a tap on the picture opens their
	// profile), CueScore's name under it; a new walk-in is CueScore's name alone, no profile yet
	function playerRow(p) {
		const split = ((last.event && last.event.players) || []).find((x) => x.id === p.id && x.for);
		const chosen = choices[p.id] !== undefined ? choices[p.id] : p.player_id;
		const us = oursOf(p, chosen);
		const state = choices[p.id] !== undefined ? (chosen ? 'Your choice' : 'New walk-in') : chosen ? STATE[p.state] : STATE.new;
		const now = node('span', 'staff-import-state is-' + (chosen ? (p.state === 'linked' && choices[p.id] === undefined ? 'linked' : 'suggested') : 'new'), state);
		let words;
		if (us) {
			const pic = TDC.profilePic(TDCParts.face(us.avatar_path, us.display_name), us.id);
			words = TDCParts.person(pic, us.display_name, 'CueScore: ' + p.name + ' · ' + (us.user_id ? 'has account' : 'walk-in'));
		} else words = TDCParts.person(TDCParts.face(null, p.name), p.name, split ? 'A second walk-in on Save, for ' + split.for : 'A new walk-in on Save');
		return TDCParts.openRow(words, now, () => choose(p));
	}

	// A player's card: one of ours, or a new walk-in. Kept for Save, on the page at once; from a
	// question in the log, then the preview again (after)
	function choose(p, after) {
		const then = () => { TDCCard.close(); (after || redraw)(); };
		const body = node('div', 'fd-page');
		body.append(TDCParts.facts([['On CueScore', p.name], ['Their number', String(p.id).startsWith('-') ? 'None: a second person, made in the log' : p.id]]));
		// Who they are now: one of ours, ready to open, or a new walk-in
		const chosen = choices[p.id] !== undefined ? choices[p.id] : p.player_id;
		const us = oursOf(p, chosen);
		if (us) {
			const pic = TDC.profilePic(TDCParts.face(us.avatar_path, us.display_name), us.id);
			body.append(TDCParts.field('Now', TDCParts.person(pic, us.display_name, (us.user_id ? 'has account' : 'walk-in'), { href: '/players/?p=' + encodeURIComponent(us.id) })));
		} else body.append(TDCParts.facts([['Now', 'A new walk-in']]));
		const fresh = node('button', 'btn btn-secondary', 'Make them a new walk-in');
		fresh.type = 'button';
		fresh.addEventListener('click', () => { choices[p.id] = null; then(); });
		const input = TDCParts.input('search', null, { placeholder: 'One of ours, by name', autocomplete: 'off' });
		const results = node('div', 'staff-rows');
		TDCParts.search({
			input, results,
			find: async (typed) => {
				const { data, error } = await TDCStaff.searchPlayers(typed);
				if (error) throw error;
				return data.map((x) => ({ pic: TDCParts.face(x.avatar_path, x.display_name), name: x.display_name, sub: TDCStaff.playerLabel(x).sub, value: x }));
			},
			onPick: (x) => { choices[p.id] = x.id; ours.set(x.id, x); then(); },
			onError: (err) => TDC.showSupabaseError(AREA, err, TDCCard.els.status)
		});
		body.append(TDCParts.field('One of ours', input), results, fresh);
		if (p.player_id && choices[p.id] !== undefined) {
			const back = node('button', 'btn btn-secondary', 'Back to ' + (STATE[p.state] || 'as found').toLowerCase());
			back.type = 'button';
			back.addEventListener('click', () => { delete choices[p.id]; then(); });
			body.append(back);
		}
		TDCCard.open(p.name, body, null);
	}
	// The players list again with the choices made; the rest stands as previewed
	function redraw() {
		const old = box.querySelector('.staff-import-players');
		if (old) old.replaceWith(players(last));
	}

	// ─── Save, then Done ───
	async function doSave(button) {
		// Every player as shown: a row left as found keeps what the preview chose
		const all = {};
		for (const p of last.players) all[p.id] = choices[p.id] !== undefined ? choices[p.id] : p.player_id || null;
		if (out) { TDC.status(statusEl, 'Still working on the last one. Wait for it to finish.', 'error'); return; }
		TDC.status(statusEl, 'Bringing it in.', '');
		let r;
		try {
			r = await waitFor(button, () => ask({ link, choices: all, answers: Object.keys(answers).length ? answers : null, save: true }));
			if (!r) return;
		} catch (err) {
			TDC.showSupabaseError(AREA, err, statusEl);
			return;
		}
		TDC.status(statusEl, '', '');
		done(r);
	}

	function done(r) {
		const rep = r.report;
		const id = rep.competition_id;
		const sec = node('section', 'staff-import-done');
		const pill = node('div', 'staff-import-said is-success');
		TDCParts.message(pill, '✓ ' + r.event.name + ' is on our site.', { hint: some((rep.matches || []).length + ((rep.inner && rep.inner.matches) || []).length, 'match', 'matches') + ' brought in. Nobody was told.',
			buttons: [opens(id)].concat(rep.inner ? [opens(rep.inner.competition_id, 'Open ' + rep.inner.name.split(' · ').pop())] : []) });
		sec.append(pill);
		const fresh = rep.new || [];
		sec.append(node('h3', null, fresh.length ? some(fresh.length, 'new walk-in') : 'No new walk-ins'));
		if (fresh.length) {
			sec.append(node('p', 'hint', 'Each has their own page. When one signs up, connect them on the staff page (Connect), and their history moves to the account.'));
			const rows = node('div', 'staff-import-shares');
			for (const w of fresh) {
				const url = location.origin + '/players/?p=' + encodeURIComponent(w.player_id);
				const row = node('div', 'staff-import-share');
				const a = node('a', null, w.name);
				a.href = url;
				const copy = node('button', 'btn btn-secondary btn-sm', 'Copy link');
				copy.type = 'button';
				copy.addEventListener('click', async () => {
					try { await navigator.clipboard.writeText(url); TDC.status(statusEl, '✓ ' + w.name + '’s link is copied.', 'success'); }
					catch (err) { TDC.error(AREA, 'the link could not be copied: ' + url, err, statusEl); }
				});
				row.append(a, copy);
				rows.append(row);
			}
			sec.append(rows);
		}
		box.replaceChildren(sec);
		linkEl.value = '';
	}
})(), 'StaffImport');

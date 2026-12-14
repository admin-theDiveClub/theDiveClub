// A link an AI wrote (thediveclub.org/ai, where its form is told; UV, 14 Dec;
// docs/design/ai-import.md), opened: the event it holds, filled in as a demo, so
// nothing is saved. What follows the # never leaves the browser.
//
//   TDCAiLink.read(hash)  → the event, ready for the demo's database (tdc_demo_import,
//                           tools/demo-db/demo.sql); throws an Error in the person's words
//                           for what does not add up, naming who is in the match.
//                           Nothing is guessed. tools/demo-db/test.mjs calls it too
//   TDCAiLink.open(hash)  makes it and goes to its page, in place of this one
//
// The draw is made from the link's own matches, not from the seeds: who won match 5 and
// is in match 9 is what joins the two. The numbers of matches and players are labels
// and nothing more (UV, 14 Dec: "You can never rely on a numbering system"): the
// matches are taken in the order they are written, round by round.
//
// Needs, to open: tdc.js, demo.js, match-settings.js, parts/common.js, loader.js.
const TDCAiLink = (() => {
	'use strict';
	const AREA = 'AI import';
	const wrong = (words) => Object.assign(new Error(words), { link: true });   // the link's fault, not the site's
	const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

	// ─── The link's own form ───
	// "#event&name=…&M1=…" → { kind, get(key), keys }
	function parts(hash) {
		let text = String(hash || '').replace(/^#/, '').replace(/&amp;/g, '&');
		if (!text.includes('&') && /%26/.test(text)) text = whole(text);   // all of it escaped, by the app it was sent through
		const [kind, ...rest] = text.replace(/[)\]>*`"'\s]+$/, '').split('&');
		const held = new Map();
		for (const p of rest.filter(Boolean)) {
			const at = p.indexOf('='), key = at < 0 ? p : p.slice(0, at), value = whole(at < 0 ? '' : p.slice(at + 1).replace(/\+/g, ' ')).trim();
			const match = /^m(\d+)$/i.exec(key);
			const name = match ? 'M' + Number(match[1]) : key.toLowerCase();
			if (held.has(name)) throw wrong(match ? 'Match ' + Number(match[1]) + ' is in the link twice.' : '“' + key + '” is in the link twice.');
			held.set(name, value);
		}
		return { kind: kind.toLowerCase(), get: (k) => held.get(k) || '', keys: [...held.keys()] };
	}
	function whole(s) { try { return decodeURIComponent(s); } catch (e) { throw wrong('Part of the link is broken: ' + s.slice(0, 40)); } }

	function event(q) {
		const format = q.get('format').toLowerCase();
		if (format === 'double' || format === 'roundrobin') throw wrong('A ' + (format === 'double' ? 'double elimination' : 'round robin') + ' can’t be opened from a link yet.');
		if (format !== 'single') throw wrong(format ? 'The link’s format is “' + format + '”, which is not one of them.' : 'The link does not say its format.');
		const race = q.get('race').replace('?', ''), date = q.get('date').replace(/^\?$/, '');
		if (race && !/^[1-9]\d{0,2}$/.test(race)) throw wrong('The race is “' + race + '”, which is not a number.');
		if (date && !(/^\d{4}-\d\d-\d\d$/.test(date) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date)) throw wrong('The date is “' + date + '”, which is not a date.');

		// A comma in a name is let through: the next player starts with a number
		const players = new Map();
		for (const p of q.get('players').split(/,(?=\s*\d+\s*\.)/).filter((x) => x.trim())) {
			const m = /^\s*(\d+)\s*\.\s*(.*?)\s*$/.exec(p);
			if (!m) throw wrong('“' + p.trim().slice(0, 40) + '” has no number in the list of players.');
			const no = Number(m[1]);
			if (players.has(no)) throw wrong('Player ' + no + ' is in the list twice: ' + players.get(no) + ' and ' + m[2] + '.');
			players.set(no, m[2] || '?');
		}
		if (players.size < 2) throw wrong('The link has no list of players.');

		// ─── Its matches ───
		const matches = new Map();
		// A match by who is in it, as its number is only the link's own label
		const called = (m) => m.said.map((s) => {
			const of = /^([WL])(\d+)$/.exec(s);
			if (!of) return players.get(Number(s)) || 'player ' + s;
			const from = matches.get(Number(of[2]));
			return 'the ' + (of[1] === 'W' ? 'winner' : 'loser') + ' of ' + (from && !from.said.some((x) => /^[WL]/.test(x)) ? called(from) : 'match ' + of[2]);
		}).join(' v ');
		for (const key of q.keys.filter((k) => /^M\d+$/.test(k))) {
			const no = Number(key.slice(1)), said = q.get(key).replace(/[–—−]/g, '-').replace(/\s/g, '').toUpperCase();
			const m = /^([WL]?\d+)-([WL]?\d+)(?::(.+))?$/.exec(said);
			if (!m) throw wrong('Match ' + no + ' can’t be read: “' + q.get(key) + '”.');
			const score = m[3] || '', frames = /^(\d{1,3})-(\d{1,3})$/.exec(score);
			if (score && !frames && !/^(W-L|L-W)$/.test(score) && !score.includes('?')) throw wrong('Match ' + no + '’s score can’t be read: “' + score + '”.');
			if (frames && Number(frames[1]) === Number(frames[2])) throw wrong(called({ said: [m[1], m[2]] }) + ' is ' + frames[1] + '–' + frames[2] + ', so nobody won it.');
			matches.set(no, { no, said: [m[1], m[2]], score: frames ? [Number(frames[1]), Number(frames[2])] : null,
				won: frames ? (Number(frames[1]) > Number(frames[2]) ? 0 : 1) : score === 'W-L' ? 0 : score === 'L-W' ? 1 : null, why: frames ? null : 'walkover', sides: [], next: null });
		}

		// Where each side comes from: the list of players, or the match before
		const last = new Map();   // a player → the last match they were in, so far
		// As written, but for one that waits for a match written after it: that one first
		const order = [], seen = new Set();
		const take = (m, after) => {
			if (seen.has(m)) return;
			if (after.includes(m)) throw wrong('Matches ' + list(after.slice(after.indexOf(m)).map((x) => x.no)) + ' wait for each other.');
			for (const s of m.said) { const of = /^[WL](\d+)$/.exec(s); if (of && matches.has(Number(of[1]))) take(matches.get(Number(of[1])), after.concat(m)); }
			seen.add(m);
			order.push(m);
		};
		matches.forEach((m) => take(m, []));
		for (const m of order) {
			m.said.forEach((said, i) => {
				const waits = /^([WL])(\d+)$/.exec(said);
				let from = null, type = null, player = null;
				if (waits) {
					from = matches.get(Number(waits[2]));
					type = waits[1] === 'W' ? 'winner_of' : 'loser_of';
					if (!from) throw wrong('Match ' + m.no + ' waits for match ' + Number(waits[2]) + ', which is not in the link.');
					if (from.won !== null) player = from.sides[type === 'winner_of' ? from.won : 1 - from.won].player;
				} else {
					player = Number(said);
					if (!players.has(player)) throw wrong('Match ' + m.no + ' has player ' + player + ', who is not in the list of players.');
					from = last.get(player) || null;
					if (from) {
						const side = from.sides.findIndex((s) => s.player === player);
						// No score, or one that can't be read, and they are in a later match: they won it
						if (from.won === null) { from.won = side; from.why = 'decision'; }
						type = from.won === side ? 'winner_of' : 'loser_of';
					}
				}
				if (type === 'winner_of') {
					if (from.next) throw wrong('Whoever won ' + called(from) + ' is in two matches after it: ' + called(from.next) + ', and ' + called(m) + '.');
					from.next = m;
				}
				if (player !== null) last.set(player, m);
				m.sides.push({ type, from, player });
			});
			const [a, b] = m.sides;
			if (a.player !== null && a.player === b.player) throw wrong(players.get(a.player) + ' is on both sides of one match: ' + called(m) + '.');
		}

		// ─── The shape ───
		// Both from matches they lost: the play-off for third
		const isThird = (m) => m.sides.every((s) => s.type === 'loser_of');
		const third = [...matches.values()].filter(isThird);
		for (const m of matches.values()) {
			const s = !isThird(m) && m.sides.find((x) => x.type === 'loser_of');
			if (s) throw wrong(s.player === null ? 'The loser of ' + called(s.from) + ' is in another match, which a knockout does not have.' : players.get(s.player) + ' is in ' + called(m) + ' after losing ' + called(s.from) + '.');
		}
		const ends = [...matches.values()].filter((m) => !m.next && !third.includes(m));
		if (ends.length > 1) throw wrong('Only the final has no match after it, but these have none: ' + list(ends.map(called)) + '. Every match has to be in the link, the ones still to be played too.');
		const out = [...players.keys()].filter((no) => matches.size && !last.has(no));
		if (out.length) throw wrong(list(out.map((no) => players.get(no))) + (out.length === 1 ? ' is' : ' are') + ' in the list of players but in no match.');
		const final = ends[0];
		if (third.length && (third.length > 1 || !final || third[0].sides.some((s) => !final.sides.some((f) => f.from === s.from)) || third[0].sides[0].from === third[0].sides[1].from)) throw wrong(called(third[third.length - 1]) + ' is between two players who had lost, and not the semi-finals’ losers.');

		// Its places, from the final back: the player printed on top above the other, and
		// a bye for each round somebody came in after the first
		const places = [];
		const height = (m) => 1 + Math.max(0, ...m.sides.map((s) => (s.from ? height(s.from) : 0)));
		const side = (s) => (s.from ? { type: s.type, of: 'M' + s.from.no } : { type: 'entry', player: s.player });
		const place = (m, bracket, round, position, home, away) => places.push({ key: 'M' + m.no, bracket, round, position, home, away,
			score: m.score, winner: m.won === null ? null : m.sides[m.won].player, why: m.won === null || m.score ? null : m.why });
		const bye = (player, round, position) => {
			const key = 'B' + round + '.' + position;
			places.push({ key, bracket: 'main', round, position, home: round > 1 ? bye(player, round - 1, position * 2 - 1) : { type: 'entry', player }, away: null, score: null, winner: player, why: 'bye' });
			return { type: 'winner_of', of: key };
		};
		(function lay(m, round, position) {
			if (!m) return;
			const [home, away] = m.sides.map((s, i) => {
				const below = position * 2 - 1 + i;
				if (s.from) { lay(s.from, round - 1, below); return side(s); }
				return round > 1 ? bye(s.player, round - 1, below) : side(s);
			});
			place(m, 'main', round, position, home, away);
		})(final, final && height(final), 1);
		if (third.length) place(third[0], 'third_place', height(final), 1, ...third[0].sides.map(side));

		const highest = Math.max(0, ...[...matches.values()].flatMap((m) => m.score || []));
		return {
			name: (q.get('name') || 'Tournament').slice(0, 120), date: date || null, third_place: third.length > 0,
			race: Number(race) || highest || null,   // not on the sheet: the most anybody won
			players: [...players].map(([no, name]) => ({ no, name: name.slice(0, 100) })),
			places: places.sort((a, b) => a.round - b.round || a.position - b.position)
		};
	}

	function read(hash) {
		const q = parts(hash);
		if (q.kind === 'event') return event(q);
		if (q.kind === 'match' || q.kind === 'team') throw wrong('A link to a single match can’t be opened yet, only a tournament’s.');
		throw wrong('The link does not start with #event, #match or #team.');
	}

	// ─── Opening it ───
	async function open(hash) {
		const held = read(hash);
		const session = await TDC.getSession(AREA);
		const mine = session ? await TDC.getMyPlayer(AREA, session.user.id, document.getElementById('ai-status')) : TDCDemo.GUEST;
		if (!mine) return;   // getMyPlayer has said why
		const rules = Object.assign({}, TDCMatchDef.DEFAULT_RULES, { max_match_minutes: 0 }, held.race ? { win_condition_target: held.race } : {});
		TDCDemo.ready(session ? Object.assign({ user_id: session.user.id }, mine) : mine, []);
		const { data: id, error } = await supabaseClient.rpc('tdc_demo_import', { p_event: held, p_rules: rules });
		if (error || !id) { TDCDemo.drop(); throw error || new Error('the event was not made and no reason was given.'); }
		TDCLoader.leaving();
		TDCDemo.leave('/competition/?c=' + encodeURIComponent(id), true);
	}
	// On /ai, with something after the #: the page the AI reads stays away, and what is
	// wrong with the link is said in its place
	function start() {
		const said = document.getElementById('ai-said');
		if (!said || location.hash.length < 2) return;
		document.documentElement.dataset.aiLink = '';
		TDCLoader.hold(open(location.hash).catch((e) => {
			if (!e.link) { TDC.showSupabaseError(AREA, e, document.getElementById('ai-status')); return; }
			console.error('[' + AREA + '] the link could not be opened: ' + e.message);
			said.hidden = false;
			TDCParts.message(said, 'This link can’t be opened', { hint: e.message });
		}), 'the event in the link');
	}
	if (typeof document !== 'undefined') {
		start();
		window.addEventListener('hashchange', () => location.reload());   // another link, typed or tapped over this one
	}
	return { read, open };
})();

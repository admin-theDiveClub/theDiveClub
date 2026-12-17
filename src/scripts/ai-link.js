// A link an AI wrote (thediveclub.org/ai, where its form is told; UV, 14 Dec;
// docs/design/ai-import.md), opened: the event it holds, filled in as a demo, so
// nothing is saved. What follows the # never leaves the browser.
//
//   TDCAiLink.read(hash)  → the event, ready for the demo's database (tdc_demo_import,
//                           tools/demo-db/demo.sql). What is odd or left out is never
//                           refused: it opens, and is seen in the draw (UV, 14 Dec). Throws,
//                           in the person's words, only where there is no knockout to open.
//                           tools/demo-db/test.mjs calls it too
//   TDCAiLink.open(hash)  makes it and goes to its page, in place of this one
//
// The link is the scoresheet (UV, 14 Dec: "it's made for humans"): a round at a time, each
// match as the sheet prints it, names and scores and no numbers of its own. A winner is
// printed again in the next round, which is what joins one match to the next.
//
// Needs, to open: tdc.js, demo.js, match-settings.js, parts/common.js, loader.js.
const TDCAiLink = (() => {
	'use strict';
	const AREA = 'AI import';
	const wrong = (words) => Object.assign(new Error(words), { link: true });   // the link's fault, not the site's

	// ─── The link's own form ───
	// "#event&round1=…&name=…" → { kind, get(key), keys }
	function parts(hash) {
		let text = String(hash || '').replace(/^#/, '').replace(/&amp;/g, '&');
		if (!text.includes('&') && /%26/.test(text)) text = whole(text);   // all of it escaped, by the app it was sent through
		const [kind, ...rest] = text.replace(/[)\]>*`"'\s]+$/, '').split('&');
		const held = new Map();
		for (const p of rest.filter(Boolean)) {
			const at = p.indexOf('='), key = at < 0 ? p : p.slice(0, at), value = whole(at < 0 ? '' : p.slice(at + 1).replace(/\+/g, ' ')).trim();
			const name = key.toLowerCase();
			held.set(name, held.get(name) && value ? held.get(name) + ',' + value : held.get(name) || value);   // a round in two parts
		}
		return { kind: kind.toLowerCase(), get: (k) => held.get(k) || '', keys: [...held.keys()] };
	}
	function whole(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }   // a stray %: as it is written

	// A match as the sheet prints it: "Di 4-1 Eve", "Ben - Cy" not played yet, "Di - ?"
	// with a place nobody is in yet, "Ann W-L Ben" won with no score. One that can't be read
	// keeps its words, in the first place
	const WHO = /^(\?*|tbd|tba|(the )?(winner|loser)( of .*)?)$/i;
	function match(text) {
		const said = text.replace(/[–—−]/g, '-').replace(/\s+/g, ' ').trim();
		const m = /^(?:(.*?) )?(\d{1,3}|[WL?]) ?- ?(\d{1,3}|[WL?])(?: (.*))?$/i.exec(said) || /^(?:(.*?) )?(?:-|vs?\.?)()()(?: (.*))?$/i.exec(said);
		if (!m) return { sides: [{ name: WHO.test(said) ? null : said.slice(0, 100) }, { name: null }], score: null, won: null, why: null };
		const [a, b] = [m[2], m[3]].map((x) => x.toUpperCase()), played = /^\d+$/.test(a) && /^\d+$/.test(b);
		return { sides: [m[1] || '', m[4] || ''].map((name) => ({ name: WHO.test(name.trim()) ? null : name.trim().slice(0, 100) })),
			score: played ? [Number(a), Number(b)] : null,
			won: played ? (Number(a) === Number(b) ? null : Number(a) > Number(b) ? 0 : 1) : a === 'W' && b === 'L' ? 0 : a === 'L' && b === 'W' ? 1 : null,
			why: played ? null : 'walkover' };
	}

	const GAMES = Object.keys(TDCMatchDef.SPORTS.cue_sports.disciplines);   // cue sports' disciplines, as the rules keep them: an AI's link is for pool
	function event(q) {
		const double = /double/i.test(q.get('format'));
		if (double || /robin/i.test(q.get('format'))) throw wrong('A ' + (double ? 'double elimination' : 'round robin') + ' can’t be opened from a link yet.');
		// What the event can't hold is left as if the sheet did not say, to be set on its page
		const said = (key, fits) => { const v = q.get(key); return fits(v) ? v : ''; };
		const game = said('game', (v) => GAMES.includes(v.toLowerCase().replace(/[^a-z0-9]/g, ''))).toLowerCase().replace(/[^a-z0-9]/g, '');
		const race = said('race', (v) => /^[1-9]\d{0,2}$/.test(v));
		const date = said('date', (v) => /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(new Date(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v);

		// ─── Its rounds, as printed ───
		const isBye = (m) => m.sides.some((s) => /^bye$/i.test(s.name || ''));
		const read = (key) => q.get(key).split(',').filter((x) => x.trim()).map(match).filter((m) => !isBye(m));
		const rounds = [];
		for (let r = 1; q.keys.includes('round' + r); r++) rounds.push(read('round' + r));
		while (rounds.length && !rounds[0].length) rounds.shift();   // all byes
		if (!rounds.length) throw wrong('The link has no matches in it.');
		const isFor = (a, b) => a !== null && b !== null && a.toLowerCase() === b.toLowerCase();
		for (const m of rounds.flat()) if (isFor(m.sides[0].name, m.sides[1].name)) m.sides[1].name = null;
		// Two players meet once in a knockout: a match still to be played that is printed
		// again in a later round is the same match, still waiting
		const pair = (m) => m.sides.map((s) => (s.name || '').toLowerCase()).sort().join('|');
		const met = new Set();
		rounds.forEach((r, i) => {
			rounds[i] = r.filter((m) => m.sides.some((s) => s.name === null) || m.won !== null || m.score || !met.has(pair(m)));
			r.forEach((m) => met.add(pair(m)));
		});
		while (!rounds[rounds.length - 1].length) rounds.pop();
		// The rounds after the last one printed, still to be known, and in any round the places
		// its matches' winners need and the link does not have
		const blank = () => ({ sides: [{ name: null }, { name: null }], score: null, won: null, why: null });
		for (let i = 0; rounds[i].length > 1 || i < rounds.length - 1; i++) {
			const next = rounds[i + 1] = rounds[i + 1] || [];
			while (next.length < Math.ceil(rounds[i].length / 2)) next.push(blank());
		}
		const third = read('third')[0] || null;

		// Everybody once, as they come in. The same name is the same person
		const players = [], numbers = new Map();
		const numberOf = (name) => {
			const key = name === null ? null : name.toLowerCase();
			if (key !== null && numbers.has(key)) return numbers.get(key);
			players.push({ no: players.length + 1, name: name === null ? '?' : name });
			if (key !== null) numbers.set(key, players.length);
			return players.length;
		};

		// Who comes from which match: whoever is printed again in the next round won the one
		// before it. A match whose winner is printed nowhere goes to the place left for it, in
		// the sheet's order; one who comes from no match had a bye
		rounds.forEach((now, i) => {
			if (!i) return;
			const before = rounds[i - 1], slots = now.flatMap((m) => m.sides);
			const sideOf = (m, name) => m.sides.findIndex((s) => isFor(s.name, name));
			const join = (slot, m) => { slot.from = m; m.to = slot; };
			for (const slot of slots) {
				if (slot.name === null) continue;
				const theirs = before.filter((m) => !m.to && sideOf(m, slot.name) >= 0);
				const m = theirs.find((x) => x.won === sideOf(x, slot.name)) || theirs.find((x) => x.won === null) || theirs[0];
				if (m) join(slot, m);
			}
			before.forEach((m, at) => {
				if (m.to) return;
				const place = (x) => slots.indexOf(x.to);
				const low = Math.max(-1, ...before.slice(0, at).filter((x) => x.to).map(place));
				const high = Math.min(slots.length, ...before.slice(at + 1).filter((x) => x.to).map(place));
				const free = slots.filter((s) => !s.from), between = free.filter((s) => slots.indexOf(s) > low && slots.indexOf(s) < high);
				const slot = between.find((s) => s.name === null) || free.find((s) => s.name === null) || between[0] || free[0];
				join(slot, m);
			});
		});
		const final = rounds[rounds.length - 1][0];
		// A match the link left out, seen in the draw as the one who came from it against "?"
		const leftOut = (s) => (s.from = { sides: [{ name: s.name }, { name: null }], score: null, won: 0, why: 'decision', to: s });
		if (third && rounds.length > 1) {
			const semis = final.sides.map((s) => s.from || leftOut(s));
			const of = semis.find((m) => m.sides.some((s) => isFor(s.name, third.sides[0].name))) || semis.find((m) => !m.sides.some((s) => isFor(s.name, third.sides[1].name)));
			third.sides[0].from = of;
			third.sides[1].from = semis.find((m) => m !== of);
		}

		// Who won a match with no score, from who is printed after it. Not against somebody
		// still to come: that one has not been played
		for (const m of rounds.flat()) {
			const on = m.to ? m.sides.findIndex((s) => isFor(s.name, m.to.name)) : -1;
			if (m.won === null && !m.score && on >= 0 && m.sides[1 - on].name !== null) { m.won = on; m.why = 'decision'; }
		}

		// ─── Its places ───
		// From the final back: the player printed on top above the other, and a bye for
		// somebody who came in at round 2. Nobody has a bye later than that, so whoever comes
		// into a later round from no match had one the link left out: it is drawn, against
		// "?", for the person to see. A place holds who the sheet prints there;
		// where the match before it says somebody else won, the event's page shows it
		// ("The draw has moved on")
		const places = [], keys = new Map();
		const keyOf = (m) => { if (!keys.has(m)) keys.set(m, 'M' + (keys.size + 1)); return keys.get(m); };
		const add = (m, bracket, round, position, home, away, held) => places.push({ key: keyOf(m), bracket, round, position, home, away,
			score: m.score, winner: m.won === null ? null : held[m.won], why: m.won === null || m.score ? null : m.why });
		// Who is in a place: as printed, else whoever the match before it sends
		const holder = (s, loser) => {
			if (s.no) return s.no;
			const m = s.from, sent = m && m.won !== null ? m.sides[loser ? 1 - m.won : m.won] : null;
			if (s.name !== null || !m) return (s.no = numberOf(s.name));
			return sent ? holder(sent) : null;
		};
		const side = (s, loser) => {
			if (!s.from) return { type: 'entry', player: holder(s) };
			const m = s.from, sent = m.won !== null ? holder(m.sides[loser ? 1 - m.won : m.won]) : null, here = holder(s, loser);
			return Object.assign({ type: loser ? 'loser_of' : 'winner_of', of: keyOf(m) }, here && here !== sent ? { player: here } : {});
		};
		const bye = (player, round, position) => {
			const key = 'B' + round + '.' + position;
			places.push({ key, bracket: 'main', round, position, home: round > 1 ? bye(player, round - 1, position * 2 - 1) : { type: 'entry', player }, away: null, score: null, winner: player, why: 'bye' });
			return { type: 'winner_of', of: key };
		};
		rounds.flat().forEach((m) => m.sides.forEach((s) => { if (s.name !== null) holder(s); }));   // numbered in the sheet's order
		(function lay(m, round, position) {
			const [home, away] = m.sides.map((s, i) => {
				const below = position * 2 - 1 + i;
				if (!s.from && round > 2 && s.name !== null) leftOut(s);
				if (s.from) { lay(s.from, round - 1, below); return side(s); }
				return round > 1 ? bye(holder(s), round - 1, below) : side(s);
			});
			add(m, 'main', round, position, home, away, m.sides.map((s) => holder(s)));
		})(final, rounds.length, 1);
		if (third && rounds.length > 1) add(third, 'third_place', rounds.length, 1, ...third.sides.map((s) => side(s, true)), third.sides.map((s) => holder(s, true)));

		const highest = Math.max(0, ...rounds.flat().flatMap((m) => m.score || []));
		return {
			name: (q.get('name') || 'Tournament').slice(0, 120), date: date || null, third_place: !!third, game: game || null,
			race: Number(race) || highest || null,   // not on the sheet: the most anybody won
			players, places: places.sort((a, b) => a.round - b.round || a.position - b.position)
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
		const rules = Object.assign({}, TDCMatchDef.DEFAULT_RULES, { max_match_minutes: 0 }, held.race ? { win_condition_target: held.race } : {}, held.game ? { discipline: held.game } : {});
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

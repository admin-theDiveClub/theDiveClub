// The TV page's sandbox, before the drawing (/sandbox/tv/; UV, 7 Dec: "Lets
// make the competition follow page (the tv page). Show me a design based on
// the new UI"). A look only: nothing here reaches the database.
//
// The page is drawn by the create sandbox's own script (sandbox-create.js: the
// banner, the tiles, the players, the draw, Active only), so what the TV shows
// is the new tournament page's own drawing and not a copy of it; the real TV
// page's script and stylesheet lay it out (competition-tv.js, competition-tv.css).
//
// That script keeps one dummy tournament in this browser (tdc.sandbox.create),
// which /sandbox/ and /sandbox/manage/create/ share. So this page keeps its
// own instead: every read and write of a tdc.sandbox.create key made on this
// page goes to the same key under tdc.sandbox.tv, and UV's sandbox tournament
// is never touched. Then a made-up tournament is put there for the state the
// address asks for, before sandbox-create.js reads it:
//
//   ?state=entries | play | late | done     (play: the first round under way)
//   &players=8 … 32                         (confirmed; byes fill a draw)
//   &format=single | double                 (double: 8, 16 or 32 players)
//   &tables=1                               (the tables' card under the draw)
//   &active=1 | 0                           (Active only; left out, as last set)
//
// Load before sandbox-create.js.
(() => {
	'use strict';
	const FROM = 'tdc.sandbox.create', TO = 'tdc.sandbox.tv';
	const own = (k) => (typeof k === 'string' && k.startsWith(FROM) ? TO + k.slice(FROM.length) : k);
	for (const fn of ['getItem', 'setItem', 'removeItem']) {
		const was = Storage.prototype[fn];
		Storage.prototype[fn] = function (k, ...rest) { return was.call(this, own(k), ...rest); };
	}

	const q = new URLSearchParams(location.search);
	const STATES = ['entries', 'play', 'late', 'done'];
	const state = STATES.includes(q.get('state')) ? q.get('state') : 'play';
	const format = q.get('format') === 'double' ? 'double' : 'single';
	let players = Math.round(Number(q.get('players'))) || 16;
	players = Math.max(4, Math.min(32, players));
	if (format === 'double') players = players <= 8 ? 8 : players <= 16 ? 16 : 32;   // no byes on the losers' side here
	const tables = q.get('tables') === '1';
	window.TDCSandboxTv = { state, format, players, tables, STATES };

	// The TV's sizes from the first paint, so the banner is measured at its place
	document.documentElement.classList.add('tv-on');
	document.documentElement.dataset.tvState = state;

	// Made-up people: display names of every length a card has to hold
	const NAMES = ['Alan', 'Bongani', 'Chen', 'Dineo', 'Edward', 'Fatima', 'Gugu', 'Hendrik', 'Ivy', 'Jabu', 'Karen', 'Lwazi',
		'Mzukulu', 'Nomvula', 'Oscar', 'Pieter', 'Quinton', 'Rethabile', 'Sipho', 'Thandeka', 'Uzair', 'Vusi', 'Wikus', 'Xolani',
		'Yusuf', 'Zanele', 'Christopher', 'Big Mike', 'Nkosinathi', 'Cheeky Tiger', 'Maximilian', 'Sbu', 'Lerato', 'Johan', 'Ayesha', 'Tshepo'];
	const SURNAMES = ['Abrahams', 'Bhengu', 'Wei', 'Dlamini', 'Ellis', 'Fourie', 'Gumede', 'Hugo', 'Isaacs', 'Jele', 'Kotze', 'Luthuli'];
	// The same made-up night every time (a picture compares with the last one)
	let seed = 20261207;
	const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
	const person = (i, status) => ({
		key: 'tv' + (i + 1), kind: 'player', player_id: null, walk_in: i % 5 === 4,
		display_name: NAMES[i % NAMES.length], full_name: NAMES[i % NAMES.length] + ' ' + SURNAMES[i % SURNAMES.length],
		avatar_path: null, rating: i % 5 === 4 ? null : Math.round((4.6 + rnd() * 1.4) * 100) / 100, status, paid: status === 'confirmed' && i % 3 !== 2
	});
	const entries = [];
	for (let i = 0; i < players; i++) entries.push(person(i, 'confirmed'));
	if (state === 'entries') for (let i = players; i < Math.min(players + 4, NAMES.length); i++) entries.push(person(i, 'interested'));

	// The draw, as the sandbox lays it: the draw sheet's seeds by place, byes on the top seeds
	const size = Math.max(format === 'double' ? 4 : 2, 2 ** Math.ceil(Math.log2(players)));
	const rounds = Math.log2(size);
	let sheet = [1];
	while (sheet.length < size) { const n = 2 * sheet.length; sheet = sheet.flatMap((x) => [x, n + 1 - x]); }
	const places = sheet.map((s) => (s <= players ? 'tv' + s : null));

	// Every match in the order a night plays it, with where its two sides come
	// from: { place }, or { of, win } (the winner or the loser of another match).
	// Keys as the sandbox's: k<rounds to the final>-<n>, l<round>-<n>, gf-0.
	const wk = (r) => 'k' + (rounds - r);
	const order = [], src = {};
	const add = (mk, a, b) => { src[mk] = [a, b]; order.push(mk); };
	const winners = (r) => { for (let i = 0; i < size >> (r + 1); i++) add(wk(r) + '-' + i, r ? { of: wk(r - 1) + '-' + 2 * i, win: true } : { place: 2 * i }, r ? { of: wk(r - 1) + '-' + (2 * i + 1), win: true } : { place: 2 * i + 1 }); };
	if (format === 'single') for (let r = 0; r < rounds; r++) winners(r);
	else {
		const lr = 2 * (rounds - 1);
		const losers = (n) => {
			const j = n >> 1, count = n === 1 ? size >> 2 : n % 2 ? size >> (j + 2) : size >> (j + 1);
			for (let i = 0; i < count; i++) {
				if (n === 1) add('l1-' + i, { of: wk(0) + '-' + 2 * i, win: false }, { of: wk(0) + '-' + (2 * i + 1), win: false });
				else if (n % 2 === 0) { const m = size >> (j + 1), at = m === 1 ? 0 : j % 2 ? m - 1 - i : (i + m / 2) % m; add('l' + n + '-' + i, { of: 'l' + (n - 1) + '-' + i, win: true }, { of: wk(j) + '-' + at, win: false }); }
				else add('l' + n + '-' + i, { of: 'l' + (n - 1) + '-' + 2 * i, win: true }, { of: 'l' + (n - 1) + '-' + (2 * i + 1), win: true });
			}
		};
		winners(0);
		for (let r = 1, n = 1; r < rounds || n <= lr; r++) {
			if (n <= lr) losers(n++);
			if (r < rounds) winners(r);
			if (n <= lr) losers(n++);
		}
		add('gf-0', { of: 'k1-0', win: true }, { of: 'l' + lr + '-0', win: true });
	}

	// The night played up to the state asked for: so many matches finished, the
	// next few being played, the rest still to come
	const target = 5, results = {}, went = {};   // went[mk] = { win, lose }: keys, null for nobody
	const sideOf = (s) => ('place' in s ? places[s.place] : went[s.of] ? went[s.of][s.win ? 'win' : 'lose'] : undefined);
	const real = order.filter((mk) => { const [a, b] = src[mk]; return !('place' in a) || (places[a.place] && places[b.place]); }).length;
	const want = state === 'entries' ? [0, 0] : state === 'play' ? [Math.round(real * 0.3), 4] : state === 'late' ? [real - 3, 1] : [real, 0];
	let done = 0, live = 0;
	for (const mk of order) {
		const [a, b] = src[mk].map(sideOf);
		if (a === undefined || b === undefined) continue;                                   // a side still to be decided
		if (!a || !b) { went[mk] = { win: a || b || null, lose: null }; continue; }      // a bye: its player through, nobody beaten
		if (done < want[0]) {
			const home = rnd() < 0.6, lost = Math.floor(rnd() * target);
			results[mk] = { sides: [a, b], started: true, home: home ? target : lost, away: home ? lost : target, lag: rnd() < 0.5 ? 'home' : 'away', published: true, award: null };
			went[mk] = { win: home ? a : b, lose: home ? b : a };
			done++;
		} else if (live < want[1]) {
			results[mk] = { sides: [a, b], started: true, home: Math.floor(rnd() * target), away: Math.floor(rnd() * target), lag: 'home', published: false, award: null };
			live++;
		}
	}

	const today = new Date(), pad = (n) => String(n).padStart(2, '0');
	const event = {
		picture: null, name: 'Friday Super Comp', season: 'Summer Series', recurring: true,
		date: today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate()), time: '19:00',
		discipline: '8ball', win_type: 'race_to', target, minutes: 45, team_size: 1,
		format: format === 'double' ? 'double_elimination' : 'single_elimination',
		venues: [{ id: 'tv-venue', name: 'The Dive Club' }], tables: [1, 2, 3, 4, 5, 6],
		officials: [{ player_id: 'tv-director', display_name: 'Thabo', avatar_path: null, full_name: 'Thabo Mokoena', role: 'director', role_name: 'Tournament director', rank: 100 }],
		entries, max_entries: 32, entry_fee: 50, entry_mode: 'interested', listed: true,
		progression: 'automatic', auto_start: true, play: 'singles', max_reserves: 0, short_code: 'FRIDAY',
		status: state === 'entries' ? 'open' : state === 'done' ? 'complete' : 'in_progress',
		draw: state === 'entries' ? null : { places }, results
	};
	window.TDCSandboxTv.event = event;   // handed to the TV's script as the tournament page would (sandbox-tv.js)
	try {
		localStorage.setItem(FROM, JSON.stringify(event));
		localStorage.setItem(FROM + '.rounds', '0');     // always the bracket
		localStorage.setItem(FROM + '.view', 'entries');   // the two lists, while they show
		localStorage.setItem(FROM + '.active-players', '0');
		if (q.has('active')) localStorage.setItem(FROM + '.active', q.get('active') === '1' ? '1' : '0');
	} catch (e) {
		console.error('[TV sandbox] the made-up tournament could not be kept in this browser, so the page draws an empty one.', e);
	}
})();

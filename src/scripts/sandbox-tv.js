// The TV page's sandbox, after the drawing (/sandbox/tv/; UV, 7 Dec). A look
// only: the real page is /competition/tv/ (docs/systems/competition.md, "The
// TV page"), and everything the TV shows and does is that page's own script
// (competition-tv.js) and stylesheet (competition-tv.css), so the look cannot
// drift from it. Here sandbox-create.js has drawn the tiles, the players and
// the draw into this page's boxes, on the made-up tournament
// sandbox-tv-seed.js put there; this hands that tournament to the TV's script
// as the tournament page would (the banner's view), and adds the sandbox's own
// strip of choices (state, players, format, tables), which shows while the
// mouse moves and is no part of the design.
//
// Load after sandbox-tv-seed.js, sandbox-create.js and competition-tv.js.
(() => {
	'use strict';
	const AREA = 'TV sandbox';
	const S = window.TDCSandboxTv;
	const statusEl = document.getElementById('mg-status'), panel = document.getElementById('tv-panel');
	if (!S) { TDC.error(AREA, 'the made-up tournament was not set up (sandbox-tv-seed.js did not run).', null, statusEl); return; }
	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};
	document.documentElement.classList.toggle('tv-tables', S.tables);

	/* ---------- The sandbox's choices ---------- */
	const go = (key, value) => { const q = new URLSearchParams(location.search); q.set(key, value); location.search = q.toString(); };
	const group = (name, key, now, options) => {
		const g = node('div', 'tv-panel-group'), chips = node('div', 'mg-chips');
		g.append(node('span', 'tv-panel-name', name), chips);
		for (const [value, words] of options) {
			const b = node('button', 'mg-chip' + (String(now) === String(value) ? ' is-on' : ''), words);
			b.type = 'button';
			b.dataset.noDots = '';
			b.addEventListener('click', () => go(key, value));
			chips.append(b);
		}
		return g;
	};
	panel.append(
		group('State', 'state', S.state, [['entries', 'Entries open'], ['play', 'Under way'], ['late', 'Semi-finals'], ['done', 'Finished']]),
		group('Players', 'players', S.players, S.format === 'double' ? [[8, '8'], [16, '16'], [32, '32']] : [[8, '8'], [12, '12'], [16, '16'], [24, '24'], [32, '32']]),
		group('Format', 'format', S.format, [['single', 'Single'], ['double', 'Double']]),
		group('Tables', 'tables', S.tables ? 1 : 0, [[0, 'Off'], [1, 'On']])
	);

	/* ---------- The made-up tournament, as the tournament page gives it ---------- */
	try {
		const e = S.event, [y, m, d] = e.date.split('-').map(Number);
		TDCTv.show({
			view: { picture: e.picture, name: e.name, series: e.season, day: new Date(y, m - 1, d), time: e.time, venues: e.venues.map((v) => v.name),
				officials: e.officials, status: e.status, code: 'T-' + e.short_code },
			cid: 'sandbox', entryMode: e.entry_mode, league: false
		});
	} catch (err) {
		TDC.error(AREA, 'the made-up tournament could not be shown.', err, statusEl);
	}
})();

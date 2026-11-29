// A tournament's table (round robin, groups, Swiss; 28 Nov;
// docs/systems/tournaments.md, "Round robin"). UV: "Every format will carry
// its own view. The follow page and draw page should reflect that." A table
// format's draw page shows this where a knockout shows its bracket.
//
// The counts come from tdc_tournament_table (one row per player per group,
// counted from settled matches: 3 for a win, 1 for a draw); the columns and
// what ranks them are the director's (the league's standings builder, scope
// 'entrant', tbl_league_standing_columns.tournament_id), worked out by
// TDCStandings exactly as a league's Standings tab is. A signed-out visitor
// cannot read the columns, so they see the defaults, the same as a
// tournament nobody has changed.
//
// TDCTournamentTable.draw(box, tournamentId, { signedOut, statusEl, pools })
// reads and draws (pools: only those groups); returns false when a read
// failed (said on the page). read() gives each group ranked, for the
// knockout made from them.
//
// Needs: tdc.js, league-standings-def.js (TDCStandings), league.css.

const TDCTournamentTable = (() => {
	const AREA = 'Table';
	const S = TDCStandings;

	// The defaults, as private.tdc_seed_tournament_standing_columns makes them.
	const DEFAULTS = [
		['Played', [{ t: 'var', v: 'matches_played' }], null],
		['Won', [{ t: 'var', v: 'matches_won' }], null],
		['Drawn', [{ t: 'var', v: 'matches_drawn' }], null],
		['Lost', [{ t: 'var', v: 'matches_lost' }], null],
		['FW', [{ t: 'var', v: 'frames_won' }], 3],
		['FL', [{ t: 'var', v: 'frames_lost' }], null],
		['+/-', [{ t: 'var', v: 'frames_won' }, { t: 'op', v: '-' }, { t: 'var', v: 'frames_lost' }], 2],
		['Points', [{ t: 'var', v: 'points' }], 1]
	].map(([name, equation, rank], i) => ({
		id: 'd' + i, name, equation, decimals: 0, rank_priority: rank, higher_first: true, position: i + 1
	}));

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	function avatar(path, name) {
		const box = node('span', 'person-pic');
		const url = TDC.pictureUrl('player-avatars', path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			box.append(img);
		} else {
			box.textContent = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		}
		return box;
	}

	function rankedBy(cols) {
		const by = cols.filter((c) => c.rank_priority).sort((a, b) => a.rank_priority - b.rank_priority);
		if (!by.length) return 'Not ranked yet: whoever runs the tournament chooses what decides the order.';
		return 'Ranked by ' + by.map((c) => c.name + (c.higher_first ? '' : ' (lowest first)')).join(', then ') + '.';
	}

	// A group's letter: A, B, C… (pool 1 is A).
	const letter = (pool) => String.fromCharCode(64 + Number(pool));

	function table(rows, cols, signedOut) {
		const t = node('table', 'tdc-table sd-table');
		const thead = node('thead');
		const hr = node('tr');
		const pic = node('th', 'sd-pic');
		pic.setAttribute('aria-label', 'Picture');
		hr.append(node('th', 'num sd-rank', '#'), pic, node('th', 'sd-name', 'Player'));
		for (const c of cols) hr.append(node('th', 'num', c.name));
		thead.append(hr);
		const body = node('tbody');
		rows.forEach((r, i) => {
			const tr = node('tr', i % 2 ? 'sd-alt' : null);
			const p = node('td', 'sd-pic');
			p.append(TDC.profilePic(avatar(r.avatar_path, r.name), signedOut ? null : r.player_id));
			const name = node('td', 'sd-name');
			if (signedOut) name.textContent = r.name;
			else {
				const a = node('a', null, r.name);
				a.href = '/players/?p=' + encodeURIComponent(r.player_id);
				name.append(a);
			}
			tr.append(node('td', 'num sd-rank', r.rank === null ? '–' : String(r.rank)), p, name);
			for (const c of cols) tr.append(node('td', 'num', S.shown(r.values[c.id], c.decimals)));
			body.append(tr);
		});
		t.append(thead, body);
		const wrap = node('div', 'table-scroll sd-scroll');
		wrap.append(t);
		return wrap;
	}

	// Every group ranked on its own; returns { pools: Map(pool -> ranked rows), cols }.
	async function read(tournamentId, signedOut, statusEl) {
		const [counts, columns] = await Promise.all([
			supabaseClient.rpc('tdc_tournament_table', { p_tournament_id: tournamentId }),
			signedOut ? Promise.resolve({ data: null })
				: supabaseClient.from('tbl_league_standing_columns')
					.select('id, name, equation, decimals, rank_priority, higher_first, position')
					.eq('tournament_id', tournamentId).eq('scope', 'entrant').order('position')
		]);
		if (counts.error) { TDC.showSupabaseError(AREA, counts.error, statusEl); return null; }
		if (columns.error) { TDC.showSupabaseError(AREA, columns.error, statusEl); return null; }
		const cols = columns.data && columns.data.length ? columns.data : DEFAULTS;
		const pools = new Map();
		for (const r of counts.data || []) {
			if (!pools.has(r.pool)) pools.set(r.pool, []);
			pools.get(r.pool).push({ name: r.display_name || 'Player', player_id: r.player_id, entrant_id: r.entrant_id, avatar_path: r.avatar_path, stats: r.vars || {} });
		}
		for (const [k, list] of pools) pools.set(k, S.rank(list, cols));
		return { pools, cols };
	}

	// pools: only these groups (a part of the draw shown alone), else all.
	async function draw(box, tournamentId, { signedOut = false, statusEl = null, pools = null } = {}) {
		const got = await read(tournamentId, signedOut, statusEl);
		if (!got) return false;
		const parts = [];
		const all = [...got.pools.keys()].sort((a, b) => a - b);
		const keys = pools ? all.filter((k) => pools.includes(Number(k))) : all;
		if (!keys.length) parts.push(node('div', 'empty', 'Nobody to show yet.'));
		for (const k of keys) {
			const sec = node('section', 'tt-group');
			// A group's heading only when there is more than one.
			if (all.length > 1) sec.append(node('h2', 'bracket-round-name tt-group-name', 'Group ' + letter(k)));
			sec.append(table(got.pools.get(k), got.cols, signedOut));
			parts.push(sec);
		}
		parts.push(node('p', 'sd-key tt-key', rankedBy(got.cols)));
		const snap = box.childNodes.length ? TDC.liveSnapshot(box) : null;
		box.replaceChildren(...parts);
		if (snap) TDC.liveFade(box, snap);
		return true;
	}

	return { draw, read, letter, DEFAULTS };
})();

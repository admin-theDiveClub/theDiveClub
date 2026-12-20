// A championship's page (/championship/?c=<id>; UV, 19 Dec;
// docs/systems/tournaments.md, "Championships"), laid out as an event's page
// is: what affects everything under it, then the players, then the events.
//
//   The banner     the pool table (TDCBanner), the championship's name alone
//                  for now (UV: "In the banner, just the Championship Name").
//                  A tap on the name opens the name card (TDCCard.name), as
//                  an event's banner does (UV, 20 Dec: "same functionality
//                  page-wide as competitions page"): whoever runs it saves
//                  there, outlined in green once as the page opens; anybody
//                  else opens it locked
//   The tree       inside the banner, on the cloth under the name
//                  (TDCBanner's under), in place of the event's four tiles, a
//                  filter alone: a line down from the name to a card of its
//                  events, and from that one to a card of their seasons, each
//                  season once (UV, 20 Dec: "move the filter tree into the
//                  banner section"; "all filter cards inside the banner like I
//                  asked"; "connect card from banner heading to event group";
//                  "each group of
//                  filters in a card with a single in and out connector"; "only
//                  list unique seasons"), as the list's tree on /competitions/
//                  (TDCRuleTree.wide, levels). Every option a card's button,
//                  filled when chosen, one in each card; a tap on the chosen
//                  one lets it go. Both chosen, an event of that name in that
//                  season. A season the chosen event never had is faded, and
//                  choosing that event lets it go (the rule tree's "lower
//                  cards faded until the one above lets them play")
//   The standings  in place of the players: each player's own frames across
//                  the events the tree lets through, FP, FL, FW and Win %,
//                  ranked by FW, then Win %, then FP (UV: frames alone, to
//                  leave points and matches out for now)
//   The events     in place of the draw: an event card for each event the
//                  tree lets something through of (TDCEventCard), newest
//                  first. A tap opens its pop-up, those seasons as event cards,
//                  each turning to its summary, or with one season that
//                  season's summary (UV, 19 Dec); a hold slides it up, its
//                  details left empty until a way to fill them is described
//                  for every event card (UV)
//
// An event's name and its season are the ones its own banner shows: a
// tournament's its name over its series' name, a league season's its league's
// name over the season's (competition.js, bannerView). The tree's events are
// those names, each once, newest first; its seasons each once across them all,
// newest first.
//
// Two reads, at once: tdc_championship_view (the championship, its series and
// events, and whether you run it) and tdc_championship_frames (each player's
// frames in each event). Choosing in the tree reads nothing: the page adds up
// what is let through. After a write both are read again.
//
// Needs: tdc.js, ring-status.js, credits-card.js, parts/common.js (the
// layout's), poster-words.js, pool-sim.js, sport-icons.js, parts/card.js,
// parts/banner.js, parts/rule-tree.js, parts/event-card.js.
(() => {
	'use strict';
	const AREA = 'Championship';
	const el = (id) => document.getElementById(id);
	const els = {
		title: el('ch-title'), status: el('ch-status'), bannerStep: el('mg-sport-step'), banner: el('mg-sports'),
		tree: el('ch-tree'), standingsStep: el('ch-standings-step'), standings: el('ch-standings'),
		eventsStep: el('ch-events-step'), events: el('ch-events')
	};
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) { TDC.error(AREA, 'the championship page is missing expected elements: ' + missing.join(', ')); return; }

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const CHID = new URLSearchParams(location.search).get('c');
	const ALL = 'all';

	let EVENTS = [];   // every event: { id, kind, name, season, status, day, picture, href }
	let FRAMES = [];   // tdc_championship_frames' rows
	let event = ALL;   // the event's name chosen in the tree, or all
	let season = ALL;  // the season chosen in the tree, or all
	let treeBox = null;
	let NAME = '';     // the championship's name
	let RUNS = false;  // whoever runs it (tdc_championship_view's i_run_it: the site owner, for now)

	/* ---------- The pop-up cards ----------
	   The shared card (parts/card.js), locked for anybody who does not run the
	   championship, as an event's are (competition.js) */
	TDCCard.area = AREA;
	TDCCard.lock = { line: () => (RUNS ? '' : 'Only the people running this championship can change it.') };
	const write = TDCCard.writer(AREA, () => load(true));
	function nameCard() {
		TDCCard.name('Championship name', { value: NAME, label: 'The championship’s name', what: 'championship',
			save: (name, status) => write(status, () => TDCCard.call('tdc_set_championship_name', { p_championship_id: CHID, p_name: name })) });
	}

	/* ---------- The events, as their banners name them ---------- */
	function eventsOf(view) {
		const out = [];
		for (const s of view.series || []) {
			const league = s.called === 'league';
			for (const c of s.events || []) {
				const path = league ? s.picture_path : c.picture_path;
				out.push({
					id: c.competition_id,
					kind: league ? 'league' : 'tournament',
					name: league ? s.name : c.name,
					season: league ? c.name : (s.name && s.name !== c.name ? s.name : ''),
					status: c.status,
					day: c.starts_on || '',
					// Its own, else its venue's (UV, 19 Dec: "Let all events inherit venue pic")
					picture: path ? TDC.pictureUrl(league ? 'league-pictures' : 'tournament-pictures', path) : TDCEventCard.venuePicture(c.venues),
					href: '/competition/?c=' + encodeURIComponent(c.competition_id)
				});
			}
		}
		return out.sort((a, b) => b.day.localeCompare(a.day) || a.name.localeCompare(b.name));
	}
	// Whether an event is let through by what the tree has chosen
	const through = (e) => (event === ALL || e.name === event) && (season === ALL || e.season === season);

	/* ---------- The tree ---------- */
	// The events' names, each once, newest first (EVENTS is), and their
	// seasons, each once, newest first; an event with no season name adds none
	const once = (list) => [...new Set(list)];
	const namesOf = () => once(EVENTS.map((e) => e.name));
	const seasonsOf = () => once(EVENTS.map((e) => e.season).filter(Boolean));
	const holds = (name, s) => EVENTS.some((e) => e.name === name && e.season === s);
	const T = TDCRuleTree;
	// A card's options, each a card's button (as the list's tree, competitions.js)
	function options(list, said) {
		const box = node('div', 'cl-options');
		box.setAttribute('role', 'group');
		box.setAttribute('aria-label', said);
		box.append(...list.map((v) => { const b = T.button(v, v, 'Show ' + v + ' alone'); b.dataset.value = v; return b; }));
		return box;
	}
	let eventCard = null, seasonCard = null;
	function drawTree() {
		const names = namesOf(), seasons = seasonsOf();
		eventCard = names.length ? T.wide('event', '', options(names, 'Event')) : null;
		seasonCard = seasons.length ? T.wide('season', '', options(seasons, 'Season')) : null;
		treeBox = T.levels('', [eventCard, seasonCard].filter(Boolean).map((card) => ({ wide: card })));
		treeBox.querySelector('.mg-breaks-head')?.remove();
		treeBox.addEventListener('click', (ev) => {
			const b = ev.target.closest('button[data-value]');
			if (!b || b.disabled) return;
			if (eventCard && eventCard.contains(b)) {
				event = event === b.dataset.value ? ALL : b.dataset.value;
				if (event !== ALL && season !== ALL && !holds(event, season)) season = ALL;
			} else season = season === b.dataset.value ? ALL : b.dataset.value;
			drawChosen();
		});
		els.tree.replaceChildren(treeBox);
	}
	// The chosen one in each card filled; a card with one chosen lit, and the
	// line into it; a season the chosen event never had faded
	function paintTree() {
		for (const [card, v] of [[eventCard, event], [seasonCard, season]]) {
			if (!card) continue;
			card.querySelectorAll('button[data-value]').forEach((b) => {
				const on = b.dataset.value === v;
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
				if (card === seasonCard) b.disabled = event !== ALL && !holds(event, b.dataset.value);
			});
			card.classList.toggle('is-on', v !== ALL);
		}
		treeBox.querySelectorAll('.mg-break-lines path').forEach((p) => p.classList.toggle('is-on', (p.dataset.key === 'event' ? event : season) !== ALL));
	}

	/* ---------- The standings ---------- */
	const rate = (r) => (r.fp ? r.fw / r.fp : 0);
	function drawStandings(shown) {
		const ids = new Set(shown.map((e) => e.id));
		const by = new Map();
		for (const f of FRAMES) {
			if (!ids.has(f.competition_id)) continue;
			if (!by.has(f.key)) by.set(f.key, { key: f.key, name: f.name || '', picture: f.picture || null, player_id: f.player_id || null, fp: 0, fw: 0 });
			const r = by.get(f.key);
			r.fp += f.fp;
			r.fw += f.fw;
		}
		const rows = [...by.values()].sort((a, b) => b.fw - a.fw || rate(b) - rate(a) || b.fp - a.fp || a.name.localeCompare(b.name));
		const level = (a, b) => a.fw === b.fw && a.fp === b.fp;   // the same FW and FP: the same Win % too

		const wrap = node('div', 'mg-entity-sides mg-standings');
		const t = node('table', 'mg-standings-table');
		t.setAttribute('aria-label', 'Standings');
		const hr = node('tr');
		[['#', ''], ['Player', 'mg-standings-who'], ['FP', ''], ['FL', ''], ['FW', ''], ['Win %', '']].forEach(([h, cls], i) => {
			const th = node('th', cls, h);
			th.scope = 'col';
			if (i > 1) th.title = { FP: 'Frames played', FL: 'Frames lost', FW: 'Frames won', 'Win %': 'Frames won, out of those played' }[h];
			hr.append(th);
		});
		const head = node('thead');
		head.append(hr);
		const body = node('tbody');
		if (!rows.length) {
			const tr = node('tr'), td = node('td', 'mg-entity-none', 'Nobody yet');
			td.colSpan = 6;
			tr.append(td);
			body.append(tr);
		}
		let place = 0;
		rows.forEach((r, n) => {
			place = n && level(rows[n - 1], r) ? place : n + 1;   // level rows share a place (1, 2, 2, 4)
			const tr = node('tr', 'is-in');
			const who = node('td', 'mg-standings-who'), inner = node('span', 'mg-standings-person'), face = node('span', 'mg-entity-face');
			face.append(TDCParts.face(r.picture, r.name, { lazy: true }));
			inner.append(r.player_id ? TDC.profilePic(face, r.player_id) : face, node('span', 'mg-entity-display', r.name));
			who.append(inner);
			tr.append(node('td', 'mg-standings-rank', String(place)), who,
				node('td', '', String(r.fp)), node('td', '', String(r.fp - r.fw)), node('td', 'mg-standings-pts', String(r.fw)),
				node('td', '', Math.round(rate(r) * 100) + '%'));
			body.append(tr);
		});
		t.append(head, body);
		wrap.append(t);
		els.standings.replaceChildren(wrap);
	}

	/* ---------- The events ---------- */
	const SAID = () => TDCPosterWords.STATUS;
	// An event card for each event (UV, 19 Dec: "Using the highest parent for
	// each event"), its seasons the tree lets through in its pop-up as event
	// cards too, newest first, each turning to its summary; with one season,
	// a tap opens that season's summary at once (TDCEventCard.opened). The card's colour by the site's rule for an event,
	// from the liveliest season (TDCEventCard.liveliest); its picture the newest
	// season's with one
	function popUp(name, seasons) {
		TDCEventCard.opened(name, seasons.map((e) => ({
			kind: e.kind, name: e.season || e.name, status: e.status, said: SAID()[e.status] || '', picture: e.picture, href: e.href,
			title: e.season ? e.name + ' · ' + e.season : e.name
		})), { area: AREA });
	}
	function drawEvents(shown) {
		const grid = node('div', 'ev-grid');
		if (!shown.length) grid.append(node('p', 'mg-entity-none', 'Nothing yet'));
		const by = new Map();
		for (const e of shown) {   // newest first already, so each event where its newest season is
			if (!by.has(e.name)) by.set(e.name, []);
			by.get(e.name).push(e);
		}
		grid.append(...[...by].map(([name, seasons]) => {
			const top = TDCEventCard.liveliest(seasons), pic = seasons.find((e) => e.picture);
			return TDCEventCard.make({ kind: seasons[0].kind, name, status: top.status, said: SAID()[top.status] || '', picture: pic ? pic.picture : null, details: [] },
				{ onTap: () => popUp(name, seasons) });
		}));
		els.events.replaceChildren(grid);
	}

	/* ---------- What the tree lets through ---------- */
	function drawChosen() {
		try {
			paintTree();
			const shown = EVENTS.filter(through);
			drawStandings(shown);
			drawEvents(shown);
		} catch (e) { TDC.error(AREA, 'the championship could not be drawn.', e, els.status); }
	}

	/* ---------- The banner ---------- */
	// The pool table, the name alone: nothing else is given, and its
	// picture, status and QR are left out by the page's stylesheet
	// (championship.css). The name opens its card; the rest of it nothing yet
	const bannerView = () => ({ picture: null, name: NAME, series: '', day: null, time: '', venues: [], officials: [], status: 'complete', qr: location.href, code: '', placeholders: false });
	async function drawBanner() {
		els.bannerStep.hidden = false;
		await TDCBanner.mount({ list: els.banner, step: els.bannerStep, area: AREA, statusEl: els.status, shadows: true, under: els.tree,
			onPart: (part) => { if (part === 'name') nameCard(); } }, bannerView());
		// What can be tapped, shown once, for whoever runs it (TDCParts.cueTaps)
		if (RUNS) TDCParts.cueTaps([els.banner.querySelector('.mg-sport.is-banner .mg-event')], 'championship');
	}

	/* ---------- Reading it ---------- */
	// Both reads at once. The first time, a link that finds nothing says so
	// on the page; after a write (again) every failure is thrown, for the
	// card's write to say
	async function load(again) {
		const [view, frames] = await Promise.all([
			supabaseClient.rpc('tdc_championship_view', { p_championship_id: CHID }),
			supabaseClient.rpc('tdc_championship_frames', { p_championship_id: CHID })
		]);
		if (view.error) throw view.error;
		if (frames.error) throw frames.error;
		if (!view.data) {
			if (again) throw new Error('the championship could not be read again.');
			// Not there, or nothing in it a stranger may see
			const session = await TDC.getSession(AREA);
			TDC.error(AREA, session ? 'there is no championship at this link.' : 'there is nothing here to see signed out. Sign in, or check the link.', null, els.status);
			return;
		}
		if (!view.data.championship || !Array.isArray(view.data.series) || !Array.isArray(frames.data)) {
			if (again) throw new Error('the championship came back in a shape this page does not know.');
			TDC.error(AREA, 'the championship came back in a shape this page does not know.', { view: view.data, frames: frames.data }, els.status);
			return;
		}
		NAME = view.data.championship.name;
		RUNS = view.data.championship.i_run_it === true;
		document.title = NAME + ' — The Dive Club';
		els.title.textContent = NAME;
		EVENTS = eventsOf(view.data);
		FRAMES = frames.data;
		// A choice the events no longer have is let go
		if (!namesOf().includes(event)) event = ALL;
		if (!seasonsOf().includes(season) || (event !== ALL && !holds(event, season))) season = ALL;
		// The tree first: the banner is laid out round it
		drawTree();
		if (again) TDCBanner.draw(bannerView());
		else {
			try { await drawBanner(); }
			catch (e) { TDC.error(AREA, 'the pool table could not be drawn.', e, els.status); }
		}
		els.standingsStep.hidden = els.eventsStep.hidden = false;
		drawChosen();
	}

	TDCLoader.hold((async () => {
		if (!CHID) { TDC.error(AREA, 'this link names no championship (?c= is missing).', null, els.status); return; }
		try { await load(false); }
		catch (e) { TDC.showSupabaseError(AREA, e, els.status); return; }
		// Drawn: the loading screen goes, without waiting for its pictures or
		// the nav's reads (UV, 20 Dec)
		TDCLoader.shown();
	})(), 'Championship');
})();

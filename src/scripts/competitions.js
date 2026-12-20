// Leagues and tournaments, one list (/competitions/; 8 Dec,
// docs/design/new-ui.md §6; docs/design/competitions.md §11.1). The way into
// a league or a tournament; /leagues/ and /tournaments/ forward here.
//
// One call, tdc_competitions_list (migrations 20261208064541,
// 20261211154432): the league seasons and tournaments this account runs or
// is in, under Yours, and every one Visible to public, under Public (UV,
// 11 Dec: "visible to public should mean visible to public"), each in one
// shape. Signed out (UV, 11 Dec), the public ones only, and no Yours. Each
// event at the top is one event card (TDCEventCard.cards; UV, 19 Dec: "Using
// the highest parent for each event"): a championship, a league or a
// tournament's series, its colour by the site's rule for an event. A tap opens
// its pop-up, what is under it as event cards too (UV: "All events should
// share the modular card design"), each turning to the way to its page.
//
// What shows is chosen in the browser from that one answer: the search (name,
// season, venue) and the tree (UV, 20 Dec: "all 5 sports will lead into one
// spot and then from that spot, we split into championships, leagues, etc."):
// the five sports in one card and the clubs in another beside it, a line down
// from each to a card holding Championships, Leagues and Tournaments, the three
// kinds of event card. One of each may be chosen, a tap
// on the chosen one letting it go; nothing chosen shows everything. A sport is an event's discipline's (TDCMatchDef). Every
// status shows (the switches and the racks were taken off, UV, 20 Dec).
// The tree's choice is kept in this browser and in the address (UV, 20 Dec:
// "Coming back ... means we pre-fill the filter according to what was selected
// before"): ?sport=<key>&club=<venue id>&show=<kind>, the home page's pop-ups sending sport and show
// (parts/find.js, "Go to all"), so arriving from a sport sets it.
//
// Championships first (UV, 19 Dec): a card each for those the choices leave
// something of, its pop-up listing only that. A league or a series goes under
// Yours if anything under it is yours, else under Public.
//
// Needs: tdc.js, ring-status.js, match-settings.js (the disciplines' sports),
// competition-settings.js (a season's formats), poster-words.js (a
// tournament's words), sport-icons.js (the sports' names, in order),
// parts/common.js, parts/venue.js (a club's picture), parts/rule-tree.js (the tree), parts/squares.js, parts/card.js, parts/event-banner.js (a status's words),
// parts/event-card.js.

(() => {
	'use strict';
	const AREA = 'Competitions';
	const el = (id) => document.getElementById(id);
	const els = {
		search: el('cl-search'), tree: el('cl-tree'), msg: el('cl-msg'),
		champs: el('cl-champs'), champCount: el('cl-champ-count'),
		mine: el('cl-mine'), mineCount: el('cl-mine-count'), open: el('cl-open'), openCount: el('cl-open-count'),
		run: el('cl-run'), status: el('cl-status')
	};
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) { TDC.error(AREA, 'the list page is missing expected elements: ' + missing.join(', ')); return; }

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

	/* ---------- What shows ---------- */
	const KEEP = 'tdc.competitions.';
	const kept = (key, fallback) => {
		try { const v = localStorage.getItem(KEEP + key); return v == null ? fallback : v; }
		catch (e) { TDC.error(AREA, 'what this browser last chose here could not be read, so everything shows.', e, els.status); return fallback; }
	};
	const keep = (key, value) => {
		try { localStorage.setItem(KEEP + key, value); }
		catch (e) { TDC.error(AREA, 'the choice could not be kept in this browser; it holds until the page is left.', e, els.status); }
	};
	let all = [];
	let session = null;

	// The tree: the sports and the clubs, side by side, over the kinds of event card
	// (TDCEventCard.tops' kinds)
	const ALL = 'all';
	const SPORTS = TDCSportIcons.keys;
	const KINDS = [{ key: 'championship', name: 'Championships' }, { key: 'league', name: 'Leagues' }, { key: 'tournament', name: 'Tournaments' }];
	// The address first (from the home page, or Back to this one), else what this browser kept.
	// A club is checked once the list is read (clubsFrom)
	const address = new URLSearchParams(location.search);
	const pick = (param, ok) => {
		const v = address.get(param) || kept(param, ALL);
		if (v === ALL || ok(v)) return v;
		if (address.get(param)) TDC.error(AREA, 'there is no ' + param + ' called “' + v + '”, so every one shows.', new Error('?' + param + '=' + v), els.status);
		return ALL;
	};
	let sport = pick('sport', (v) => SPORTS.includes(v));
	let club = pick('club', () => true);
	let show = pick('show', (v) => KINDS.some((k) => k.key === v));
	const choice = () => [['sport', sport], ['club', club], ['show', show]];
	// Kept, and put in the address so Back to this page finds it as it was left
	function remember() {
		const url = new URL(location.href);
		for (const [k, v] of choice()) {
			keep(k, v);
			if (v === ALL) url.searchParams.delete(k); else url.searchParams.set(k, v);
		}
		history.replaceState(history.state, '', url);
	}
	// A card each, no name on any (TDCRuleTree.wide; as the competition page's Players card,
	// UV 20 Dec: "each group of cards should be in their own card and then a single connector
	// between groups"; "No headings on the cards"): the sports and the clubs side by side, their
	// a line down from each (TDCRuleTree.drops; UV: "the clubs should be a filter group at
	// the level of sports"), and from it the kinds. The clubs a list that scrolls, each a
	// compact row that is a button, its picture and name (TDCParts.resultRow; UV: "just pic
	// and name in a row, each as a button, scrollable list")
	// Every option a card's button, filled when chosen (UV, 20 Dec: "each filter option (in all
	// filter cards) should be a card style button. Filled for selected"): the tree's own
	// (TDCRuleTree.button), a club's its row as one
	const T = TDCRuleTree;
	const options = (list) => {
		const box = node('div', 'cl-options');
		box.append(...list.map(([key, words]) => { const b = T.button(key, words, 'Show ' + words + ' alone'); b.dataset.value = key; return b; }));
		return box;
	};
	const sportRow = options(SPORTS.map((k) => [k, TDCSportIcons.label(k)]));
	const clubList = node('div', 'cl-clubs');
	const kindRow = options(KINDS.map((k) => [k.key, k.name]));
	const sportCard = T.wide('sport', '', sportRow), clubCard = T.wide('club', '', clubList), kindCard = T.wide('show', '', kindRow);
	const tops = node('div', 'mg-break-row cl-tree-tops');
	tops.append(sportCard, clubCard);
	const tree = node('div', 'mg-breaks cl-tree-box');
	tree.append(tops);
	tree.insertAdjacentHTML('beforeend', T.drops([sportCard, clubCard]));
	tree.append(kindCard);
	for (const [el, said] of [[sportRow, 'Sport'], [clubList, 'Club'], [kindRow, 'Championships, leagues or tournaments']]) {
		el.setAttribute('role', 'group');
		el.setAttribute('aria-label', said);
	}
	// Every club an event in the list is held at, by name: each its own row
	let clubs = [];
	function clubsFrom(rows) {
		const by = new Map();
		for (const c of rows) for (const v of c.venues || []) if (v && v.id && !by.has(v.id)) by.set(v.id, v);
		clubs = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
		if (club !== ALL && !by.has(club)) {
			if (address.get('club') === club) TDC.error(AREA, 'no event here is held at the club asked for, so every club shows.', new Error('?club=' + club), els.status);
			club = ALL;
			remember();
		}
		clubList.replaceChildren(...(clubs.length
			? clubs.map((v) => {
				const row = TDCParts.resultRow({ pic: TDCVenue.pic(v.picture_path), name: v.name, onTap: () => choose('club', v.id) });
				row.dataset.value = v.id;
				return row;
			})
			: [node('p', 'muted cl-none', 'No club yet.')]));
		paintTree();
	}
	// The chosen one filled; a card with one chosen lit, and its line
	function paintTree() {
		for (const [box, card, v] of [[sportRow, sportCard, sport], [clubList, clubCard, club], [kindRow, kindCard, show]]) {
			box.querySelectorAll('button[data-value]').forEach((b) => {
				const on = b.dataset.value === v;
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
			card.classList.toggle('is-on', v !== ALL);
		}
		tree.querySelectorAll('.mg-break-lines path').forEach((p) => p.classList.toggle('is-on', (p.dataset.key === 'sport' ? sport : club) !== ALL));
	}
	// A tap chooses; on the chosen one, lets it go. Choosing a sport or a club lets go of the
	// kind (UV, 20 Dec: "selecting a sport or club should clear the event type selection")
	function choose(level, v) {
		if (level === 'sport') sport = sport === v ? ALL : v;
		else if (level === 'club') club = club === v ? ALL : v;
		else show = show === v ? ALL : v;
		if (level !== 'show' && v === (level === 'sport' ? sport : club)) show = ALL;
		remember();
		paintTree();
		draw();
	}
	sportRow.addEventListener('click', (e) => { const b = e.target.closest('button[data-value]'); if (b) choose('sport', b.dataset.value); });
	kindRow.addEventListener('click', (e) => { const b = e.target.closest('button[data-value]'); if (b) choose('show', b.dataset.value); });
	els.tree.replaceChildren(tree);
	paintTree();
	remember();

	let typing = 0;
	els.search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(draw, 150); });

	// An event of the sport and at the club chosen; the kind is its top's, so it is chosen
	// after they are grouped
	const shown = (c) => (sport === ALL || TDCMatchDef.sportOfDiscipline(c.discipline) === sport) &&
		(club === ALL || (c.venues || []).some((v) => v && v.id === club));
	const filtered = () => !!(sport !== ALL || club !== ALL || show !== ALL || els.search.value.trim());
	// An event card for each event at the top (UV, 19 Dec), the rows under it in its pop-up
	function fill(box, count, tops, none) {
		box.replaceChildren(...(tops.length ? tops : [node('p', 'muted cl-none', none)]));
		count.textContent = tops.length ? String(tops.length) : '';
	}
	function draw() {
		try {
			const found = TDCParts.matching(all.filter(shown), els.search.value, (c) => [c.name, c.season, c.championship, ...(c.venues || []).map((v) => v.name)]);
			// What the choices leave, under the event at its top: a championship's
			// card under Championships, the rest under Yours if any under it is
			// yours, else Public
			const champs = [], mine = [], open = [];
			// Leagues or Tournaments chosen: those of that kind, a championship's too, each under
			// its own league or series (UV, 20 Dec: "when an event type is selected, we should show
			// events, even if children of a championship")
			const grouped = show === 'league' || show === 'tournament' ? found.filter((c) => c.kind === show).map((c) => Object.assign({}, c, { championship_id: null })) : found;
			for (const t of TDCEventCard.tops(grouped)) {
				if (show !== ALL && t.kind !== show) continue;
				(t.kind === 'championship' ? champs : t.rows.some((c) => c.mine) ? mine : open).push(...t.rows);
			}
			// Championships shows when it holds one, or when it alone is chosen
			const cards = TDCEventCard.cards(champs, { statusEl: els.status, area: AREA });
			fill(els.champs, els.champCount, cards, 'No championship matches that.');
			els.champs.closest('.cl-section').hidden = !cards.length && show !== 'championship';
			// Championships alone chosen: Yours and Public can hold none, so they go
			els.mine.closest('.cl-section').hidden = !session || show === 'championship';
			els.open.closest('.cl-section').hidden = show === 'championship';
			fill(els.mine, els.mineCount, TDCEventCard.cards(mine, { statusEl: els.status, area: AREA }),
				filtered() ? 'None of yours match that.' : 'You are not in a league or a tournament yet.');
			fill(els.open, els.openCount, TDCEventCard.cards(open, { statusEl: els.status, area: AREA }),
				filtered() ? 'Nothing public matches that.' : 'Nothing is public right now.');
			// What needs this person, on the message pill (new-ui.md §3.10)
			const asked = all.filter((c) => c.needs_me);
			if (asked.length) {
				const go = node('a', 'btn btn-secondary', 'Open it');
				go.href = '/competition/?c=' + encodeURIComponent(asked[0].id);
				TDCParts.message(els.msg, 'Confirm you are playing in ' + asked[0].name, { hint: asked.length > 1 ? 'And ' + plural(asked.length - 1, 'more league') + ' below.' : 'Whoever runs it is waiting to hear.', buttons: [go] });
			} else if (els.msg.classList.contains('mg-msg')) TDCParts.message(els.msg, '');
			els.msg.hidden = !asked.length;
		} catch (e) { TDC.error(AREA, 'the list could not be drawn.', e, els.status); }
	}

	TDCLoader.hold((async () => {
		// Signed out: the public ones, and nothing of their own to list
		session = await TDC.getSession(AREA);
		els.mine.closest('.cl-section').hidden = !session;
		els.run.hidden = !session;   // anybody signed in may run one (UV, 14 Dec)
		const list = await supabaseClient.rpc('tdc_competitions_list', { p_limit: 200 });
		if (list.error) { TDC.showSupabaseError(AREA, list.error, els.status); return; }
		if (!Array.isArray(list.data)) { TDC.error(AREA, 'the list came back in a shape this page does not know.', list.data, els.status); return; }
		all = list.data;
		clubsFrom(all);
		draw();
	})(), 'Leagues and tournaments');
})();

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
// season, venue), the racks as picture choices (a tap chooses a discipline, a
// tap on the chosen one shows them all again), a switch for leagues or
// tournaments, one for singles or teams, and one for New, Active or Finished
// (UV, 10 Dec). Each choice is kept
// in this browser.
//
// Championships first (UV, 19 Dec): a card each for those the choices leave
// something of, its pop-up listing only that. A league or a series goes under
// Yours if anything under it is yours, else under Public.
//
// Needs: tdc.js, ring-status.js, match-settings.js (the disciplines),
// competition-settings.js (a season's formats), poster-words.js (a
// tournament's words), parts/common.js, parts/fields.js (the racks),
// parts/squares.js, parts/card.js, parts/event-banner.js (a status's words),
// parts/event-card.js.

(() => {
	'use strict';
	const AREA = 'Competitions';
	const el = (id) => document.getElementById(id);
	const els = {
		search: el('cl-search'), racks: el('cl-racks'), type: el('cl-type'), kind: el('cl-kind'), when: el('cl-when'), msg: el('cl-msg'),
		champs: el('cl-champs'), champCount: el('cl-champ-count'),
		mine: el('cl-mine'), mineCount: el('cl-mine-count'), open: el('cl-open'), openCount: el('cl-open-count'),
		run: el('cl-run'), status: el('cl-status')
	};
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) { TDC.error(AREA, 'the list page is missing expected elements: ' + missing.join(', ')); return; }

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

	const DONE = ['complete'];
	// The switch's three places (UV, 10 Dec): New, not started yet (Claude's
	// reading: not open yet, taking entries, ready); Active, running only (UV,
	// 10 Dec: "Active should only be running tournaments"); Finished
	const NEW = ['draft', 'open', 'ready'];
	const RUNNING = ['in_progress'];
	const WHEN = [{ key: 'all', name: 'All', icon: 'list' }, { key: 'new', name: 'New', icon: 'plus' }, { key: 'active', name: 'Active', icon: 'play' }, { key: 'finished', name: 'Finished', icon: 'tick' }];
	const inWhen = (c, key) => key === 'all' ? true : key === 'new' ? NEW.includes(c.status) : key === 'finished' ? DONE.includes(c.status) : RUNNING.includes(c.status);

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
	let discipline = kept('discipline', '');
	if (discipline && !TDCMatchDef.DISCIPLINE[discipline]) discipline = '';
	let type = kept('type', 'all');
	let size = kept('size', 'all');
	let when = kept('when', 'active');
	if (!WHEN.some((w) => w.key === when)) when = 'active';

	// The racks (the competition page's picture choices): a tap chooses, a tap on the chosen one lets go
	const rackButtons = Object.entries(TDCMatchDef.DISCIPLINE).map(([key, name]) => {
		const b = node('button', 'mg-discipline');
		b.type = 'button';
		b.dataset.discipline = key;
		b.dataset.noDots = '';
		b.innerHTML = TDCFields.rack(key) + '<span class="mg-discipline-name"></span>';
		b.querySelector('.mg-discipline-name').textContent = name;
		b.addEventListener('click', () => { discipline = discipline === key ? '' : key; keep('discipline', discipline); markRacks(); draw(); });
		return b;
	});
	function markRacks() {
		for (const b of rackButtons) {
			const on = b.dataset.discipline === discipline;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		}
	}
	els.racks.replaceChildren(...rackButtons);
	markRacks();

	// Leagues or tournaments (UV, 10 Dec), in the matches page's words and icons
	const TYPES = [{ key: 'all', name: 'Leagues and tournaments', icon: 'list' }, { key: 'league', name: 'Leagues', icon: 'shield' }, { key: 'tournament', name: 'Tournaments', icon: 'bracket' }];
	// ?show=league or tournament: from the home page's pop-ups (parts/find.js), for this visit
	const asked = new URLSearchParams(location.search).get('show');
	if (asked) type = asked;
	if (!TYPES.some((t) => t.key === type)) type = 'all';
	els.type.replaceChildren(TDCParts.stops({ stops: TYPES, value: type, label: 'Leagues or tournaments', onChange: (key) => { type = key; keep('type', key); draw(); } }).el);

	const SIZES = [{ key: 'all', name: 'Singles and teams', icon: 'list' }, { key: 'singles', name: 'Singles', icon: 'cue' }, { key: 'teams', name: 'Teams', icon: 'grid' }];
	if (!SIZES.some((s) => s.key === size)) size = 'all';
	els.kind.replaceChildren(TDCParts.stops({ stops: SIZES, value: size, label: 'Singles or teams', onChange: (key) => { size = key; keep('size', key); draw(); } }).el);

	els.when.replaceChildren(TDCParts.stops({ stops: WHEN, value: when, label: 'New, active or finished', onChange: (key) => { when = key; keep('when', key); draw(); } }).el);
	let typing = 0;
	els.search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(draw, 150); });

	function shown(c) {
		if (type !== 'all' && c.kind !== type) return false;
		if (discipline && c.discipline !== discipline) return false;
		if (size === 'singles' && c.team_size !== 1) return false;
		if (size === 'teams' && !(c.team_size > 1)) return false;
		return inWhen(c, when);
	}
	const filtered = () => !!(discipline || type !== 'all' || size !== 'all' || els.search.value.trim());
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
			for (const t of TDCEventCard.tops(found)) (t.kind === 'championship' ? champs : t.rows.some((c) => c.mine) ? mine : open).push(...t.rows);
			const cards = TDCEventCard.cards(champs, { statusEl: els.status, area: AREA });
			els.champs.replaceChildren(...cards);
			els.champCount.textContent = cards.length ? String(cards.length) : '';
			els.champs.closest('.cl-section').hidden = !cards.length;
			// Some of yours are left out by the switch: say which place shows nothing
			const switchSaid = { all: 'None of yours to show.', new: 'None of yours is new.', active: 'None of yours is running.', finished: 'None of yours is finished yet.' };
			fill(els.mine, els.mineCount, TDCEventCard.cards(mine, { statusEl: els.status, area: AREA }),
				filtered() ? 'None of yours match that.' : all.some((c) => c.mine) ? switchSaid[when]
					: 'You are not in a league or a tournament yet.');
			fill(els.open, els.openCount, TDCEventCard.cards(open, { statusEl: els.status, area: AREA }),
				filtered() ? 'Nothing public matches that.' : { all: 'Nothing is public right now.', new: 'Nothing public is new.', active: 'Nothing public is running.', finished: 'Nothing public is finished.' }[when]);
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
		const session = await TDC.getSession(AREA);
		els.mine.closest('.cl-section').hidden = !session;
		els.run.hidden = !session;   // anybody signed in may run one (UV, 14 Dec)
		const list = await supabaseClient.rpc('tdc_competitions_list', { p_limit: 200 });
		if (list.error) { TDC.showSupabaseError(AREA, list.error, els.status); return; }
		if (!Array.isArray(list.data)) { TDC.error(AREA, 'the list came back in a shape this page does not know.', list.data, els.status); return; }
		all = list.data;
		draw();
	})(), 'Leagues and tournaments');
})();

// The event card (UV, 18 Dec; docs/ui-list.md 405): a championship, a league
// or a tournament as a card 1.618 times as tall as it is wide. Its top is the
// event's picture, the whole of it, a square, 1.618 times the bottom, set in by the
// site's inset shadow; its bottom the event's name in the display font. In
// its bottom left corner, inside its border, a square as big as a card's
// toggle handle, filled, curving into the border, with the event type's icon
// at the handle's icon's size (parts.css, .ev-type).
//
// A press anywhere on it slides the dividing line up at once, with no delay
// (UV, 18 Dec), the bottom filling the card with the details. Let go before
// it is all the way up, it was a tap: the bottom drops back and the event's
// pop-up opens (onTap). Held until it is up, it was a hold, and what letting
// go does is a look still to choose (on /sandbox/):
//   look.release 'drop'   it drops back when the finger lifts
//                'stay'   it stays up; a tap on the card drops it
// A finger that moves (a scroll) drops it back and is neither, and a hold
// never also counts as a tap.
//
//   TDCEventCard.make(e, { onTap(e), look })   → the card (a button)
//     e: { kind: 'championship' | 'league' | 'tournament', name, status,
//          said (the status in words, read out), picture (a URL, or null),
//          details: [string | node, …] }
//     Its status is the colour of its border and of the type's square, by the
//     site's rule for an event (TDCParts.eventState; UV, 10 Dec): finished
//     green, not open yet or cancelled grey, everything else yellow.
//     look: an object read at each hold, so a switch can change it live
//   TDCEventCard.TYPES   each kind's icon and its name
//
// Which details, and what the pop-up holds, are decided later (UV, 18 Dec).
// The part that slides up stays empty on every card until a way to fill it is
// described for them all (UV, 19 Dec).
//
// On every list of events (below, "One card for each event at the top"):
//   TDCEventCard.cards(rows, { statusEl, area, back })   the cards; a tap opens
//                                  the summary of the one event under it, or the
//                                  pop-up of them all as cards (a championship's
//                                  always, as a tree: its name over its events'
//                                  names over their seasons' cards)
//   TDCEventCard.tops(rows)        the rows put under the event at their top
//   TDCEventCard.liveliest(rows, statusOf)   the one whose status a card shows
//   TDCEventCard.venuePicture(venues)   the first venue's picture, for an
//                                  event with none of its own (UV, 19 Dec)
//   TDCEventCard.under(title, groups, { back, area })   a pop-up of cards,
//                                  each turning to its event's summary
//   TDCEventCard.summary(item, { back, area })   an event's summary pop-up
//   TDCEventCard.opened(title, items, o)   a card's tap: one event, its
//                                  summary; more, the pop-up of them (UV, 19 Dec)
//
// Needs: tdc.js, ring-status.js, parts/common.js (TDCParts.ring); for under():
// parts/card.js; for cards() as well, parts/event-banner.js (a status's words)
// with what it needs, and parts/rule-tree.js (a championship's tree).
const TDCEventCard = (() => {
	'use strict';
	const AREA = 'EventCard';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

	// A championship has no icon of its own in the set (ring-status.js has no
	// trophy): the podium, Claude's choice
	const TYPES = {
		championship: { icon: 'podium', name: 'Championship' },
		league: { icon: 'shield', name: 'League' },
		tournament: { icon: 'bracket', name: 'Tournament' }
	};
	const HOLD_MS = 300;   // a press longer than this is a hold: the slide's own length (parts.css, .ev-panel)
	const SLOP = 10;       // how far a finger may wander, in px, and still be holding

	function make(e, { onTap, look = { release: 'drop' } } = {}) {
		const type = TYPES[e.kind];
		if (!type) throw new Error('an event card has no type "' + e.kind + '".');

		const card = node('button', 'ev-card');
		card.type = 'button';
		card.dataset.kind = e.kind;
		if (!e.status) throw new Error('the event card "' + e.name + '" has no status.');
		card.dataset.status = e.status;
		card.classList.add('is-' + TDCParts.eventState(e.status));
		card.dataset.noDots = '';
		card.setAttribute('aria-label', e.name + ', ' + type.name.toLowerCase() + (e.said ? ', ' + e.said.toLowerCase() : ''));

		// The top: the picture, or a trophy
		const pic = node('span', 'ev-pic');
		if (e.picture) {
			const img = node('img');
			img.src = e.picture;
			img.alt = '';
			img.draggable = false;
			img.decoding = 'async';
			pic.append(img);
		} else {
			// The empty shield's trophy alone, without the shield round it (UV,
			// 18 Dec: "remove the frame around the trophies"): the drawing
			// TDC.tournamentPic puts first in its shield
			pic.classList.add('is-empty');
			pic.append(TDC.tournamentPic(null).firstElementChild);
		}

		// The bottom half, as tall as the card: the name over the details, set
		// half its height down until a hold slides it up
		const panel = node('span', 'ev-panel');
		const head = node('span', 'ev-head');
		const nameEl = node('span', 'ev-name');
		// Each word whole: a line breaks between words only, whatever a word holds (UV, 1 Jan 2027)
		e.name.split(/(\s+)/).forEach((w) => { if (!w) return; if (/^\s+$/.test(w)) nameEl.append(w); else { const word = node('span', 'ev-word', w); word.style.whiteSpace = 'nowrap'; nameEl.append(word); } });
		head.append(nameEl);
		const details = node('span', 'ev-details');
		details.setAttribute('aria-hidden', 'true');
		for (const d of (e.details || []).filter((x) => x != null && x !== '')) {
			const line = node('span', 'ev-line');
			line.append(d);
			details.append(line);
		}
		panel.append(head, details);

		const badge = node('span', 'ev-type');
		badge.innerHTML = TDCParts.ring(type.icon);
		badge.title = type.name;

		card.append(pic, panel, badge);

		// As tall as its words need (UV, 1 Jan 2027: the name in full and every detail
		// line). At rest the picture's square and the name under it; held up, the name and
		// every detail line, the card growing with the slide and back. The card's own
		// ratio is the least, and in a row the others stretch to the tallest (parts.css,
		// .ev-grid). Read again when the width or the words change
		let need = { rest: 0, up: 0 }, up = false, rowH = 0;
		// Held up it rises over its neighbours: its margin takes back what it grew, so the row and
		// what is under it stay as they were (UV, 1 Jan 2027), and it drops back on release
		const grow = (slide) => {
			if (!slide) { card.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => { card.style.transition = ''; })); }   // only a hold's slide is seen; a measure is not
			const least = Math.ceil(up ? Math.max(need.rest, need.up) : need.rest) + 2;
			card.style.setProperty('--ev-min', least + 'px');
			card.style.marginBottom = up && least > rowH ? (rowH - least) + 'px' : '';
		};
		const fit = () => {
			if (!card.isConnected || !card.clientWidth) return;
			// The name's type steps down until its longest word fits the width, to 70% of its size, past
			// which a word is cut with an ellipsis rather than broken (UV, 1 Jan 2027)
			const name = head.firstElementChild, hs = getComputedStyle(head);
			const room = head.clientWidth - (parseFloat(hs.paddingLeft) || 0) - (parseFloat(hs.paddingRight) || 0);
			card.style.removeProperty('--ev-name-size');   // measured at its full size
			const longest = Math.max(0, ...[...name.children].map((w) => w.getBoundingClientRect().width));
			if (room > 0 && longest > room) card.style.setProperty('--ev-name-size', (0.9 * Math.max(0.7, room / longest)) + 'rem');
			else card.style.removeProperty('--ev-name-size');
			const cs = getComputedStyle(details), gap = parseFloat(cs.rowGap) || 0;
			const foot = parseFloat(cs.paddingBottom) || 0, space2 = foot - badge.offsetHeight, lines = [...details.children];
			need = {
				rest: card.clientWidth + name.offsetHeight + gap + badge.offsetHeight,
				up: name.offsetHeight + 2 * space2 + lines.reduce((sum, l) => sum + l.offsetHeight, 0) + Math.max(0, lines.length - 1) * gap + foot
			};
			grow();
		};
		if (typeof ResizeObserver === 'function') { const seen = new ResizeObserver(fit); seen.observe(card); seen.observe(head.firstElementChild); }

		/* ---------- Hold and tap ---------- */
		// press: the finger down now, and whether the card was up already;
		// last: what that press turned out to be, for the click after it
		let timer = 0, press = null, last = null, held = false;
		const raise = (on) => {
			// Up, the name's part shrinks to the name, so the details have the rest:
			// measured here, so the height slides (parts.css, --ev-head-up)
			if (on) card.style.setProperty('--ev-head-up', head.firstElementChild.offsetHeight + 'px');
			if (on && !up) rowH = card.offsetHeight;   // the row's height, which it keeps
			up = on;
			grow(true);
			card.classList.toggle('is-up', on);
			details.setAttribute('aria-hidden', on ? 'false' : 'true');
		};
		card.addEventListener('pointerdown', (ev) => {
			if (ev.button !== 0) return;
			held = false;
			last = null;
			press = { x: ev.clientX, y: ev.clientY, wasUp: up };
			if (!up) raise(true);   // at once, as the finger lands
			clearTimeout(timer);
			timer = setTimeout(() => { held = true; }, HOLD_MS);
		});
		// A scroll: back down, and no tap
		const scrolled = () => {
			clearTimeout(timer);
			if (!press.wasUp) raise(false);
			last = { moved: true };
			press = null;
		};
		card.addEventListener('pointermove', (ev) => {
			if (!press || held) return;
			if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > SLOP) scrolled();
		});
		const letGo = () => {
			if (!press) return;
			clearTimeout(timer);
			const was = press;
			press = null;
			last = { held, wasUp: was.wasUp };
			if (held ? look.release !== 'stay' : !was.wasUp) raise(false);   // a hold let go, or a tap: back down
		};
		card.addEventListener('pointerup', letGo);
		card.addEventListener('pointerleave', letGo);
		card.addEventListener('pointercancel', () => { if (press) scrolled(); });
		// The phone's own long-press menu would cover the card
		card.addEventListener('contextmenu', (ev) => ev.preventDefault());
		card.addEventListener('click', (ev) => {
			const was = last;
			last = null;
			held = false;
			if (was && (was.held || was.moved)) { ev.preventDefault(); return; }
			if (was ? was.wasUp : up) { raise(false); return; }   // a tap on a card left up drops it
			if (!onTap) return;
			try { onTap(e); }
			catch (err) { TDC.error(AREA, 'the event\'s pop-up could not be opened.', err); }
		});
		return card;
	}

	/* ---------- One card for each event at the top ---------- */
	// UV, 19 Dec: "Using the highest parent for each event, replace all cards in
	// all lists where we show championships, leagues and tournaments". A
	// championship's events go under its card, a league's seasons under the
	// league's, a tournament's nights under its series'. The card's colour by the
	// site's rule for an event, read from the liveliest under it: yellow if any is
	// open or running, else green if any is finished, else grey.
	const DAY = (c) => String(c.starts_at || c.starts_on || '');
	const newestFirst = (rows) => rows.slice().sort((a, b) => DAY(b).localeCompare(DAY(a)));
	// The one whose status the card shows: the newest live one, else the newest
	// finished one, else the newest
	function liveliest(rows, statusOf = (c) => c.status) {
		const by = (state) => rows.find((c) => TDCParts.eventState(statusOf(c)) === state);
		return by('live') || by('in') || rows[0];
	}
	// tdc_competitions_list's rows → [{ key, kind, name, rows (newest first) }],
	// each where its first row came in the list's order
	function tops(rows) {
		const by = new Map();
		for (const c of rows) {
			const champ = !!c.championship_id;
			if (!champ && !c.series_id) throw new Error('the event "' + c.name + '" came with no series: is the migration 20261219140106 pushed?');
			const key = champ ? 'c:' + c.championship_id : 's:' + c.series_id;
			if (!by.has(key)) {
				by.set(key, {
					key, kind: champ ? 'championship' : c.kind,
					// A league's name is its own; a tournament's series' is its season
					// when it has one of its own (tdc_competitions_list), else its name
					name: champ ? c.championship : c.kind === 'league' ? c.name : (c.season || c.name),
					rows: []
				});
			}
			by.get(key).rows.push(c);
		}
		const out = [...by.values()];
		for (const t of out) t.rows = newestFirst(t.rows);
		return out;
	}
	// The picture: the event's own, else its venue's (UV, 19 Dec: "Let all events
	// inherit venue pic where venue pic is available"), the first of its venues
	// with one; neither, the trophy. A league's own is the league's, a series'
	// its newest night's with one; a championship has none of its own, so its
	// newest event's venue's
	const ownPicture = (c) => (c.picture_path ? TDC.pictureUrl(c.kind === 'league' ? 'league-pictures' : 'tournament-pictures', c.picture_path) : null);
	const venuePicture = (venues) => {
		const v = (venues || []).find((x) => x && x.picture_path);
		return v ? TDC.pictureUrl('venue-pictures', v.picture_path) : null;
	};
	const pictureOf = (c) => ownPicture(c) || venuePicture(c.venues);
	function topPicture(t) {
		const own = t.kind === 'championship' ? null : t.rows.find((c) => c.picture_path);
		if (own) return ownPicture(own);
		const at = t.rows.find((c) => venuePicture(c.venues));
		return at ? venuePicture(at.venues) : null;
	}

	// A pop-up of event cards (UV, 19 Dec: "All events should share the modular
	// card design. We should not show full width cards for events anymore"):
	//   groups: [{ head (a name over them, or null), items }], an item
	//     { kind, name, status, said, picture, href, title (its screen's) }
	//   o: { back (already in a pop-up: this turns to a screen, and Back calls
	//        it), area }
	// A tap on a card turns to its event's summary (below), with Back to these
	function under(title, groups, o = {}) {
		const page = node('div', 'ev-pop');
		page.tdcFree = true;   // everybody's
		const again = () => TDCCard.turn(title, page, -1);
		for (const g of groups) {
			const grid = node('div', 'ev-grid ev-pop-list');
			grid.append(...g.items.map((it) => {
				const card = make(it, { onTap: () => summary(it, { back: again, area: o.area }) });
				card.dataset.href = it.href;
				return card;
			}));
			if (g.head) page.append(TDCParts.heading(g.head));
			page.append(grid);
		}
		TDCCard.area = o.area || AREA;
		if (o.back) {
			page.tdcBack = o.back;
			TDCCard.turn(title, page, 1);
		} else TDCCard.open(title, page, null);
	}
	// An event's summary pop-up (UV, 19 Dec: "When an event card is clicked, we
	// should be showing the event summary pop-up card"): titled with its name and
	// season, holding only the way to its page for now (a championship's page,
	// 19 Dec), what else it says still to be designed.
	//   o: { back (in a pop-up already: it turns, and Back calls this), area }
	function summary(it, o = {}) {
		const page = node('div', 'ev-pop ev-summary');
		page.tdcFree = true;   // everybody's
		const a = node('a', 'btn btn-primary ev-pop-go', it.kind === 'league' ? 'Go to the league' : 'Go to the tournament');
		a.href = it.href;
		page.append(a);
		TDCCard.area = o.area || AREA;
		if (o.back) {
			page.tdcBack = o.back;
			TDCCard.turn(it.title || it.name, page, 1);
		} else TDCCard.open(it.title || it.name, page, null);
	}
	// A card's tap: the summary of the one event under it, else the pop-up of
	// them all (UV, 19 Dec: "Only when an event has chidren events do we show the
	// pop-up with the other events listed"). A league with one season, a one-off
	// tournament: that event's summary
	function opened(title, items, o = {}) {
		if (items.length === 1) summary(items[0], o);
		else under(title, [{ head: null, items }], o);
	}

	// A championship's pop-up as a tree (UV, 20 Dec: "show the filter tree that we
	// show inside the championship page", "keep the current card design for
	// events and the rest will just be the filter tree"): its name at the top, a
	// link to its page (UV: in place of Go to the championship), set in; a line
	// down to a card of each event's name, a card with nothing to press; and from
	// each a line down to its seasons, each the event card, a tap turning to its
	// summary with Back. The cards the size they are in a grid, four across the
	// pop-up; past four the tree scrolls sideways (UV).
	//   events: [[name, items]] in order, each event's items newest first
	function tree(t, events, o) {
		const T = TDCRuleTree;
		const page = node('div', 'ev-pop');
		page.tdcFree = true;   // everybody's
		const again = () => TDCCard.turn(t.name, page, -1);
		const top = node('a', 'mg-break ev-tree-top', t.name);
		top.href = '/championship/?c=' + encodeURIComponent(t.rows[0].championship_id);
		top.dataset.key = 'c';
		top.setAttribute('aria-label', 'Go to the championship ' + t.name);
		const groups = events.map(([name, items], i) => {
			const card = node('div', 'mg-break', name);
			card.dataset.key = 'e' + i;
			const lows = items.map((it, j) => {
				const c = make(it, { onTap: () => summary(it, { back: again, area: o.area }) });
				c.dataset.href = it.href;
				c.dataset.key = 'e' + i + '-' + j;
				return c;
			});
			return { card, lows };
		});
		const box = T.branches(top, groups);
		box.classList.add('ev-tree');
		const scroll = node('div', 'mg-branches-scroll ev-tree-scroll');
		scroll.append(box);
		page.append(scroll);
		TDCCard.area = o.area || AREA;
		if (o.back) {
			page.tdcBack = o.back;
			TDCCard.turn(t.name, page, 1);
		} else TDCCard.open(t.name, page, null);
	}

	// What is under an event at the top, as event cards, newest first, each named
	// as itself: a league's season, a tournament's night (a championship's
	// tournament's season is its series' name). A championship's as a tree, its
	// events under their names as its page's tree names them
	function popUp(t, o) {
		const item = (c) => {
			const own = c.kind === 'league' || t.kind === 'championship' ? c.season || c.name : c.name;
			return {
				kind: c.kind, name: own, status: c.status, said: TDCEventBanner.said(c, TDCCard.els.status),
				picture: pictureOf(c),
				href: '/competition/?c=' + encodeURIComponent(c.id),
				title: c.season && c.season !== c.name ? c.name + ' · ' + c.season : c.name
			};
		};
		if (t.kind !== 'championship') { opened(t.name, t.rows.map(item), o); return; }
		const events = new Map();
		for (const c of t.rows) {
			if (!events.has(c.name)) events.set(c.name, []);
			events.get(c.name).push(item(c));
		}
		tree(t, [...events], o);
	}

	// A list's rows (tdc_competitions_list's, as the list chose them) → an event
	// card for each event at the top
	//   o: { statusEl (where an error is said), area, back (the list is already
	//        in a pop-up: a tap turns to the card's screen, and Back calls this) }
	function cards(rows, o = {}) {
		return tops(rows).map((t) => {
			const shown = liveliest(t.rows);
			const card = make({ kind: t.kind, name: t.name, status: shown.status, said: TDCEventBanner.said(shown, o.statusEl), picture: topPicture(t), details: [] },
				{ onTap: () => popUp(t, o) });
			card.dataset.top = t.key;
			return card;
		});
	}

	return { make, TYPES, tops, cards, liveliest, under, summary, opened, venuePicture };
})();

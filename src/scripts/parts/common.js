// The new UI's small shared pieces (docs/design/in-place-editing.md §2): the
// placeholder icon, a person's face, the event's picture in its shield, the
// officials' role words and order, the marks before a line of the banner
// (the clock, the venue pin) held in one piece with what follows, the date
// line, the status badge, and the message pill (7 Dec, from the match page).
// The first of them moved word for word from the create sandbox
// (scripts/sandbox-create.js, 4 Dec, docs/design/competition-page.md step 1),
// which now calls them as every page does. Load after tdc.js and
// ring-status.js; a page that shows a status loads poster-words.js too.
const TDCParts = (() => {
	'use strict';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

	// A placeholder picture (UV, 3 Dec: "use an icon as placeholder"): one of the
	// site's icons (ring-status.js), drawn still, with no ring round it (UV, 3 Dec).
	const ring = (icon) => '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
		TDCRing.ICONS[icon].strokes.map((d) => '<path d="' + d + '"/>').join('') + '</svg>';

	// The event's picture in its shield: the trophy when it has none, as a
	// tournament's (TDC.tournamentPic). picture: a URL (or a data: URL), or null.
	function picBox(picture, alt) {
		if (!picture) return TDC.tournamentPic(null);
		const img = document.createElement('img');
		img.src = picture;
		img.alt = alt || '';
		return TDC.shaped('shield', img);
	}

	// Officials as Who runs it ranks them, the director first.
	const byRank = (rows) => rows.slice().sort((a, b) => (b.rank || 0) - (a.rank || 0));
	// A role's name as this page shows it: the database's, but Director for its
	// "Tournament director" (UV, 4 Dec: "Just keep "Director" instead of
	// tournament director"); tbl_competition_role_types itself is unchanged.
	const ROLE_NAME = { director: 'Director' };
	const roleName = (o) => ROLE_NAME[o.role] || o.role_name;

	// ─── A person: their picture, their name, the line under it (UV, 15 Dec: "The picture
	// and name display should be consistant site-wide"; docs/ui-list.md 381) ───
	// The one way every page draws somebody; its look is design.css ("A person"), and a
	// page's own CSS sets the size and the layout alone.
	//   face(path, name, { cls, lazy })   the round picture (player-avatars), or their
	//                        initials with none, or when it will not load (said in the console)
	//   names(name, sub)     the display name over the line under it (words or a node)
	//   person(pic, name, sub, { href, cls })   the two side by side; pic a face, or a
	//                        picture of another kind (a team's); a link with href
	//   under(p, ...more)    the line under a name in a list or a card: the full name, its
	//                        surname lighter, where it is not the display name, then
	//                        whatever more the page says, " · " between; null for nothing.
	//                        Tables, the draw and the profile menu show no full name (UV)
	//   readNames(ids)       the full names of people whose read did not bring them, kept
	//                        for under() to find by the person's id. Signed in only: a
	//                        stranger is never shown a full name
	const initials = (name) => (name || '?').split(/\s+/).filter((w) => /[\p{L}\p{N}?]/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
	function face(path, name, { cls, lazy } = {}) {
		const box = document.createElement('span');
		box.className = 'person-pic mg-face' + (cls ? ' ' + cls : '');
		const url = TDC.pictureUrl('player-avatars', path);
		if (!url) { box.textContent = initials(name); return box; }
		const img = document.createElement('img');
		img.alt = '';
		if (lazy) img.loading = 'lazy';
		img.onerror = () => {
			console.error('[Pictures] a player\'s picture could not be loaded, using their initials.', url);
			box.textContent = initials(name);
		};
		img.src = url;
		box.append(img);
		return box;
	}
	function names(name, sub) {
		const box = node('span', 'person-names');
		box.append(node('span', 'person-name', name));
		if (sub) { const s = node('span', 'person-sub'); s.append(sub); box.append(s); }
		return box;
	}
	function person(pic, name, sub, { href, cls } = {}) {
		const who = node(href ? 'a' : 'span', 'person' + (cls ? ' ' + cls : ''));
		if (href) who.href = href;
		let picBox = pic;
		if (!(pic instanceof Element && pic.classList.contains('person-pic'))) { picBox = node('span', 'person-pic'); picBox.append(pic); }
		who.append(picBox, names(name, sub));
		return who;
	}
	const fullNames = new Map();   // player id → { full_name, surname }, as readNames found them
	async function readNames(ids) {
		const wanted = [...new Set(ids.filter((id) => id && !fullNames.has(id)))];
		if (!wanted.length || !(await TDC.getSession('Names'))) return;
		for (let i = 0; i < wanted.length; i += 100) {   // the ids go in the address, which has a limit
			const { data, error } = await supabaseClient.from('tbl_players').select('id, first_name, last_name').in('id', wanted.slice(i, i + 100));
			if (error) throw error;
			for (const p of data) fullNames.set(p.id, { full_name: [p.first_name, p.last_name].map((x) => (x || '').trim()).filter(Boolean).join(' '), surname: p.last_name });
		}
	}
	function under(p, ...more) {
		const known = fullNames.get(p.person_id || p.player_id || p.id) || {};
		const full = p.full_name || [p.first_name, p.last_name].map((x) => (x || '').trim()).filter(Boolean).join(' ') || known.full_name || '';
		const out = document.createDocumentFragment();
		if (full && full !== p.display_name) out.append(TDC.fullName(full, p.surname || p.last_name || known.surname));
		const rest = more.filter(Boolean).join(' · ');
		if (rest) out.append((out.childNodes.length ? ' · ' : '') + rest);
		return out.childNodes.length ? out : null;
	}
	// An official on the banner: their face, name and role
	const bannerPerson = (o) => person(face(o.avatar_path, o.display_name), o.display_name, roleName(o), { cls: 'mg-person' });

	// Before the date and time a clock, drawn as the site's venue pin is
	// (tdc.js, venuePin: a 24 box, an icon's line); before the venues the site's
	// mark before a venue's name (TDC.venueMark, its pin), each in its line's
	// colour: the pin green, the clock grey (UV, 4 Dec: "add a location icon
	// before the venue name (in green) like we have on the venue pages. Add a
	// clock icon before date and time"; then "icon for date and time should be
	// in grey, like the text"). Each held in one piece with the words after it
	// (marked): the first word of the venues, the day of the date (a word joiner
	// did not hold in WebKit).
	const CLOCK = ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z', 'M12 7.5V12l3 2'];
	function clockMark() {
		const box = document.createElement('span');
		box.className = 'mg-mark';
		box.setAttribute('aria-hidden', 'true');
		box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="stroke-width: var(--icon-line)">' +
			CLOCK.map((d) => '<path d="' + d + '" vector-effect="non-scaling-stroke"/>').join('') + '</svg>';
		return box;
	}
	const whole = (...parts) => { const el = document.createElement('span'); el.className = 'mg-whole'; el.append(...parts); return el; };
	// mark, then lead in one piece with it, then the rest; given a line of words
	// alone, its first word is the lead
	function marked(mark, lead, rest) {
		if (rest == null) {
			const at = lead.indexOf(' ');
			if (at > 0) { rest = [lead.slice(at)]; lead = lead.slice(0, at); }
		}
		return [whole(mark, lead)].concat(rest || []);
	}

	// The banner's date and time: the day of the month and the month short, no
	// weekday and no year (UV, 4 Dec: "remove the day ("Sat") and year from
	// date"), and the time on the 24-hour clock:
	// "12 Dec · 19:00". The day (with the
	// clock and the dot after it) and the time each in one piece (.mg-whole), so a
	// narrow banner moves the time to the next line rather than breaking the day
	// (Claude's, for a phone: the QR beside it left only a word's width).
	// day: a Date, or null for none (placeholder shown); time: "HH:MM" or ''.
	function whenLine(day, time, placeholder) {
		if (!day || isNaN(day)) return marked(clockMark(), placeholder);
		const words = TDC.when.date(day, { year: false });
		return time ? marked(clockMark(), words + ' ·', [' ', whole(time)]) : marked(clockMark(), words, []);
	}

	// The status badge (UV, 4 Dec): the site's badge (.badge, coloured as the
	// tournaments' history colours a status, tournament-history.js) in the
	// poster's words (TDCPosterWords.STATUS)
	// Read when asked for, so a page with no status to show (the match page,
	// for the message pill) need not load poster-words.js
	const statusWords = () => TDCPosterWords.STATUS;
	// words: a page's own words for the statuses (a league season's: Taking
	// entries, Running, On break, Finished); the poster's when not given
	// in the colour every page gives that state (eventState, below)
	const STATE_BADGE = { in: 'live', live: 'warn', off: 'pending' };
	function statusBadge(status, words) {
		const b = document.createElement('span');
		b.className = 'badge ' + STATE_BADGE[eventState(status)];
		b.textContent = (words || statusWords())[status];
		return b;
	}

	// The message pill (docs/design/new-ui.md §3.10; UV, 30 Nov, on the match
	// page: "what the page has to tell the player"): a raised pill, solid so it
	// never mixes with what is under it, its words in the warning yellow: one
	// line, an optional smaller line under it, optional buttons; no text fades
	// it out. The match page's stageMessage, made a part for any page.
	//   where: the pill's own element, put where the page wants it (the page
	//     places it; parts.css .mg-msg is its look); made a pill on first use
	//   text: the line; null or '' fades the pill out (its words stay while it
	//     fades, and are written afresh next time)
	//   hint: the smaller line; buttons: the page's own buttons, in a row
	function message(where, text, { hint = '', buttons = [] } = {}) {
		let q = where.querySelector(':scope > .mg-msg-q');
		if (!q) {
			where.classList.add('mg-msg');
			if (!where.hasAttribute('role')) { where.setAttribute('role', 'status'); where.setAttribute('aria-live', 'polite'); }
			q = document.createElement('p');
			q.className = 'mg-msg-q';
			const h = document.createElement('p');
			h.className = 'mg-msg-hint';
			const r = document.createElement('div');
			r.className = 'mg-msg-row';
			where.append(q, h, r);
		}
		const row = where.querySelector(':scope > .mg-msg-row');
		if (text) {
			q.textContent = text;
			where.querySelector(':scope > .mg-msg-hint').textContent = hint;
			row.replaceChildren(...buttons);
			where.setAttribute('data-shown', '');
		} else {
			where.removeAttribute('data-shown');
			row.replaceChildren();
		}
		return where;
	}

	// ─── The site's one search (UV, 15 Dec: "the search should apply everywhere. We
	// should use one modular search for all pages"; docs/ui-list.md 379) ───
	// search() gives a field and the place for its results all a search does; addBox()
	// draws the two in a box and gives them that. No page writes its own.
	//   input, results             the two elements (addBox makes them)
	//   find(typed) → rows, or a Promise of them   [{ pic, name, sub, value, cls }]
	//                              (pic left out: the words alone)
	//   min                        letters before it searches (2)
	//   wait                       ms after the last letter (250)
	//   first(typed) → rows shown with fewer letters than that (optional)
	//   on() → false while the field is something else (a team's name being typed)
	//   offer(typed) → a row offered after the results (a new walk-in), or null
	//   bits(row) → what is in a result's button, where it is not a person's row
	//   onPick(value, button)      a result tapped
	//   none                       said when nothing is found ('' says nothing; or a function giving it)
	//   onError(error)             a search that failed (the page says so)
	// → { reset(): emptied, as with nothing typed; clear(): the results gone, what is
	//     typed left; run(): searched now, with what the field holds }
	// In a pop-up card the card's height follows the results
	function search(opts) {
		const { input, results } = opts, min = opts.min || 2, wait = opts.wait === undefined ? 250 : opts.wait;
		let run = 0, timer = null;
		const row = (r) => {
			const b = node('button', 'pick-result' + (r.cls ? ' ' + r.cls : ''));
			b.type = 'button';
			b.dataset.noDots = '';   // drawn again at every search: the dots are served on the results
			if (opts.bits) b.append(...opts.bits(r));
			// A result with no picture to draw (a country) is its words alone
			else b.append(r.pic == null ? names(r.name, r.sub) : person(r.pic, r.name, r.sub));
			b.addEventListener('click', () => opts.onPick(r.value, b));
			return b;
		};
		const firstRows = (typed) => (opts.first ? opts.first(typed) : []).map(row);
		const put = (rows) => TDC.cardResize(results.closest('dialog'), () => results.replaceChildren(...rows));
		async function find(term) {
			const mine = ++run, typed = term.trim();
			if (typed.length < min) { put(firstRows(typed)); return; }
			const found = await opts.find(typed);
			if (mine !== run) return;   // a later keystroke has overtaken this one
			const rows = (found || []).map(row);
			const none = typeof opts.none === 'function' ? opts.none() : opts.none;
			if (!rows.length && none !== '') rows.push(node('p', 'muted mg-add-none', none || 'Nobody by that name.'));
			const offered = opts.offer ? opts.offer(typed) : null;
			if (offered) rows.push(row(offered));
			put(rows);
		}
		const stop = () => { run++; clearTimeout(timer); };
		// The dots on the search typed into (UV, 9 Dec), not on the results; none for a
		// list the page holds (wait 0), which is searched at once
		const go = () => {
			const work = find(input.value).catch((e) => { if (opts.onError) opts.onError(e); else TDC.error('Search', 'the search failed.', e); });
			return wait ? TDC.busy(input, work) : work;
		};
		input.addEventListener('input', () => {
			clearTimeout(timer);
			if (opts.on && !opts.on()) { run++; return; }   // not a search now: any under way is dropped
			if (wait) timer = setTimeout(go, wait); else go();
		});
		results.replaceChildren(...firstRows(''));
		return {
			reset() { stop(); input.value = ''; results.replaceChildren(...firstRows('')); },
			clear() { stop(); results.replaceChildren(); },
			run() { clearTimeout(timer); return go(); }
		};
	}
	// Everybody with an account by a name: as typed, or the close ones when nobody is
	// (tdc_search_referees; docs/systems/players.md, "The player search")
	async function findPeople(typed) {
		const { data, error } = await supabaseClient.rpc('tdc_search_referees', { p_query: typed, p_limit: 20 });
		if (error) throw error;
		return data || [];
	}

	// The same for a list the page already holds (clubs, events, countries, who waits
	// for a team): those with what was typed in one of their names, or, when there is
	// none, those near it by their words, as the database finds players (private.
	// tdc_words_near; all but its sounds-alike): the same word, one that begins the
	// other, or a letter out. names(x): its names. The list's own order is kept.
	// asTyped: never the near ones (somebody was found as typed elsewhere)
	const wordsOf = (text) => String(text || '').toLowerCase().replace(/['’`]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
	function lettersOut(a, b) {
		let was = Array.from({ length: b.length + 1 }, (x, j) => j);
		for (let i = 1; i <= a.length; i++) {
			const now = [i];
			for (let j = 1; j <= b.length; j++) now[j] = Math.min(now[j - 1] + 1, was[j] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			was = now;
		}
		return was[b.length];
	}
	function near(a, b) {
		if (a === b) return 1;
		if (Math.min(a.length, b.length) < 2) return 0;
		if (a.startsWith(b) || b.startsWith(a)) return 0.8;
		const long = Math.max(a.length, b.length);
		return long >= 4 && lettersOut(a, b) <= (long >= 7 ? 2 : 1) ? 0.6 : 0;
	}
	function matching(list, typed, names, asTyped) {
		const term = String(typed || '').trim().toLowerCase();
		if (!term) return list.slice();
		const exact = list.filter((x) => names(x).some((n) => n && n.toLowerCase().includes(term)));
		const words = wordsOf(term), letters = words.join('').length;
		if (asTyped || exact.length || letters < 3) return exact;
		return list.filter((x) => {
			const has = names(x).flatMap(wordsOf);
			return words.reduce((sum, w) => sum + w.length * Math.max(0, ...has.map((h) => near(w, h))), 0) / letters >= 0.5;
		});
	}

	// The add box (in-place-editing.md §2, "Add box"; new-ui.md §6: a player
	// found, Compare someone else, the staff's search): inside a grey line the
	// search, its results under it, each a card row with no pill; a tap on a
	// result is the page's. For any page: what is searched and what a result
	// does are given, as search() above takes them, and
	//   label, placeholder, hint   the search's words (showLabel: false, the label read out only)
	// → { el, input, results, reset(), clear(), run() }
	let boxCount = 0;
	function addBox(opts) {
		const id = opts.id || 'mg-add-box-' + (++boxCount);
		const box = node('div', 'mg-add-box');
		const field = node('div', 'field mg-add');
		const label = node('label', opts.showLabel === false ? 'mg-sr' : null, opts.label || 'Search');
		label.htmlFor = id;
		const input = node('input');
		input.type = 'search';
		input.id = id;
		input.autocomplete = 'off';
		input.maxLength = 100;
		if (opts.placeholder) input.placeholder = opts.placeholder;
		field.append(label, input);
		if (opts.hint) field.append(node('div', 'hint', opts.hint));
		const pick = node('div', 'player-pick'), results = node('div', 'pick-results');
		pick.append(results);
		box.append(field, pick);
		return Object.assign({ el: box, input, results }, search(Object.assign({}, opts, { input, results })));
	}

	// A switch of several stops (the tournament page's three-knob view switch,
	// UV 6 Dec, for any page and any count): the site's toggle as many knobs
	// long as it has stops, a grey dot at each, the knob on the one shown with
	// that stop's icon (ring-status.js), its name under it.
	//   stops: [{ key, name, icon }], value, onChange(key), label
	// → { el, value, set(key) }
	function stops(opts) {
		const list = opts.stops;
		let value = list.some((s) => s.key === opts.value) ? opts.value : list[0].key;
		const root = node('div', 'mg-stops');
		const sw = node('span', 'tdc-switch has-icons mg-stops-switch');
		sw.style.setProperty('--n', String(list.length));
		sw.setAttribute('role', 'radiogroup');
		sw.setAttribute('aria-label', opts.label || 'Show');
		const faceBox = node('span', 'tdc-ring'), knob = node('span', 'tdc-switch-knob');
		faceBox.innerHTML = TDCRing.svg();
		knob.append(faceBox);
		sw.append(node('span', 'tdc-switch-track'), knob);
		const name = node('p', 'mg-stops-name');
		const ringState = new TDCRing.RingStatus(faceBox, { icons: [...new Set(list.map((s) => s.icon))], labels: { loading: 'Working' }, initial: list.find((s) => s.key === value).icon });
		const buttons = list.map((s, i) => {
			const b = node('button', 'mg-stops-stop');
			b.type = 'button';
			b.dataset.stop = s.key;
			b.dataset.noDots = '';
			b.style.setProperty('--i', String(i));
			b.setAttribute('role', 'radio');
			b.setAttribute('aria-label', s.name);
			b.addEventListener('click', () => { if (s.key === value) return; set(s.key); if (opts.onChange) opts.onChange(s.key); });
			sw.append(b);
			return b;
		});
		function set(key) {
			const at = list.findIndex((s) => s.key === key);
			if (at < 0) throw new Error('the switch has no stop "' + key + '".');
			value = key;
			sw.style.setProperty('--p', String(list.length > 1 ? at / (list.length - 1) : 0));
			ringState.setState(list[at].icon);
			name.textContent = list[at].name;
			buttons.forEach((b, n) => b.setAttribute('aria-checked', n === at ? 'true' : 'false'));
		}
		root.append(sw, name);
		set(value);
		return { el: root, get value() { return value; }, set };
	}

	// The small banner (new-ui.md §6, §10: a league on a profile, a venue's
	// leagues and tournaments, a club in the list; the lists in P8): one thing
	// in a row or a tile, its picture, its name in the display face, grey
	// lines under it, its state as the colour of its outline (UV, 10 Dec: no
	// bar down its edge, no badge), and whatever the page adds at its end (a
	// star, a count).
	//   href (a link) or onTap (a button); pic: an element; name; lines: [text
	//   or node, …]; who: a person (person(), above) in place of the three; state: in (green) · live (yellow) · off (grey);
	//   said: the state in words (read out, and the outline's title); end: a node
	// An event's state, one rule wherever it is coloured (UV, 15 Dec; docs/
	// how-we-design.md, Colour): finished green, not open yet or cancelled grey,
	// every other status yellow (open for entries, ready, running). Takes a tournament's or a season's
	// status, and the venue list's and the menu's league words
	function eventState(status) {
		if (status === 'complete' || status === 'finished') return 'in';
		if (status === 'draft' || status === 'cancelled') return 'off';
		return 'live';
	}

	// mark: a button on its top right corner (a sanctioned event's trophy). The
	// link is then laid over the banner, under the mark, as a link holds no button.
	function smallBanner(o) {
		const over = !!(o.mark && o.href);
		const box = node(over ? 'div' : o.href ? 'a' : o.onTap ? 'button' : 'div', 'mg-small' + (o.state ? ' is-' + o.state : '') + (o.mark ? ' has-mark' : '') + (o.cls ? ' ' + o.cls : ''));
		if (over) {
			const go = node('a', 'mg-small-go');
			go.href = o.href;
			go.setAttribute('aria-label', o.name);
			box.append(go);
		} else if (o.href) box.href = o.href;
		else if (o.onTap) { box.type = 'button'; box.dataset.noDots = ''; box.addEventListener('click', o.onTap); }
		const edge = node('span', 'mg-small-edge');
		if (o.said) { edge.title = o.said; edge.append(node('span', 'mg-sr', o.said)); }
		if (o.who) {
			box.append(edge, o.who);
			if (o.end) { const end = node('span', 'mg-small-end'); end.append(o.end); box.append(end); }
			return box;
		}
		const pic = node('span', 'mg-small-pic');
		if (o.pic) pic.append(o.pic);
		const words = node('span', 'mg-small-words');
		words.append(node('span', 'mg-small-name', o.name));
		for (const l of (o.lines || []).filter((x) => x != null && x !== '')) { const line = node('span', 'mg-small-line'); line.append(l); words.append(line); }
		box.append(edge, pic, words);
		if (o.end) { const end = node('span', 'mg-small-end'); end.append(o.end); box.append(end); }
		if (o.mark) box.append(o.mark);
		return box;
	}

	// Championships first, on every list of events (UV, 19 Dec): each a card
	// with the full-width card's grey line, its name inside at the top (a link
	// to its page, /championship/), and its
	// events in it, newest first by their date (never by the season's name). An
	// event shows once: in its championship's card, or in the list it was in.
	//   items: the list's rows; of(x): its championship, { id, name }, or null;
	//   day(x): its date as an ISO string; draw(list): what goes in the card (a
	//   grid of banners, a table, rows) for that championship's rows, in order.
	// Gives { cards, rest }: a card each, the one with the newest event first,
	// and the rows in no championship, as they came
	function championshipCards(items, o) {
		const by = new Map(), rest = [];
		for (const x of items) {
			const ch = o.of(x);
			if (!ch || !ch.id) { rest.push(x); continue; }
			if (!by.has(ch.id)) by.set(ch.id, { id: ch.id, name: ch.name || '', list: [] });
			by.get(ch.id).list.push(x);
		}
		const day = (x) => String(o.day(x) || '');
		const groups = [...by.values()];
		for (const g of groups) g.list.sort((a, b) => day(b).localeCompare(day(a)));
		groups.sort((a, b) => day(b.list[0]).localeCompare(day(a.list[0])) || a.name.localeCompare(b.name));
		const cards = groups.map((g) => {
			const card = node('section', 'mg-champ');
			card.setAttribute('aria-label', g.name);
			// Its name the way to its page (UV, 19 Dec: "Yes, for now")
			const name = node('p', 'mg-champ-name'), link = node('a', null, g.name);
			link.href = '/championship/?c=' + encodeURIComponent(g.id);
			name.append(link);
			card.append(name, ...[].concat(o.draw(g.list)));
			return card;
		});
		return { cards, rest };
	}

	// Facts as the Details card lays them (.mg-facts): [[label, text or node], …]
	// A match as a row in its state's colour (8 Dec, new-ui.md §6 and §10 MT22,
	// HM1; ui-list 19: a match's state is the colour of its label, never a
	// badge): who, a line each for what else is said, and the score large at
	// its end. state: scheduled (grey), in_progress (yellow), complete (green),
	// abandoned or disputed (red), asked (yellow: it waits on the reader).
	// score: { mine, theirs, mark } (mark false: nobody's side picked out, as
	// for a referee; live: its key for TDC.liveFade); null or left out: a dash.
	// said: the state in words, read out and the row's tooltip. pic: the other
	// side's picture (matchPic). Every list of matches (UV, 15 Dec): My Matches, a
	// profile's, the Players page's feed and a league night's own
	// The other side's picture: a person's, a tap on it opening their profile
	// and the row their match (UV, 5 Nov); a team's, with team set
	function matchPic({ picture, name, player_id, team }) {
		if (!team) return TDC.profilePic(face(picture, name, { lazy: true }), player_id);
		const box = node('span', 'team-pic');
		box.append(TDC.teamPic(picture));
		return box;
	}
	// A score in a row or a card is written 3 : 1 (UV, 17 Nov; every page, 15 Dec);
	// in a sentence it stays 3–1
	const scoreSaid = (a, b) => a + ' : ' + b;
	function matchRow(o) {
		const row = node(o.href ? 'a' : 'div', 'mg-match-row is-' + (o.state || 'scheduled') + (o.cls ? ' ' + o.cls : ''));
		if (o.href) row.href = o.href;
		if (o.said) { row.title = o.said; row.append(node('span', 'mg-sr', o.said + ':')); }
		if (o.pic != null) { const pic = node('span', 'mg-match-row-pic'); pic.append(o.pic); row.append(pic); }
		const words = node('span', 'mg-match-row-words');
		words.append(node('span', 'mg-match-row-name', o.name));
		for (const l of (o.lines || []).filter((x) => x != null && x !== '')) { const line = node('span', 'mg-match-row-line'); line.append(l); words.append(line); }
		row.append(words);
		const s = o.score, score = node('span', 'mg-match-row-score');
		if (!s) score.append(node('span', 'is-quiet', '–'));
		else if (s.live) { score.textContent = scoreSaid(s.mine, s.theirs); score.dataset.live = s.live; }   // words alone, which is what fades
		else {
			const won = s.mark !== false && s.mine > s.theirs, lost = s.mark !== false && s.mine < s.theirs;
			score.append(node('span', won ? 'is-won' : lost ? 'is-quiet' : null, String(s.mine)), node('span', 'is-quiet mg-match-row-colon', ':'), node('span', won || lost ? 'is-quiet' : null, String(s.theirs)));
		}
		row.append(score);
		return row;
	}

	// A result in a compact list (UV, 18 Dec: "as compact as possible"; the
	// profile's tile lists and a competition's Player view): a square at its
	// start (W, L or D, won filled in the player's colour), a name, a grey line,
	// the frames as small squares in the order played (won in the colour, lost
	// grey, a yellow edge on one they broke) and the score or place at its end.
	// o: { href, mark: 'won' | 'lost' | 'level' (none: no square), tone: 'me'
	// (green) | 'them' (cream), name, sub, end: words or a node, frames: [{ won, broke }],
	// pic: a picture at its start (a node), onTap: the row a button doing that (the list
	// of events' clubs, UV 20 Dec: "just pic and name in a row, each as a button") }
	const RESULT_LETTER = { won: 'W', lost: 'L', level: 'D' };
	function resultRow(o) {
		const row = node(o.href ? 'a' : o.onTap ? 'button' : 'div', 'mg-rrow');
		if (o.href) row.href = o.href;
		if (o.onTap) {
			row.type = 'button';
			row.dataset.noDots = '';   // a filter waits on nothing
			row.addEventListener('click', o.onTap);
		}
		const tone = o.tone === 'me' ? 'me' : 'them';
		if (o.pic) { const p = node('span', 'mg-rrow-pic'); p.append(o.pic); row.append(p); }
		if (o.mark) row.append(node('span', 'mg-rrow-mark is-' + o.mark + ' is-' + tone, RESULT_LETTER[o.mark]));
		const text = node('span', 'mg-rrow-text');
		text.append(node('span', 'mg-rrow-name', o.name), node('span', 'mg-rrow-sub', o.sub || ''));
		if (o.frames && o.frames.length) {
			const sq = node('span', 'mg-rrow-squares');
			for (const f of o.frames) sq.append(node('span', 'mg-rrow-sq' + (f.won ? ' is-won is-' + tone : '') + (f.broke ? ' is-broke' : '')));
			const w = o.frames.filter((f) => f.won).length;
			sq.setAttribute('aria-label', w + ' frames won, ' + (o.frames.length - w) + ' lost');
			text.append(sq);
		}
		row.append(text, o.end instanceof Node ? o.end : node('span', 'mg-rrow-end', o.end == null ? '' : String(o.end)));
		return row;
	}
	// Numbers as tiles in a row (the profile's four, a player's in a competition):
	// each a number large in the display face, its word grey under it; two numbers
	// a tile on Compare, each in its player's colour. t: { key, name, vals: [{ text,
	// tone }], label, on } (on given: the tile is a button)
	function tile(t) {
		const el = node(t.on ? 'button' : 'div', 'mg-tile');
		if (t.on) { el.type = 'button'; el.addEventListener('click', t.on); }
		if (t.key) el.dataset.list = t.key;
		const vals = node('span', 'mg-tile-vals');
		for (const v of t.vals) vals.append(node('span', 'mg-tile-val' + (v.tone ? ' is-' + v.tone : ''), v.text));
		el.append(vals, node('span', 'mg-tile-name', t.name));
		if (t.label) el.setAttribute('aria-label', t.label);
		return el;
	}

	function facts(rows) {
		const dl = node('dl', 'mg-facts');
		for (const [label, value] of rows.filter((r) => r && r[1] != null && r[1] !== '')) {
			const dd = node('dd');
			dd.append(value);
			dl.append(node('dt', null, label), dd);
		}
		return dl;
	}
	// A row that opens a screen or a card: what it is, what it holds now in
	// grey, an arrow (the person screen's rows, for any card). on: null, shown
	// and not pressed (no arrow)
	function openRow(words, now, on, key) {
		const b = node('button', 'mg-person-row' + (on ? '' : ' is-still'));
		b.type = 'button';
		b.dataset.noDots = '';
		if (key) b.dataset.act = key;
		const nowBox = node('span', 'mg-person-row-now');
		nowBox.append(now == null ? '' : now);
		const name = node('span', 'mg-person-row-name');
		name.append(words);
		b.append(name, nowBox);
		if (on) {
			b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7"/></svg>');
			b.addEventListener('click', () => on(b));
		} else b.disabled = true;
		return b;
	}
	// A heading over a group on a card: grey, in the display face (.mg-add-head, design.css)
	const heading = (text) => node('p', 'mg-add-head', text);
	// Choice buttons (in-place-editing.md §2): words with no box, the chosen one
	// a green line round it. options: [[key, words], …] → { el, value, set(key) }
	function choices(options, value, onChange, label) {
		const row = node('div', 'mg-sizes mg-choice-row');
		row.setAttribute('role', 'group');
		if (label) row.setAttribute('aria-label', label);
		let now = value;
		const buttons = options.map(([key, words]) => {
			const b = node('button', 'mg-size', words);
			b.type = 'button';
			b.dataset.choice = key;
			b.dataset.noDots = '';
			b.addEventListener('click', () => { set(key); if (onChange) onChange(key); });
			row.append(b);
			return b;
		});
		function set(key) {
			now = key;
			buttons.forEach((b) => { const on = b.dataset.choice === String(key); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
		}
		set(now);
		return { el: row, get value() { return now; }, set };
	}
	// A field: its label, its control, a hint (the settings screen's, .mg-entry-set)
	let fieldCount = 0;
	function field(labelText, control, hint) {
		const f = node('div', 'field');
		if (!control.id) control.id = 'mg-field-' + (++fieldCount);
		const label = node('label', null, labelText);
		label.htmlFor = control.id;
		f.append(label, control);
		if (hint) f.append(node('div', 'hint', hint));
		return f;
	}
	const input = (type, value, attrs) => {
		const i = node('input');
		i.type = type;
		if (value != null) i.value = value;
		for (const [k, v] of Object.entries(attrs || {})) i.setAttribute(k, v);
		return i;
	};
	// The red cross at a row's end (.mg-remove)
	function cross(label, on) {
		const b = node('button', 'mg-remove');
		b.type = 'button';
		b.setAttribute('aria-label', label);
		b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
		b.addEventListener('click', () => on(b));
		return b;
	}
	// What can be tapped, shown once (in-place-editing.md §2): for whoever may
	// change a page, each part that opens a card for them is outlined in green
	// as the page opens, once a visit (the tournament page's showTaps, for any
	// page): parts: the elements; key: what "once" is kept under
	const cued = new Set();
	function cueTaps(parts, key) {
		if (cued.has(key)) return;
		cued.add(key);
		for (const p of parts) if (p) p.classList.add('mg-tap-cue');
		setTimeout(() => { for (const p of parts) if (p) p.classList.remove('mg-tap-cue'); }, 1700);   // as the animation (parts.css, mg-tap-cue)
	}

	return {
		ring, picBox, byRank, ROLE_NAME, roleName, initials, face, names, person, under, readNames, bannerPerson, clockMark, whole, marked, whenLine, statusBadge, message,
		search, findPeople, matching, addBox, stops, smallBanner, championshipCards, eventState, matchRow, matchPic, scoreSaid, resultRow, tile, facts, openRow, heading, choices, field, input, cross, cueTaps,
		get STATUS_WORDS() { return statusWords(); }
	};
})();

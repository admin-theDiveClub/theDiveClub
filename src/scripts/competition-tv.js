// The TV page, a tournament's or a league season's (/competition/tv/?c=<id>;
// a league since 8 Dec, docs/design/new-ui.md §6: one follow page for both,
// "the league's follow page with the night strip on its side". For a league
// the side holds the season's nights as squares under the tiles and the
// cloth the chosen night's matches, fitted: fitNight below). UV, 7 Dec: "Lets make
// the competition follow page (the tv page) ... based on the new UI", then
// "implement on the site"; docs/systems/competition.md, "The TV page"). The
// tournament page's own script (competition.js) has drawn the tiles, the
// players and the draw into this page's boxes, read from the live database
// and kept up to date as there; this lays them out as a TV shows them
// (stylesheets/competition-tv.css) and adds what only the TV has:
//
//   - The pool table under the draw (UV, 7 Dec: "I also like using the table
//     animation on the bracket rather than on the league details. But only
//     here, on the follow page"): the pool table (pool-table.js) as the main part's ground,
//     the players and the draw laid on its cloth, as the follow page of 28 Nov.
//   - The event's details in the side with no table round them, from the
//     banner's own pieces (TDCParts), the name across the side's whole width.
//   - What to do, in the side: "Scan to enter" before play, "Scan for your
//     match" once it is under way (UV: "tell them to scan and their match will
//     open automatically"), the QR large, the short link, the steps. The QR's
//     addresses are the follow page's (docs/systems/tournaments.md, "The
//     follow page"): the tournament's short link until play starts, then
//     /competition/my-match/, which opens the scanner's own match.
//   - The draw fitted to the screen (UV: "fit the entire bracket into the main
//     space and let the cards in the bracket be wider to show as much of the
//     player names as possible (without being unnecessarily long)"): the cards'
//     text as large as the draw's height and width allow, a column as wide as
//     the longest name needs and no wider; fitted again whenever the draw is
//     drawn again (a result, Active only) or the screen changes.
//   - The players before play, fitted the same way.
//   - The site's bar hiding itself and the screen kept awake, as the follow
//     page's.
//
// What it shows comes from the tournament page's script, which says so after
// every drawing ('tdc-competition-drawn' on the document: the banner's view,
// the tournament's id, how players enter). The look on /sandbox/tv/ gives the
// same from its made-up tournament (TDCTv.show; sandbox-tv.js).
//
//   TDCTv.show({ view, cid, entryMode, league })
//       view: the banner's view (parts/banner.js: picture, name, series, day,
//       time, venues, officials, status, code); entryMode: 'td_only',
//       'interested' or 'self_confirm'; league: true for a league season,
//       with teamSize (1: singles) and night (the chosen night in words).
//
// Load after competition-tv-seed.js, competition.js and pool-table.js; needs
// parts/common.js, parts/squares.js and credits-card.js (the QR).
const TDCTv = (() => {
	'use strict';
	const AREA = 'TV page';
	const el = (id) => document.getElementById(id);
	const statusEl = el('mg-status');
	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};
	const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	const frames = (n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); });
	const LIVE = document.documentElement.classList.contains('tv-live');   // the real page, not the look (competition-tv-seed.js)

	/* ---------- The site's bar hides itself ----------
	   As the follow page's bar (tournament-follow.js): gone after 4 s with
	   nothing done, back on any mouse move, tap or key (a TV remote's arrows
	   are keys). The sandbox's own strip of choices goes with it. */
	const bar = document.querySelector('.site-nav'), panel = el('tv-panel');
	const IDLE_MS = 4000;
	let idle = 0;
	const anyOpen = () => !!document.querySelector('#nav-menu-toggle[aria-expanded="true"], #nav-profile[aria-expanded="true"]');
	function wake() {
		if (bar) bar.classList.remove('is-hidden');
		if (panel) panel.classList.add('is-shown');
		clearTimeout(idle);
		idle = setTimeout(function sleep() {
			if (anyOpen() || (bar && bar.matches(':focus-within')) || (panel && panel.matches(':hover'))) { idle = setTimeout(sleep, IDLE_MS); return; }
			if (bar) bar.classList.add('is-hidden');
			if (panel) panel.classList.remove('is-shown');
		}, IDLE_MS);
	}
	['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((type) => window.addEventListener(type, wake, { passive: true }));
	if (bar) bar.classList.add('is-hidden');   // a TV opens on the page alone

	/* ---------- The screen kept awake ----------
	   The follow page's, as it is (tournament-follow.js): the browser's wake
	   lock, taken again whenever the page is shown (a lock goes when the page
	   is hidden). Some browsers (Safari) refuse it until the screen has been
	   touched: then the page asks for one tap and tries again on it. A browser
	   without one is said: the TV itself must be set not to sleep. On the real
	   page only: the look on the sandbox keeps nothing awake. */
	let lock = null, lockSaid = false, lockAsked = false, lockShown = false;
	async function keepAwake() {
		if (document.visibilityState !== 'visible' || lock) return;
		if (!('wakeLock' in navigator)) {
			if (!lockSaid) TDC.error(AREA, 'this browser cannot keep the screen awake. Set the TV not to sleep.', null, statusEl);
			lockSaid = true;
			return;
		}
		try {
			lock = await navigator.wakeLock.request('screen');
			lock.addEventListener('release', () => { lock = null; });
			if (lockShown) { lockShown = false; TDC.status(statusEl, ''); }
		} catch (err) {
			TDC.error(AREA, 'the screen is not being kept awake (' + (err && err.message || err) + '). Tap the screen once, or set the TV not to sleep.', err, statusEl);
			lockShown = true;
			if (!lockAsked) {
				lockAsked = true;
				const again = () => { lockAsked = false; keepAwake(); };
				window.addEventListener('pointerdown', again, { once: true });
				window.addEventListener('keydown', again, { once: true });
			}
		}
	}
	if (LIVE) {
		document.addEventListener('visibilitychange', keepAwake);
		keepAwake();
	}

	/* ---------- The event's details, plain ----------
	   What the tournament page's banner holds, drawn from the same pieces
	   (parts/common.js) with no table round them: the picture in its shield,
	   the status badge under it, the name, the season, the date and time, the
	   venues, whoever runs it. */
	// The name across the banner's whole width, the picture and the lines under
	// it (UV, 7 Dec: "let the event name span the width of the banner and don't
	// spread the event details in the space available but rather keep the
	// spacing we created in the new UI"): each line the banner's own class
	// (parts.css: .mg-event, .mg-series, .mg-when, .mg-venue, .mg-directors),
	// so its size, its trimming and the gaps between are the banner's.
	function drawEvent(v) {
		const box = el('tv-event');
		const name = node('h2', 'mg-event tv-event-name', v.name);
		const pic = node('span', 'tv-event-pic'), shield = node('span', 'tv-event-shield');
		shield.append(TDCParts.picBox(v.picture, v.name));
		pic.append(shield, TDCParts.statusBadge(v.status, v.statusWords));
		const text = node('span', 'tv-event-text');
		if (v.series) text.append(node('span', 'mg-series', v.series));
		if (v.day && !isNaN(v.day)) {
			const when = node('span', 'mg-when');
			when.append(...TDCParts.whenLine(v.day, v.time, ''));
			text.append(when);
		} else if (v.whenText) {
			// A league season's dates, in the banner's own words
			const when = node('span', 'mg-when');
			when.append(...TDCParts.marked(TDCParts.clockMark(), v.whenText));
			text.append(when);
		}
		if (v.venues.length) {
			const venue = node('span', 'mg-venue');
			venue.append(...TDCParts.marked(TDC.venueMark(null), v.venues.join(', ')));
			text.append(venue);
		}
		if (v.officials.length) {
			const who = node('span', 'mg-directors');
			who.append(...TDCParts.byRank(v.officials).map(TDCParts.bannerPerson));
			text.append(who);
		}
		const row = node('div', 'tv-event-row');
		row.append(pic, text);
		box.replaceChildren(name, row);
	}
	// The name as large as one line across the banner allows (Claude's, for UV
	// to change), from the banner heading's own size up to twice it; a name too
	// long for one line at the heading's size wraps, as on the banner
	const NAME_MIN = 1.15, NAME_MAX = 2.3;   // rem
	// A heading as large as one line of its box allows, between least and most (rem)
	function fitLine(head, least, most) {
		if (!head || !head.clientWidth) return;
		const r = rem();
		head.style.whiteSpace = 'nowrap';
		head.style.fontSize = most * r + 'px';
		const size = Math.max(least, Math.min(most, most * head.clientWidth / (head.scrollWidth + 1)));
		head.style.fontSize = Math.floor(size * r * 10) / 10 + 'px';
		head.style.whiteSpace = head.scrollWidth > head.clientWidth + 1 ? '' : 'nowrap';
	}
	// What to do's heading the same way: the one line a player reads from across the room
	const HOW_MIN = 1, HOW_MAX = 1.9;   // rem
	function fitName() {
		fitLine(el('tv-event').querySelector('.tv-event-name'), NAME_MIN, NAME_MAX);
		fitLine(el('tv-how').querySelector('.tv-how-head'), HOW_MIN, HOW_MAX);
	}

	/* ---------- On the cloth ----------
	   The players and the draw sit inside the cushions as pool-table.js reports
	   them ('tdc-hero-bed', as home.js and the follow page read it). */
	const main = el('tv-main'), stage = el('hero-stage');
	function placeOnCloth(bed) {
		if (!bed) return;
		const s = main.style;
		s.setProperty('--bed-top', bed.top + 'px');
		s.setProperty('--bed-left', bed.left + 'px');
		s.setProperty('--bed-right', Math.max(0, stage.clientWidth - bed.right) + 'px');
		s.setProperty('--bed-bottom', Math.max(0, stage.clientHeight - bed.bottom) + 'px');
	}
	stage.addEventListener('tdc-hero-bed', (e) => placeOnCloth(e.detail));
	placeOnCloth(stage.heroBed);

	/* ---------- What to do ----------
	   The words by what a scan does (Claude's, for UV to change), the QR's
	   addresses the follow page's. Before play, where players may put
	   themselves down, the code opens the tournament, to enter; where only
	   whoever runs it enters them, or it is not open yet, it opens the
	   tournament and says no more. Under way it opens the scanner's own match
	   (/competition/my-match/: signed in and on the draw, their match; anyone
	   else, the draw). Finished, the tournament. */
	const ENTER_TAP = { interested: 'Tap I’m interested', self_confirm: 'Tap Confirm my entry' };
	function howFor(state, d) {
		const code = d.view.code || '';
		const page = code ? location.origin + '/' + code : location.origin + '/competition/?c=' + encodeURIComponent(d.cid);
		const typed = code ? location.host + '/' : '';
		if (state === 'play') return { tone: 'live', head: 'Scan for your match', link: location.origin + '/competition/my-match/?c=' + encodeURIComponent(d.cid),
			steps: ['Scan the code with your camera', 'Your match opens by itself'],
			note: 'Not signed in, or not playing right now? It opens the draw.', typedSaid: 'The draw: ', typed, code };
		if (state === 'done') return { tone: 'finished', head: 'Scan for the results', link: page, steps: [], typedSaid: 'or ', typed, code };
		if (d.view.status === 'open' && ENTER_TAP[d.entryMode]) return { tone: 'open', head: 'Scan to enter', link: page,
			steps: ['Scan the code with your camera', 'Sign in, or make an account', ENTER_TAP[d.entryMode]], typedSaid: 'or ', typed, code };
		return { tone: 'done', head: 'Scan for the tournament', link: page, steps: [], typedSaid: 'or ', typed, code };
	}
	// A league night: the code opens the scanner's own matches tonight
	// (/competition/my-match/), the steps the league follow page's (UV, 30 Nov
	// to 2 Dec), by singles or teams
	const LEAGUE_STEPS = {
		singles: ['Scan the code', 'Sign in or sign up', 'Open your match', 'Tap the yellow circle for who won the lag', 'Enter each frame as you play', 'Both players submit at the end'],
		teams: ['Scan the code', 'Sign in or sign up', 'Open your team’s scorecard', 'Captains lock the lineup', 'Enter each frame as you play', 'Both captains sign at the end']
	};
	function howForLeague(d) {
		const code = d.view.code || '';
		return { tone: 'live', head: 'Scan for your matches', link: location.origin + '/competition/my-match/?c=' + encodeURIComponent(d.cid),
			steps: LEAGUE_STEPS[d.teamSize === 1 ? 'singles' : 'teams'], typedSaid: 'The league: ', typed: code ? location.host + '/' : '', code };
	}
	let shownLink = null;   // the QR's link as drawn, so it is drawn again only when it changes
	function drawHow(h) {
		// A demo in this browser: nobody else can open what its code would lead to
		if (typeof TDCDemo !== 'undefined' && TDCDemo.on) h = { tone: 'done', head: 'Scan for The Dive Club', link: TDCDemo.link(h.link), steps: [], note: 'This is a demo: nothing here is real.', code: '' };
		const box = el('tv-how');
		box.dataset.tone = h.tone;
		box.classList.toggle('is-long', h.steps.length > 4);
		const qr = node('div', 'tv-qr');
		qr.setAttribute('role', 'img');
		qr.setAttribute('aria-label', 'A QR code: ' + h.head);
		const steps = node('ol', 'tv-steps');
		h.steps.forEach((words, i) => {
			const li = node('li');
			li.append(node('span', 'tv-step-no', String(i + 1)), node('span', '', words));
			steps.append(li);
		});
		const room = node('div', 'tv-qr-room');
		room.append(qr);
		const parts = [node('h2', 'tv-how-head', h.head), room];
		if (h.code) {
			const link = node('p', 'tv-link');
			link.append(h.typedSaid + h.typed, node('b', '', h.code));
			parts.push(link);
		}
		if (h.steps.length) parts.push(steps);
		if (h.note) parts.push(node('p', 'tv-how-note', h.note));
		box.replaceChildren(...parts);
		shownLink = h.link;
		TDCCredits.loadQr().then(() => { if (shownLink === h.link) qr.replaceChildren(TDCCredits.qrSvg(h.link)); })
			.catch((e) => TDC.error(AREA, 'the QR code could not be drawn.', e, statusEl));
	}

	/* ---------- The draw, fitted ----------
	   --tv-fs is the cards' text and --tv-col a column's width, on the draw's
	   box. Every size in the draw follows the text (competition-tv.css), so one
	   number scales it. The text is the largest at which the whole draw fits
	   the cloth's height, and its columns the cloth's width. A column is as
	   wide as the longest name on the draw needs (picture, name, score), never
	   more ("without being unnecessarily long"), and never more than its share
	   of the width. Where the share is too narrow for the longest player's
	   name, the text gives way, down to SQUEEZE of what the height allows, so
	   names are whole before they are large; past that a name is cut short. */
	const draw = el('mg-matches');
	const GAP = 1.6;        // em between columns (--mg-gap)
	const MIN_COL = 7;      // em: below this a name is all dots
	const ROOM = 4.2;       // em a card needs beside its name: picture, gaps, score, padding, lines
	const MAX_NAME = 13;    // em: a name longer than this is cut short, not the draw widened for it
	const MAX_FS = 1.9;     // rem: a small draw's cards stop growing here
	const SQUEEZE = 0.75;   // how far the text gives way to keep the players' names whole
	// The widest of the names on the draw, in em of the cards' text
	let ink = null;
	function widest(names) {
		if (!names.length) return 0;
		const style = getComputedStyle(names[0]), size = parseFloat(style.fontSize) || 16;
		ink = ink || document.createElement('canvas').getContext('2d');
		ink.font = style.fontStyle + ' ' + style.fontWeight + ' ' + size + 'px ' + style.fontFamily;
		let most = 0;
		for (const words of new Set(names.map((n) => n.textContent))) most = Math.max(most, ink.measureText(words).width);
		return most / size;
	}
	// The page's own room for a tall pair at the top and foot of a lane
	// (competition.js, fitBracket), measured again at the TV's sizes
	function roomForPairs() {
		draw.querySelectorAll('.mg-bracket:not(.is-packed)').forEach((grid) => {
			const rows = new Map();
			for (const r of grid.querySelectorAll(':scope > .mg-round:not(.mg-gf)')) {
				r.style.paddingTop = r.style.paddingBottom = '';
				const k = r.style.gridRow;
				if (!rows.has(k)) rows.set(k, []);
				rows.get(k).push(r);
			}
			for (const list of rows.values()) {
				let up = 0, down = 0;
				for (const r of list) {
					const box = r.getBoundingClientRect();
					if (!box.height) continue;
					for (const m of r.querySelectorAll('.mg-match')) {
						const b = m.getBoundingClientRect();
						up = Math.max(up, box.top - b.top);
						down = Math.max(down, b.bottom - box.bottom);
					}
				}
				if (up > 0.5 || down > 0.5) list.forEach((r) => { r.style.paddingTop = Math.ceil(up) + 'px'; r.style.paddingBottom = Math.ceil(down) + 'px'; });
			}
		});
	}
	// How tall the draw is as it stands: every part of the card but the switch
	function drawHeight() {
		let top = Infinity, bottom = -Infinity;
		for (const k of draw.children) {
			if (k.classList.contains('mg-matches-bar') || !k.offsetParent) continue;
			const r = k.getBoundingClientRect();
			top = Math.min(top, r.top);
			bottom = Math.max(bottom, r.bottom);
			// A packed draw's cards are placed by hand and may reach past their grid
			for (const m of k.querySelectorAll('.mg-match')) { const b = m.getBoundingClientRect(); top = Math.min(top, b.top); bottom = Math.max(bottom, b.bottom); }
		}
		return bottom > top ? bottom - top : 0;
	}
	let fitting = false, again = false;
	async function fitDraw() {
		if (fitting) { again = true; return; }
		if (draw.querySelector('.mg-night-rounds')) { fitNight(); return; }   // a league night (below)
		const grids = [...draw.querySelectorAll('.mg-bracket')];
		if (!grids.length || !draw.clientHeight) return;
		fitting = true;
		try {
			const cs = getComputedStyle(draw), r = rem();
			const availW = draw.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
			const availH = draw.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
			const cols = Math.max(1, ...grids.map((g) => Number(g.style.getPropertyValue('--mg-rounds')) || 1));
			// A column that cuts no name at all (who is still to come included), and one that cuts no player's
			const all = Math.min(widest([...draw.querySelectorAll('.mg-side-name')]) || MAX_NAME, MAX_NAME) + ROOM;
			const people = Math.min(widest([...draw.querySelectorAll('.mg-side[data-key] .mg-side-name')]), MAX_NAME) + ROOM;
			const share = (f) => (availW - (cols - 1) * GAP * f) / cols;          // a column's share of the width, at text f
			const widthFor = (em) => availW / (cols * em + (cols - 1) * GAP);     // the text at which columns em wide fill the width
			const most = Math.min(MAX_FS * r, widthFor(MIN_COL));
			let fs = most, byHeight = 0;
			for (let i = 0; i < 7; i++) {
				const col = Math.max(MIN_COL * fs, Math.min(all * fs, share(fs)));
				draw.style.setProperty('--tv-fs', fs + 'px');
				draw.style.setProperty('--tv-col', col + 'px');
				// Active only places its cards by hand (packBracket), on a resize; anything else by the page's own layout
				if (draw.querySelector('.mg-bracket.is-packed')) { window.dispatchEvent(new Event('resize')); await frames(2); }
				else roomForPairs();
				const h = drawHeight();
				if (!h) break;
				if (h <= availH && (fs >= most - 0.01 || h >= availH * 0.97)) { byHeight = fs; break; }
				fs = Math.min(most, fs * (availH / h) * (h > availH ? 0.995 : 1));
				byHeight = fs;
			}
			// The players' names whole before large: the text gives way to the width, so far
			const whole = Math.max(byHeight * SQUEEZE, Math.min(byHeight, widthFor(people)));
			if (whole < byHeight - 0.01) {
				draw.style.setProperty('--tv-fs', whole + 'px');
				draw.style.setProperty('--tv-col', Math.max(MIN_COL * whole, Math.min(all * whole, share(whole))) + 'px');
				if (draw.querySelector('.mg-bracket.is-packed')) { window.dispatchEvent(new Event('resize')); await frames(2); }
				else roomForPairs();
			}
		} catch (e) {
			TDC.error(AREA, 'the draw could not be fitted to the screen.', e, statusEl);
		}
		await frames(2);   // what the fit itself changed is not a new draw
		fitting = false;
		if (again) { again = false; fitDraw(); }
	}
	let asked = 0;
	const askFit = () => { if (fitting) { again = true; return; } cancelAnimationFrame(asked); asked = requestAnimationFrame(fitDraw); };
	new MutationObserver(() => { if (!fitting) askFit(); }).observe(draw, { childList: true, subtree: true });
	new ResizeObserver(askFit).observe(draw);

	/* ---------- A league night's matches, fitted ----------
	   The chosen night as the page's Rounds view lays it (competition.js,
	   nightRounds): the night's name, a session's line, a row a match. The
	   text is the largest at which every match fits the cloth and no name is
	   cut, in one, two or three columns, whichever gives the larger text
	   (--tv-fs, --tv-night-cols). Never below MIN_NIGHT: when even that does
	   not fit, the text stays there and the matches scroll (UV, 30 Nov:
	   "scrollable when things don't fit"). */
	const MIN_NIGHT = 1, MAX_NIGHT = 2.2;   // rem (the floor Claude's, as the league follow page's)
	function fitNight() {
		const list = draw.querySelector('.mg-night-rounds');
		if (!list || !draw.clientHeight) return;
		fitting = true;
		try {
			const r = rem(), cs = getComputedStyle(draw);
			const availH = draw.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
			const fits = () => list.scrollHeight <= availH + 1 && list.scrollWidth <= list.clientWidth + 1
				&& [...list.querySelectorAll('.mg-side-name')].every((n) => n.scrollWidth <= n.clientWidth + 1);
			const top = draw.scrollTop;   // the place scrolled to, kept across a re-read and a refit
			draw.classList.remove('is-scrolling');
			let best = { size: 0, cols: 1 };
			for (let cols = 1; cols <= 3; cols++) {
				draw.style.setProperty('--tv-night-cols', String(cols));
				draw.style.setProperty('--tv-fs', MIN_NIGHT * r + 'px');
				if (!fits()) continue;
				let lo = MIN_NIGHT, hi = MAX_NIGHT;
				for (let i = 0; i < 10; i++) {
					const mid = (lo + hi) / 2;
					draw.style.setProperty('--tv-fs', mid * r + 'px');
					if (fits()) lo = mid; else hi = mid;
				}
				if (lo > best.size + 0.02) best = { size: lo, cols };
			}
			if (best.size) {
				draw.style.setProperty('--tv-night-cols', String(best.cols));
				// A little under the largest fit: a name within a pixel of its room passes the test and is still cut
				draw.style.setProperty('--tv-fs', Math.max(MIN_NIGHT, best.size * 0.97) * r + 'px');
			} else {
				draw.style.setProperty('--tv-night-cols', '2');
				draw.style.setProperty('--tv-fs', MIN_NIGHT * r + 'px');
				draw.classList.add('is-scrolling');
				draw.scrollTop = top;
			}
		} catch (e) {
			TDC.error(AREA, 'the night’s matches could not be fitted to the screen.', e, statusEl);
		}
		requestAnimationFrame(() => requestAnimationFrame(() => { fitting = false; }));
	}

	/* ---------- The players before play, fitted ----------
	   The places as squares over them, then the two lists: the text and
	   Confirmed's columns chosen so every name shows, the largest text that
	   fits. The tournament page draws its own places; the look's script
	   (sandbox-create.js) has none, so one is drawn for it here. */
	const players = el('mg-entities');
	function drawPlaces() {
		if (LIVE) return;
		const rows = (side) => players.querySelectorAll('.mg-entity-list[data-side="' + side + '"] tbody tr:not(.mg-entity-none)').length;
		const interested = rows('left'), confirmed = rows('right'), max = 32, free = Math.max(0, max - confirmed);   // only the confirmed take a place (UV, 8 Dec)
		const words = interested + ' interested · ' + confirmed + '/' + max + ' confirmed';   // as the tournament page (UV, 10 Dec)
		const shown = Math.min(interested, free);   // the blocks stay the maximum: an interested name sits in a free place
		const meter = TDCSquares.meter({ groups: [{ state: 'in', count: confirmed }, { state: 'waiting', count: shown }, { state: 'free', count: free - shown }], words, said: 'Places: ' + words });
		meter.classList.add('mg-places');
		const was = players.querySelector(':scope > .mg-places');
		if (was) was.replaceWith(meter); else players.prepend(meter);
	}
	let listing = false;
	function fitPlayers() {
		const sides = players.querySelector('.mg-entity-sides');
		if (!sides || !sides.clientHeight || listing) return;
		listing = true;
		try {
			drawPlaces();
			const r = rem(), fits = () => [...sides.querySelectorAll('.mg-entity-list')].every((l) => l.getBoundingClientRect().bottom <= sides.getBoundingClientRect().bottom + 1);
			let best = { size: 0, cols: 1 };
			for (let cols = 1; cols <= 4; cols++) {
				players.style.setProperty('--tv-cols', String(cols));
				let lo = 0.5, hi = 1.5;
				for (let i = 0; i < 10; i++) {
					const mid = (lo + hi) / 2;
					players.style.setProperty('--tv-list', mid * r + 'px');
					if (fits()) lo = mid; else hi = mid;
				}
				if (lo > best.size + 0.02) best = { size: lo, cols };
			}
			players.style.setProperty('--tv-cols', String(best.cols));
			players.style.setProperty('--tv-list', best.size * r + 'px');
		} catch (e) {
			TDC.error(AREA, 'the players could not be fitted to the screen.', e, statusEl);
		}
		requestAnimationFrame(() => requestAnimationFrame(() => { listing = false; }));
	}
	new MutationObserver(() => { if (!listing) requestAnimationFrame(fitPlayers); }).observe(players, { childList: true, subtree: true });
	new ResizeObserver(() => { if (!listing) fitPlayers(); }).observe(players);

	/* ---------- What the tournament is now ----------
	   Called after every drawing of the tournament. The players until play
	   starts, then the draw (the follow page's rule, DECISIONS 28 Nov: "The
	   follow page keeps the entrants until play starts"), by the tournament's
	   own status, as the tournament page turns its players into standings. The
	   side is drawn again only when what it shows has changed. */
	let shown = '';
	function show(d) {
		try {
			// A league season: its night's matches from the first day to the last
			const v = d.view, state = d.league ? 'league' : v.status === 'in_progress' ? 'play' : v.status === 'complete' ? 'done' : 'entries';
			document.documentElement.dataset.tvState = state;
			const h = d.league ? howForLeague(d) : howFor(state, d);
			if (d.league) tomorrow();
			const now = JSON.stringify([v.picture, v.name, v.series, v.day ? +v.day : null, v.time, v.whenText, v.venues, v.officials.map((o) => [o.display_name, o.avatar_path, o.role, o.role_name]), v.status, h]);
			if (now !== shown) {
				shown = now;
				drawEvent(v);
				drawHow(h);
				fitName();
			}
			askFit();
			if (state === 'entries') requestAnimationFrame(fitPlayers);
		} catch (e) {
			TDC.error(AREA, 'the side of the TV page could not be drawn.', e, statusEl);
		}
	}
	// A league's TV moves on to the next night by itself: the page opens on
	// tonight's (competition.js, layLeague: a night runs to 06:00), so it is
	// opened again just after 06:00. The real page only
	let dawn = 0;
	function tomorrow() {
		if (dawn || !LIVE) return;
		const at = new Date();
		at.setHours(6, 1, 0, 0);
		if (at <= new Date()) at.setDate(at.getDate() + 1);
		dawn = setTimeout(() => location.reload(), at - new Date());
	}
	// An error on the page's line goes by itself (UV, 8 Dec: "a pop-up-style
	// card that goes away after 3 seconds"; the card is competition-tv.css's,
	// #mg-status); the console keeps it. Nobody is at a TV to read it twice
	const ERROR_MS = 3000;
	if (el('tv')) TDC.fadeErrors(el('tv'), ERROR_MS);
	document.addEventListener('tdc-competition-drawn', (e) => show(e.detail));
	// The fonts arriving change every width and height
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitName(); askFit(); fitPlayers(); });
	window.addEventListener('resize', fitName);

	return { show };
})();

// The tournament follow page (/tournaments/follow/?t=<id>; UV, 28 Nov;
// docs/systems/tournaments.md, "The follow page").
//
// A TD puts it on a TV at the venue and leaves it for the night, "knowing
// that everything will just work". Signed in only (TVs will sign in by QR);
// any signed-in account may open it (UV, 28 Nov).
//
// One read, tdc_tournament_follow, every 10 s while shown, and again when the
// screen wakes or the network comes back. What it shows follows the read:
//   - before play starts: the QR opens the tournament's short link (strangers
//     land on the poster to enter, entrants on the draw); the entrants on the
//     right, even once a draw is made (UV, 28 Nov, later: "Before a match is
//     started, you should show clean list of entrants and confirmed players";
//     until then the bracket replaced them as soon as the draw existed).
//   - play started: the bracket on the right, the draw page itself in a frame
//     with &tv=1 (tournament-bracket.js), which is live on its own and reads
//     again every 30 s; the QR opens /tournaments/my-match/, each player's own
//     match on the draw, otherwise the draw (UV, 28 Nov).
// A failed read is said on the page and the next one tries again; the last
// good picture stays up meanwhile. The screen is kept awake where the browser
// allows it, and the site's bar hides itself, as on the wallpaper.
//
// Needs: tdc.js, credits-card.js (the QR look), match-settings.js,
// poster-words.js (the poster's words for the format and rules).

(() => {
	const AREA = 'Follow';
	const EVERY = 10000;    // ms between reads (as the public draw, 27 Nov)
	const IDLE_MS = 4000;   // the bar hides after this long with nothing done (the wallpaper's)
	const W = TDCPosterWords;

	const el = (id) => document.getElementById(id);
	const els = {
		name: el('fw-name'), qr: el('fw-qr'), scan: el('fw-scan'), link: el('fw-link'),
		facts: el('fw-facts'), main: el('fw-main'), entrants: el('fw-entrants'),
		bracket: el('fw-bracket'), status: el('page-status'), state: el('fw-state'), tpic: el('fw-tpic')
	};
	// The formats whose draft draw is shown beside the entrants (29 Nov).
	const KNOCKOUT = new Set(['single_elimination', 'double_elimination']);
	const tournamentId = new URLSearchParams(location.search).get('t');

	const node = (tag, cls, text) => {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	// ─── The bar hides itself (as wallpaper.js) ───
	// Back on any mouse move, tap or key (a TV remote's arrows are keys); never
	// hidden while its menu or profile panel is open.
	const bar = document.querySelector('.site-nav');
	let idle = null;
	const anyOpen = () => !!document.querySelector('#nav-menu-toggle[aria-expanded="true"], #nav-profile[aria-expanded="true"]');
	function wake() {
		if (!bar) return;
		bar.classList.remove('is-hidden');
		clearTimeout(idle);
		idle = setTimeout(function sleep() {
			if (anyOpen() || bar.matches(':focus-within')) { idle = setTimeout(sleep, IDLE_MS); return; }
			bar.classList.add('is-hidden');
		}, IDLE_MS);
	}
	['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((type) => {
		window.addEventListener(type, wake, { passive: true });
	});
	wake();

	// ─── The screen kept awake ───
	// The browser's wake lock, taken again whenever the page is shown (a lock
	// goes when the page is hidden). Some browsers (Safari) refuse it until the
	// screen has been touched: then the page asks for one tap and tries again on
	// it. A browser without one is said: the TV itself must be set not to sleep.
	let lock = null, lockSaid = false, lockAsked = false, lockShown = false;
	async function keepAwake() {
		if (document.visibilityState !== 'visible' || lock) return;
		if (!('wakeLock' in navigator)) {
			if (!lockSaid) TDC.error(AREA, 'this browser cannot keep the screen awake. Set the TV not to sleep.', null, els.status);
			lockSaid = true;
			return;
		}
		try {
			lock = await navigator.wakeLock.request('screen');
			lock.addEventListener('release', () => { lock = null; });
			if (lockShown) { lockShown = false; TDC.status(els.status, ''); }
		} catch (err) {
			TDC.error(AREA, 'the screen is not being kept awake (' + (err && err.message || err) + '). Tap the screen once, or set the TV not to sleep.', err, els.status);
			lockShown = true;
			if (!lockAsked) {
				lockAsked = true;
				const again = () => { lockAsked = false; keepAwake(); };
				window.addEventListener('pointerdown', again, { once: true });
				window.addEventListener('keydown', again, { once: true });
			}
		}
	}

	// ─── Drawing ───
	let shownLink = null;    // the QR's link as drawn, so it is drawn again only when it changes
	let framed = false;      // the bracket's frame loaded

	function drawQr(link) {
		if (link === shownLink) return Promise.resolve();
		shownLink = link;
		return TDC.busy(els.qr, TDCCredits.loadQr(), els.status).then(() => {
			if (shownLink === link) els.qr.replaceChildren(TDCCredits.qrSvg(link));
		});
	}

	// The details in three groups (UV, 2 Dec: the side made to communicate):
	// when, with where under it; the game, with its format under it; how many
	// are playing, the number large. The values alone on screen (UV, 2 Dec:
	// "Remove the where when, etc. labels"); each label kept for a screen reader.
	function factGroup(cls, label, main, sub) {
		if (!main) return null;
		const g = node('div', 'fw-fact ' + cls);
		const top = node('p', 'fw-fact-main');
		top.append(node('span', 'visually-hidden', label + ': '), document.createTextNode(main));
		g.append(top);
		if (sub) g.append(node('p', 'fw-fact-sub', sub));
		return g;
	}

	const confirmedOf = (t) => t.entrants.filter((e) => e.status === 'confirmed').length;

	// Who runs it (UV, 2 Dec: "Show TDs with pics"): each director's picture
	// (or initials) and name, "Tournament director(s)" under them.
	function directorsGroup(list) {
		if (!list || !list.length) return null;
		const g = node('div', 'fw-fact fw-tds');
		const row = node('p', 'fw-fact-main fw-td-list');
		row.append(node('span', 'visually-hidden', 'Run by: '));
		for (const d of list) {
			const who = node('span', 'fw-td');
			who.append(avatar(d), node('span', 'fw-td-name', d.display_name || ''));
			row.append(who);
		}
		g.append(row, node('p', 'fw-fact-sub', list.length === 1 ? 'Tournament director' : 'Tournament directors'));
		return g;
	}

	let factsKey = '';   // what the details were drawn from: redrawn only on a change, so no picture reloads every read
	function drawFacts(t, venues) {
		const confirmed = confirmedOf(t);
		const race = t.win_condition_type
			? (t.win_condition_type === 'free_play' || !t.win_condition_target
				? W.ruleText('win_condition_type', t.win_condition_type)
				: W.ruleText('win_condition_type', t.win_condition_type) + ' ' + t.win_condition_target)
			: null;
		const game = [t.discipline ? W.ruleText('discipline', t.discipline) : null, race].filter(Boolean).join(' · ');
		// Where first, when under it (UV, 2 Dec: "Swap venue and date formatting").
		const where = venues.map((v) => v.name).filter(Boolean).join(', ');
		const when = W.startsAt(t.starts_at);
		const key = JSON.stringify([where, when, game, t.format, confirmed, t.max_entrants, t.directors]);
		if (key === factsKey) return;
		factsKey = key;
		els.facts.replaceChildren(...[
			where ? factGroup('fw-where', 'Where', where, when) : factGroup('fw-where', 'When', when, null),
			factGroup('fw-game', 'Game', game, W.FORMAT[t.format] || t.format),
			factGroup('fw-players', 'Players', String(confirmed),
				t.max_entrants ? 'of ' + t.max_entrants + ' confirmed' : (confirmed === 1 ? 'player' : 'players') + ' confirmed'),
			directorsGroup(t.directors)
		].filter(Boolean));
	}

	// The tournament's picture above its name (UV, 2 Dec: "add in the
	// tournament pic (should be inherited from venue if not set)"): its own,
	// else its first venue's with one, else the empty shield, as the poster.
	let picKey = null;
	function drawPicture(t, venues) {
		const v = venues.find((x) => x.picture_path);
		const key = t.picture_path ? 't:' + t.picture_path : v ? 'v:' + v.picture_path : '';
		if (key === picKey) return;
		picKey = key;
		els.tpic.replaceChildren(t.picture_path ? TDC.tournamentPic(t.picture_path, t.name)
			: v ? TDC.shieldPic('venue-pictures', v.picture_path, v.name)
			: TDC.tournamentPic(null, t.name));
	}

	// Under the name (UV, 2 Dec): entries open (or full) until play starts, a
	// draft draw said beside it; nothing once play starts (UV, 2 Dec: "Remove
	// the live badge").
	function drawState(t) {
		const s = els.state;
		s.replaceChildren();
		s.title = '';
		s.hidden = !!t.started;
		if (t.started) return;
		const full = t.max_entrants && confirmedOf(t) >= t.max_entrants;
		s.append(document.createTextNode(full ? 'Entries full' : 'Entries open'));
		if (t.has_draw) {
			s.append(node('span', 'fw-state-draft', ' · Draft draw'));
			s.title = 'The draw changes with the confirmed players until a match is started.';
		}
	}

	function avatar(e) {
		const url = TDC.pictureUrl('player-avatars', e.avatar_path);
		if (url) {
			const img = node('img', 'fw-pic');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			return img;
		}
		const initials = (e.display_name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		return node('span', 'fw-pic fw-initials', initials);
	}

	function group(title, list) {
		if (!list.length) return null;
		const sec = node('section', 'fw-group');
		const head = node('h2', 'fw-group-head', title + ' ');
		head.append(node('span', 'fw-count', '(' + list.length + ')'));
		const ul = node('ul', 'fw-list');
		for (const e of list) {
			const li = node('li', 'fw-person');
			li.append(avatar(e), node('span', 'fw-person-name', e.display_name || 'Player'));
			ul.append(li);
		}
		sec.append(head, ul);
		return sec;
	}

	function drawEntrants(t) {
		const confirmed = t.entrants.filter((e) => e.status === 'confirmed');
		const interested = t.entrants.filter((e) => e.status === 'interested');
		const parts = [group('Confirmed', confirmed), group('Interested', interested)].filter(Boolean);
		if (!parts.length) parts.push(node('p', 'fw-empty', 'No one has entered yet. Scan the code to be the first.'));
		const was = els.entrants.textContent;
		els.entrants.replaceChildren(...parts);
		watchEntrants();
		if (els.entrants.textContent !== was) fitEntrants();
	}

	// The entrants fill their part of the screen without scrolling: the largest
	// text (--fw-list-size, rem) at which every name fits, found by halving.
	// Fitted again whenever the list's room or the names' own size changes
	// after a fit (29 Nov: a status line appearing under the panel took 69px
	// from it, and the list overflowed the table until the next read; a font
	// or a picture arriving late does the same). The fit's own changes are
	// ignored: they land in the same frame, before fitting is cleared.
	let fitting = false;
	const watchList = new ResizeObserver(() => { if (!fitting) fitEntrants(); });
	function watchEntrants() {
		watchList.disconnect();
		watchList.observe(els.entrants);
		for (const c of els.entrants.children) watchList.observe(c);
	}
	function fitEntrants() {
		const box = els.entrants;
		if (box.hidden || !box.clientHeight) return;
		fitting = true;
		requestAnimationFrame(() => requestAnimationFrame(() => { fitting = false; }));
		const fits = () => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
		let lo = 0.5, hi = 3;
		for (let i = 0; i < 12; i++) {
			const mid = (lo + hi) / 2;
			box.style.setProperty('--fw-list-size', mid + 'rem');
			if (fits()) lo = mid; else hi = mid;
		}
		box.style.setProperty('--fw-list-size', lo + 'rem');
	}
	// On a wide screen the QR is as large as the side leaves once everything
	// else in it is drawn: the side's height less the other lines and the gaps,
	// no wider than the side and never over 40% of the screen's height (UV,
	// 28 Nov: smaller, leaving the screen to the entrants and the draw)
	// (follow.css, --fw-qr-size). On a tall screen the
	// side's height follows its content, so the stylesheet sizes it.
	const side = document.querySelector('.fw-side');
	const wide = matchMedia('(orientation: landscape)');
	// A long name on a short screen (a phone on its side) would leave the QR
	// almost nothing, so the side's words shrink first (--fw-side, down to half)
	// until the QR has at least half the side's height or its full width.
	// The side's words at 80%, as its column and the QR's cap (UV, 2 Dec:
	// "let the qr code and left section be smaller ... 80% of current size").
	const SIDE = 0.8;
	function fitSide() {
		side.style.setProperty('--fw-side', String(SIDE));
		if (!wide.matches) { els.qr.style.removeProperty('--fw-qr-size'); return; }
		const roomLeft = () => {
			const gap = parseFloat(getComputedStyle(side).rowGap) || 0;
			let taken = 0, others = 0;
			for (const c of side.children) {
				if (c === els.qr || c.hidden || getComputedStyle(c).display === 'none') continue;
				taken += c.offsetHeight;
				others++;
			}
			return side.clientHeight - taken - gap * others;
		};
		const want = Math.min(side.clientWidth, side.clientHeight / 2);
		let scale = SIDE, room = roomLeft();
		while (room < want && scale > SIDE / 2) {
			scale = Math.round((scale - 0.1) * 10) / 10;
			side.style.setProperty('--fw-side', String(scale));
			room = roomLeft();
		}
		els.qr.style.setProperty('--fw-qr-size', Math.floor(Math.max(64, Math.min(side.clientWidth, room, innerHeight * 0.32))) + 'px');
	}
	function fitAll() { fitSide(); fitEntrants(); }

	// Errors clear themselves after 5 s on this screen (UV, 2 Dec; TDC.fadeErrors).
	TDC.fadeErrors(document.body, 5000);

	// The cloth (UV, 2 Dec: "Content should not be cut off before the edges
	// of the table"): the entrants and the bracket are laid on the cloth as
	// hero.js reports it (the cushions' noses, 'tdc-hero-bed', as home.js
	// does), not on a guess at the rails' reach (--fw-cloth, kept in
	// follow.css until the table is laid out).
	const heroStage = el('hero-stage');
	function placeOnCloth(bed) {
		if (!bed || !heroStage) return;
		const s = els.main.style;
		s.setProperty('--bed-top', bed.top + 'px');
		s.setProperty('--bed-left', bed.left + 'px');
		s.setProperty('--bed-right', Math.max(0, heroStage.clientWidth - bed.right) + 'px');
		s.setProperty('--bed-bottom', Math.max(0, heroStage.clientHeight - bed.bottom) + 'px');
	}
	if (heroStage) {
		heroStage.addEventListener('tdc-hero-bed', (e) => placeOnCloth(e.detail));
		placeOnCloth(heroStage.heroBed);
	}

	let resizeTimer = 0;
	window.addEventListener('resize', () => {
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(fitAll, 200);
	});
	// The display font arriving changes the name's height.
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);

	function draw(t, venues) {
		document.title = t.name + ' — The Dive Club';
		els.name.textContent = t.name;
		drawPicture(t, venues);
		drawState(t);
		drawFacts(t, venues);

		// The QR: entering until play starts, then each player's match.
		const enter = t.short_code
			? location.origin + '/T-' + t.short_code
			: location.origin + '/tournaments/poster/?t=' + encodeURIComponent(t.id);
		const link = t.started ? location.origin + '/tournaments/my-match/?t=' + encodeURIComponent(t.id) : enter;
		els.scan.textContent = t.started ? 'Scan for your match' : 'Scan to enter';
		// Under the code, what scanning does (UV, 2 Dec): before play, the
		// short link too, for a phone that cannot scan.
		// The address in cream, as it is what a person would type.
		if (t.started) els.link.textContent = 'Opens your match, or the draw';
		else els.link.replaceChildren('Enter from your phone · ', node('span', 'fw-url', enter.replace(/^https?:\/\//, '')));

		// The right: the entrants until play starts, then the bracket.
		// A knockout's draft draw (UV, 29 Nov) shows beside the entrants
		// without its players' names (the frame hides them while it is a
		// draft), so the room sees its shape grow as players confirm; once a
		// match is started, the bracket alone with its names. A table format's
		// draft would only list the entrants again, so it keeps the list.
		const showDraw = t.has_draw && t.started;
		const preview = t.has_draw && !t.started && KNOCKOUT.has(t.format);
		const framedNow = showDraw || preview;
		els.main.classList.toggle('has-draw', showDraw);
		els.main.classList.toggle('is-preview', preview);
		els.entrants.hidden = showDraw;
		els.bracket.hidden = !framedNow;
		if (framedNow && !framed) {
			framed = true;
			els.bracket.src = '/tournaments/bracket/?t=' + encodeURIComponent(t.id) + '&tv=1';
		}
		if (!framedNow && framed) { framed = false; els.bracket.removeAttribute('src'); }
		if (!showDraw) drawEntrants(t);
		// The side's size sets the list's room, so the list is fitted after it.
		if (showDraw) fitSide(); else fitAll();
		return drawQr(link);
	}

	// ─── The clock (UV, 28 Nov) ───
	// Bottom right: once round between one read and the next, started again
	// each time the next read is set; still (empty) when no read is coming.
	const clock = el('fw-clock');
	clock.style.setProperty('--fw-every', EVERY / 1000 + 's');
	clock.title = 'Updates every ' + EVERY / 1000 + ' seconds';
	function tick(on) {
		clock.classList.remove('is-running');
		if (!on) return;
		void clock.getBoundingClientRect();   // a fresh start for the animation
		clock.classList.add('is-running');
	}

	// ─── Reading ───
	let venues = null;    // where it is played: read once
	let timer = 0;
	let failing = false;
	let reading = false;  // one read at a time, so two triggers never start two loops

	async function read() {
		if (reading) return;
		reading = true;
		clearTimeout(timer);
		try {
			if (!venues) {
				const places = await supabaseClient.rpc('tdc_tournament_venue_list', { p_tournament_id: tournamentId });
				if (places.error) throw places.error;
				venues = places.data || [];   // each { id, name, picture_path }
			}
			const { data, error } = await supabaseClient.rpc('tdc_tournament_follow', { p_tournament_id: tournamentId });
			if (error) throw error;
			if (!data) {
				TDC.error(AREA, 'no tournament with that id. Check the link.', { tournamentId }, els.status);
				reading = false;
				tick(false);
				return;   // nothing to follow: no more reads
			}
			await draw(data, venues);
			// Back after a failure: the error goes (the wake lock's warning stays said in the console).
			if (failing) { failing = false; TDC.status(els.status, ''); }
		} catch (err) {
			failing = true;
			TDC.showSupabaseError(AREA, err, els.status);
		}
		reading = false;
		const again = document.visibilityState === 'visible';
		if (again) timer = setTimeout(read, EVERY);
		tick(again);
	}

	// Shown again, or back online: read now and take the wake lock again.
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'visible') { clearTimeout(timer); tick(false); return; }
		keepAwake();
		read();
	});
	window.addEventListener('online', read);

	// ─── Start ───
	TDCLoader.hold((async () => {
		if (!tournamentId) {
			TDC.error(AREA, 'no tournament in the address. Open this page from the tournament\'s Manage menu.', null, els.status);
			return;
		}
		const session = await TDC.requireSession(AREA);
		if (!session) return;
		keepAwake();
		await read();
	})(), 'the tournament');
})();

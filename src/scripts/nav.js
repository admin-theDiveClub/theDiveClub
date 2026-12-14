// Shared nav behavior: hamburger menu + login-aware profile menu.
// Every button on the bar is a ring icon (ring-status.js), drawn here.
// Needs: supabaseClient.js, tdc.js, ring-status.js (loaded by layout.html),
// prefs.js (in the head).

(function () {
	const AREA = 'Nav';

	const menuToggle      = document.getElementById('nav-menu-toggle');
	const menu            = document.getElementById('nav-menu');
	const profileBtn      = document.getElementById('nav-profile');
	const account         = document.getElementById('nav-account');
	const profileIcon     = document.getElementById('nav-profile-icon');
	const profileAvatar   = document.getElementById('nav-avatar');
	const profileInitials = document.getElementById('nav-initials');

	if (!menuToggle || !menu || !profileBtn || !account || !profileIcon || !profileAvatar || !profileInitials) {
		TDC.error(AREA, 'nav is missing expected elements.');
		return;
	}

	// The profile menu's banner and toggles. Not in the required list: if
	// they are missing, the rest of the nav must still work.
	const accountPic     = document.getElementById('nav-account-pic');
	const accountDisplay = document.getElementById('nav-account-display');
	const accountFull    = document.getElementById('nav-account-full');
	const accountPlayer  = document.getElementById('nav-account-player');
	const accountOpen    = document.getElementById('nav-account-open');
	const prefTheme      = document.getElementById('nav-pref-theme');
	const prefMotion     = document.getElementById('nav-pref-motion');

	// Notifications. Deliberately not in the required list above: if this part
	// of the nav is missing, the rest of it must still work. Everything below
	// checks before using them.
	const notifyWrap  = document.getElementById('nav-notify-wrap');
	const notifyBtn   = document.getElementById('nav-notify');
	const notifyPip   = document.getElementById('nav-notify-pip');
	const menuPip     = document.getElementById('nav-menu-pip');
	const notifyTray  = document.getElementById('nav-notify-tray');
	const notifyList  = document.getElementById('nav-notify-list');
	const notifyEmpty = document.getElementById('nav-notify-empty');
	const notifyClearAll = document.getElementById('nav-notify-clear-all');

	let loggedIn = false;

	// ─── The icon (UV, 3 Nov) ─────────────────────────────────────────
	// The logo is the dive's drawing (scripts/dive.js, cloned from the
	// layout's #tdc-dive-art), which at rest is the logo exactly; the two
	// <img> stay in the HTML and are hidden once it is in. It no longer dives
	// while something waits with reduced motion (UV, 9 Dec: the diver is the
	// page's loading screen only); the thing tapped breathes (dots.js).
	(() => {
		const logo = document.querySelector('.nav-logo');
		const art = document.getElementById('tdc-dive-art');
		if (!logo) return;
		if (!art || typeof TDCDive === 'undefined') {
			console.error(`[${AREA}] the dive (dive.js, #tdc-dive-art) is not on this page, so the nav's icon cannot dive.`);
			return;
		}
		const svg = art.content.querySelector('svg.dive').cloneNode(true);
		svg.classList.add('nav-dive');
		logo.append(svg);
		const dive = TDCDive.attach(svg, { frame: 'logo' });
		if (!dive) { svg.remove(); return; }
		for (const img of logo.querySelectorAll('img')) img.hidden = true;
	})();

	// ─── Ring icons (UV, 24 Oct) ──────────────────────────────────────
	// Every button on the bar is a ring icon (ring-status.js, UV's design):
	// each shown already drawn (UV, 16 Nov: nothing draws in for a page load),
	// and the menu turns into a cross
	// and back, with no dots: nothing is waited for. No icon draws itself in
	// (UV, 9 Dec: they simply appear). A press that waits on
	// something (the list reading, sign-in, a reload) gets the site's dots
	// (scripts/dots.js) in its ring until it is done. The bell and reload (rows in the menu since
	// 29 Oct) are made when they are first shown, since nothing measures a
	// hidden icon reliably.
	const rings = {};

	function makeRing(name, faceId, icons, labels) {
		const face = document.getElementById(faceId);
		if (!face || rings[name]) return rings[name] || null;
		if (typeof TDCRing === 'undefined') {
			TDC.error(AREA, 'ring-status.js is not loaded, so the nav has no icons.');
			return null;
		}
		face.innerHTML = TDCRing.svg();
		try {
			const ring = new TDCRing.RingStatus(face, {
				icons,
				labels: Object.assign({ empty: ' ', loading: 'Working' }, labels),
				initial: icons[0]   // shown at once: a page load draws nothing in (UV, 16 Nov)
			});
			rings[name] = ring;
			return ring;
		} catch (err) {
			TDC.error(AREA, 'the ' + name + ' icon could not be drawn.', err);
			return null;
		}
	}

	// The icon shown (it simply appears: UV, 9 Dec).
	function drawTo(ring, icon) {
		if (ring) ring.drawTo(icon);
	}

	// The dots serve the button for as long as `until` takes.
	function serveUntil(button, ring, until, opts) {
		if (!ring) return;
		if (typeof TDCDots === 'undefined') {
			TDC.error(AREA, 'dots.js is not loaded, so the nav cannot show that it is working.');
			return;
		}
		if (button.dataset.dots === 'busy') return;
		ring.say('loading');
		TDCDots.serve(button, Promise.resolve(until).finally(() => ring.say(ring.state)), opts);
	}

	// Leaving the page (sign-in, a reload): the dots stay until it has gone
	// (UV, 26 Oct), as long as a page might take to arrive (LEAVE_MS) before
	// it counts as hung. Back on it from the browser's history (the page
	// kept whole), the call is over and the dots go.
	const LEAVE_MS = 60000;
	const pageGoes = () => new Promise((done) => {
		window.addEventListener('pageshow', (e) => { if (e.persisted) done(); });
	});

	makeRing('menu', 'nav-menu-ring', ['menu', 'cross'], { menu: 'Menu', cross: 'Close the menu' });
	makeRing('user', 'nav-profile-icon', ['user'], { user: 'Account' });

	// How to score (UV, 2 Dec): shown by match.js on the match page only. Its
	// icon is made the first time the menu opens with it showing, since
	// nothing measures a hidden icon reliably.
	const howtoBtn = document.getElementById('nav-howto');

	// --- Hamburger menu open/close ---
	// The three lines become a cross while it is open. Shut, it folds the
	// notifications away, so the menu always opens on its rows.
	function setMenu(open) {
		menu.classList.toggle('open', open);
		menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
		drawTo(rings.menu, open ? 'cross' : 'menu');
		if (open) {
			setAccount(false);
			if (howtoBtn && !howtoBtn.hidden) makeRing('howto', 'nav-howto-ring', ['help'], { help: 'How to score' });
		} else {
			closeNotifications();
		}
	}
	menuToggle.addEventListener('click', () => setMenu(!menu.classList.contains('open')));

	// --- Scan a code (28 Nov, UV) ---
	// Everyone. The menu shuts and the QR scanner (scripts/qr-scan.js) opens over
	// the page; a Dive Club link it reads opens in the app.
	const scanBtn = document.getElementById('nav-scan');
	if (scanBtn) {
		makeRing('scan', 'nav-scan-ring', ['scan'], { scan: 'Scan a code' });
		scanBtn.addEventListener('click', () => {
			setMenu(false);
			if (typeof TDCScan === 'undefined') {
				TDC.error(AREA, 'qr-scan.js is not loaded, so the scanner cannot open.');
				return;
			}
			TDCScan.open();
		});
	}

	// The menu shuts and the match page (match.js) shows its walk-through.
	if (howtoBtn) {
		howtoBtn.addEventListener('click', () => {
			setMenu(false);
			document.dispatchEvent(new CustomEvent('tdc-howto'));
		});
	}

	// --- The profile menu (UV, 31 Oct) ---
	// Slides in from the right, as the menu does from the left; one of the
	// two at a time.
	function setAccount(open) {
		account.classList.toggle('open', open);
		profileBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
		if (open && menu.classList.contains('open')) setMenu(false);
		if (open) { loadActive(); loadCredits(); }
	}

	// The banner's picture and names open the Account card over the page (8 Dec,
	// new-ui.md §6; scripts/account-card.js), the dots on the banner while its
	// parts arrive; the menu closes behind it.
	if (accountOpen) accountOpen.addEventListener('click', () => {
		if (typeof TDCAccount === 'undefined') {
			TDC.error(AREA, 'account-card.js is not loaded, so your account cannot open.');
			return;
		}
		TDC.busy(accountOpen, TDCAccount.open().then(() => setAccount(false)));
	});

	// --- Your credits, under the banner (UV, 24 Nov) ---
	// Shown here and on the profile page only, never on a page a player shows
	// others. Read each time the menu opens, as the middle is; a tap closes the
	// menu and opens the Add credits card (scripts/credits-card.js). What is on
	// screen stays until the new read arrives.
	const accountCredits = document.getElementById('nav-account-credits');
	let creditsRead = 0;

	async function loadCredits() {
		if (!accountCredits) return;
		if (typeof TDCCredits === 'undefined') {
			TDC.error(AREA, 'credits-card.js is not loaded, so the credits row cannot open.');
			return;
		}
		const read = ++creditsRead;
		const { data: venues, error } = await TDC.busy(accountDots, supabaseClient
			.from('tbl_venues').select('id, name, picture_path').eq('active', true).eq('sells_credits', true).order('name'));
		if (read !== creditsRead) return;
		if (error) {
			TDC.error(AREA, 'could not load the venues that sell credits.', error);
			return;
		}
		if (!venues || !venues.length) { accountCredits.hidden = true; return; }
		// The balances too, on the same spot, until they are in (UV, 9 Dec)
		const balances = await TDC.busy(accountDots, Promise.all(venues.map((v) => supabaseClient.rpc('tdc_my_credit_balance', { p_venue_id: v.id }))));
		if (read !== creditsRead) return;
		const rows = venues.map((v, i) => {
			const btn = menuEl('button', 'nav-account-credit');
			btn.type = 'button';
			const { data: n, error: balErr } = balances[i];
			if (venues.length > 1) {
				// The venue's picture before its name (UV, 24 Nov; TDC.venueMark)
				const named = menuEl('span', 'nav-account-credit-venue');
				named.append(TDC.venueMark(v), document.createTextNode(v.name));
				btn.append(named);
			}
			const value = menuEl('span', 'nav-account-credit-value');
			if (balErr) {
				TDC.error(AREA, `could not load your balance at ${v.name}.`, balErr);
				value.textContent = 'TDC (Error)';
			} else {
				value.append(String(n), menuEl('span', null, n === 1 ? ' credit' : ' credits'));
			}
			const add = menuEl('span', 'nav-account-credit-add', 'Add');
			add.prepend(plusIcon());
			btn.append(value, add);
			btn.setAttribute('aria-label', `${balErr ? 'Your' : n} credits${venues.length > 1 ? ' at ' + v.name : ''}: add credits`);
			btn.dataset.venue = v.id;   // so redraw() sees a different venue as a change, and never keeps a stale tap
			btn.addEventListener('click', () => {
				setAccount(false);
				TDCCredits.open({ venueId: v.id });
			});
			return btn;
		});
		redraw(accountCredits, rows);
		accountCredits.hidden = false;
	}
	function plusIcon() {
		const ns = 'http://www.w3.org/2000/svg';
		const s = document.createElementNS(ns, 'svg');
		s.setAttribute('viewBox', '0 0 24 24');
		s.setAttribute('fill', 'none');
		s.setAttribute('stroke', 'currentColor');
		s.setAttribute('stroke-width', '2');
		s.setAttribute('stroke-linecap', 'round');
		s.setAttribute('aria-hidden', 'true');
		const c = document.createElementNS(ns, 'circle');
		c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '9');
		const p = document.createElementNS(ns, 'path');
		p.setAttribute('d', 'M12 8v8M8 12h8');
		s.append(c, p);
		return s;
	}

	// --- The profile menu's middle: what you're in (UV, 5 Nov) ---
	// Matches, leagues and tournaments that are still going, each row one tap
	// from opening it, to the same place its full list goes. Read every time
	// the menu opens, and only then: most pages never need it. What is on
	// screen stays until the new read arrives, so reopening never flickers.
	const accountList = document.getElementById('nav-account-list');
	const accountDots = document.getElementById('nav-account-dots');
	const ACTIVE_ROWS = 5;   // Each section's most; All › has the rest.
	let activeRead = 0;      // Only the latest read draws.

	// The words only, for a nav that does not load match-settings.js.
	const WIN_SAID = { race_to: 'Race to', best_of: 'Best of', fixed_frames: 'Fixed frames', timed: 'Timed' };
	const LEAGUE_SAID = { taking_entries: 'Taking entries', running: 'Running', on_break: 'On break' };
	const LEAGUE_STRIP = { taking_entries: 'is-go', running: 'is-on', on_break: 'is-rest' };
	const TOURNAMENT_SAID = { draft: 'Draft', open: 'Open for entries', ready: 'Ready to start', in_progress: 'Running' };
	const TOURNAMENT_STRIP = { draft: '', open: 'is-go', ready: 'is-go', in_progress: 'is-live' };

	function menuEl(tag, cls, text) {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text != null) e.textContent = text;
		return e;
	}

	function menuWhen(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
		const days = Math.round((midnight(d) - midnight(new Date())) / 86400000);
		const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
		if (days === 0) return 'Today ' + time;
		if (days === 1) return 'Tomorrow ' + time;
		if (days === -1) return 'Yesterday ' + time;
		if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'short' }) + ' ' + time;
		return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
	}

	// mark: a sanctioned event's trophy after the name (parts/sanctioned.js), the row's
	// link then laid over it, under the mark, as a link holds no button
	function menuRow(href, strip, name, line, right, mark) {
		const a = menuEl(mark ? 'div' : 'a', 'nav-account-row' + (strip ? ' ' + strip : ''));
		const named = menuEl('span', 'nav-account-row-name', name);
		if (mark) {
			const go = menuEl('a', 'nav-account-row-go');
			go.href = href;
			go.setAttribute('aria-label', name);
			a.append(go);
			named.append(mark);
		} else a.href = href;
		a.append(named);
		if (right) a.append(right);
		const said = menuEl('span', 'nav-account-row-line');
		line.filter(Boolean).forEach((bit, i) => {
			if (i) said.append(' · ');
			said.append(bit.team ? menuEl('span', 'team-name', bit.team) : bit);
		});
		a.append(said);
		return a;
	}

	function menuBadge(text) {
		return menuEl('span', 'nav-account-row-right badge needs-you', text);
	}

	function activeMatch(m) {
		// As /matches/: a team night is the match page too (/match/?m=, 7 Dec).
		const href = (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.id);
		const playing = m.status === 'in_progress';
		const line = [];
		if (m.refereeing) line.push('Referee');
		if (m.set_lineup) line.push('Set your lineup');
		else if (m.team_match) line.push('League night');
		else if (m.card_state === 'awaiting' && !m.needs_me) line.push('Waiting on them');
		else if (m.card_state === 'disputed') line.push('Disputed');
		else line.push(playing ? 'Playing' : 'Not started');
		if (playing && !m.team_match && WIN_SAID[m.win_condition] && m.target) {
			line.push(WIN_SAID[m.win_condition] + ' ' + m.target);
		} else if (m.win_condition === 'free_play' && playing) {
			line.push('Free play');
		} else {
			line.push(menuWhen(m.played_at));
		}
		const scored = m.my_frames + m.their_frames > 0;
		const right = m.needs_me ? menuBadge('Needs you')
			: scored ? menuEl('span', 'nav-account-row-right', m.my_frames + '–' + m.their_frames)
			: null;
		return menuRow(href, playing ? 'is-live' : 'is-go', m.refereeing ? m.opponent : 'vs ' + m.opponent, line, right);
	}

	function activeLeague(l) {
		// The league's page (/competition/?c=<season id>, 7 Dec)
		const href = '/competition/?c=' + encodeURIComponent(l.league_season_id);
		const inIt = l.my_status === 'active';
		return menuRow(href, LEAGUE_STRIP[l.status], l.league_name, [
			LEAGUE_SAID[l.status] || l.status,
			l.my_team_name && { team: l.my_team_name },
			// A singles league's players are each captain of a team of one: redundant (UV, 20 Nov).
			l.i_captain && inIt && l.team_size !== 1 ? 'Captain' : '',
			l.my_status === 'inactive' ? 'Inactive' : '',
			l.i_run_it ? 'You run this' : ''
		], inIt && !l.confirmed_at ? menuBadge('Confirm your place') : null, l.sanctioned && TDCSanctioned.mark('league'));
	}

	function activeTournament(t) {
		// As /tournaments/: the tournament page (UV, 5 Dec).
		const href = '/competition/?c=' + encodeURIComponent(t.id);
		return menuRow(href, TOURNAMENT_STRIP[t.status], t.name, [
			TOURNAMENT_SAID[t.status] || t.status,
			menuWhen(t.starts_at),
			t.i_run_it ? 'You run this' : ''
		], null, t.sanctioned && TDCSanctioned.mark('tournament'));
	}

	// A section with nothing in it is not shown.
	function activeSection(title, allHref, rows, draw) {
		if (!rows.length) return null;
		const box = menuEl('section', 'nav-account-section');
		const head = menuEl('a', 'nav-account-head', title);
		head.href = allHref;
		head.append(menuEl('span', '', 'All ›'));
		box.append(head, ...rows.slice(0, ACTIVE_ROWS).map(draw));
		return box;
	}

	// The people lists (UV, 5 Nov): opponents, worked out from the frames by
	// tdc_my_people. Each row opens their profile; a green tick says you follow
	// them, which only you can see.
	function menuDay(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
		const days = Math.round((midnight(new Date()) - midnight(d)) / 86400000);
		if (days === 0) return 'Today';
		if (days === 1) return 'Yesterday';
		if (days > 1 && days < 7) return d.toLocaleDateString([], { weekday: 'short' });
		return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
	}

	function personPic(p) {
		const box = menuEl('span', 'nav-account-person-pic');
		const url = avatarUrlFor(p.avatar_path);
		if (url) {
			const img = menuEl('img');
			img.alt = '';
			img.loading = 'lazy';
			img.onerror = () => {
				console.error('[' + AREA + '] a picture in the profile menu could not be loaded, using the initials.', url);
				img.remove();
				box.textContent = menuInitials(p.display_name);
			};
			img.src = url;
			box.append(img);
		} else {
			box.textContent = menuInitials(p.display_name);
		}
		return box;
	}

	const menuInitials = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

	function personRow(p, right) {
		const a = menuEl('a', 'nav-account-person');
		a.href = '/players/?p=' + encodeURIComponent(p.player_id);
		const name = menuEl('span', 'nav-account-person-name', p.display_name);
		a.append(personPic(p), name);
		if (p.i_follow) {
			const tick = menuEl('span', 'nav-account-person-follow');
			tick.title = 'You follow them';
			tick.innerHTML = '<svg viewBox="0 0 24 24" role="img" aria-label="You follow them"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
			name.append(tick);
		}
		a.append(menuEl('span', 'nav-account-person-right', right));
		return a;
	}

	// Headed by words alone: there is no full list of them to go to.
	function peopleSection(title, rows, draw) {
		if (!rows.length) return null;
		const box = menuEl('section', 'nav-account-section');
		box.append(menuEl('div', 'nav-account-head', title), ...rows.map(draw));
		return box;
	}

	function drawActive(data, people) {
		const peopleSections = [
			peopleSection('Played recently', people.recent || [], (p) => personRow(p, menuDay(p.last_at))),
			peopleSection('Play most often', people.often || [], (p) => personRow(p, p.frames === 1 ? '1 frame' : p.frames + ' frames'))
		].filter(Boolean);
		const sections = [
			activeSection('Matches', '/matches/', data.matches || [], activeMatch),
			activeSection('Leagues', '/competitions/', data.leagues || [], activeLeague),
			activeSection('Tournaments', '/competitions/', data.tournaments || [], activeTournament)
		].filter(Boolean);
		// What you're in comes first, the people after it (UV, 16 Nov).
		if (sections.length) {
			redraw(accountList, [...sections, ...peopleSections]);
			return;
		}
		const box = menuEl('section', 'nav-account-section');
		box.append(
			menuRow('/match/?new=1', '', 'Start a match', []),
			menuRow('/competitions/', '', 'Find a league or tournament', []));
		redraw(accountList, [menuEl('p', 'nav-account-empty', 'You are not in anything right now.'), box, ...peopleSections]);
	}

	// The menu's rows are drawn again only when something in them changed (UV, 11 Dec:
	// "some links/buttons in the user profile menu don't respond"). Every opening reads
	// them afresh and it shows last time's rows meanwhile, so a finger already on a row
	// when the read came back had that row replaced by its copy under it, and a phone
	// drops a tap whose element went between finger down and up.
	function redraw(el, nodes) {
		const next = document.createElement('div');
		next.append(...nodes);
		if (next.innerHTML === el.innerHTML) return;
		el.replaceChildren(...next.childNodes);
	}

	async function loadActive() {
		if (!accountList) return;
		const read = ++activeRead;
		const work = Promise.all([supabaseClient.rpc('tdc_my_active'), supabaseClient.rpc('tdc_my_people')]);
		const [active, people] = await TDC.busy(accountDots, work);
		if (read !== activeRead) return;
		const error = active.error || people.error;
		if (error) {
			const note = menuEl('div', 'nav-account-note');
			const said = menuEl('p');
			note.append(said);
			accountList.replaceChildren(note);
			TDC.showSupabaseError(AREA, error, said);
			return;
		}
		drawActive(active.data || {}, people.data || {});
	}

	// --- Profile icon: the profile menu when logged in, the sign-in card when not (28 Nov) ---
	profileBtn.addEventListener('click', () => {
		if (loggedIn) {
			setAccount(!account.classList.contains('open'));
		} else {
			TDCSignIn.open();
		}
	});

	// --- Close the menus when clicking outside ---
	document.addEventListener('click', (e) => {
		if (!menu.contains(e.target) && !menuToggle.contains(e.target) && menu.classList.contains('open')) {
			setMenu(false);
		}
		if (!account.contains(e.target) && !profileBtn.contains(e.target) && account.classList.contains('open')) {
			setAccount(false);
		}
		if (notifyBtn && !notifyBtn.contains(e.target) && !notifyTray.contains(e.target)) {
			closeNotifications();
		}
	});

	// Escape closes it, as it should any layer over the page.
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape') setAccount(false);
	});

	// --- The toggles: the theme and less motion (prefs.js keeps them) ---
	// Each is a switch with its own icon on each side (tdc-controls.js). A
	// change saves nothing to the network, so the dots serve it briefly.
	if (typeof TDCPrefs === 'undefined') {
		TDC.error(AREA, 'prefs.js is not loaded, so the theme and motion toggles cannot work.');
	} else {
		if (prefTheme) {
			prefTheme.checked = TDCPrefs.light;
			prefTheme.addEventListener('change', () => TDCPrefs.setLight(prefTheme.checked));
		}
		if (prefMotion) {
			prefMotion.checked = TDCPrefs.lessMotion;
			prefMotion.addEventListener('change', () => TDCPrefs.setLessMotion(prefMotion.checked));
		}
	}

	// --- Profile picture in place of the generic icon ---
	// Only ever shown for a signed-in player who has one. If the file has gone
	// (an old path, or deleted on another device) the image fails to load and
	// the generic icon comes back, rather than leaving a broken picture there.
	const AVATAR_BUCKET = 'player-avatars';

	function avatarUrlFor(path) {
		if (!path) return null;
		const { data } = supabaseClient.storage.from(AVATAR_BUCKET).getPublicUrl(path);
		return data && data.publicUrl ? data.publicUrl : null;
	}

	// toggleAttribute, not .hidden: `hidden` is an HTMLElement property and an
	// <svg> does not reflect it, so `svg.hidden = true` sets a plain JavaScript
	// property that reads back true while leaving the icon on screen. Setting
	// the attribute is what the `[hidden]` rule in global.css acts on.
	function setShown(node, shown) {
		node.toggleAttribute('hidden', !shown);
	}

	// Signed in with no picture (or one that fails), the display name's
	// initials, as on the profile menu's banner and the Season tab (UV, 16 Nov);
	// signed out, or with no name to go on, the ring.
	let navName = '';

	function showNavAvatar(url) {
		if (!url) {
			setShown(profileAvatar, false);
			profileAvatar.removeAttribute('src');
			const letters = navName ? menuInitials(navName) : '';
			profileInitials.textContent = letters;
			setShown(profileInitials, !!letters);
			setShown(profileIcon, !letters);
			return;
		}
		profileAvatar.onerror = () => {
			console.error('[' + AREA + '] profile picture could not be loaded, using the initials.', url);
			showNavAvatar(null);
		};
		// Swapped only once the picture has actually loaded, so the nav never
		// shows an empty box.
		profileAvatar.onload = () => {
			setShown(profileIcon, false);
			setShown(profileInitials, false);
			setShown(profileAvatar, true);
		};
		profileAvatar.src = url;
	}

	// The profile menu's banner: the picture, or the initials in a circle when
	// there is none (as on the Season tab), and the names.
	let bannerName = '';

	function showBannerPic(url) {
		if (!accountPic) return;
		accountPic.replaceChildren();
		if (!url) {
			accountPic.textContent = (bannerName || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
			return;
		}
		const img = document.createElement('img');
		img.alt = '';
		img.onerror = () => {
			console.error('[' + AREA + '] the profile menu\'s picture could not be loaded, using the initials.', url);
			showBannerPic(null);
		};
		img.src = url;
		accountPic.append(img);
	}

	function showBanner(me) {
		bannerName = (me && me.display_name) || '';
		if (accountDisplay) accountDisplay.textContent = bannerName;
		if (accountFull) {
			const full = me ? [me.first_name, me.last_name].filter(Boolean).join(' ') : '';
			accountFull.replaceChildren(TDC.fullNameOf(me && me.first_name, me && me.last_name));
			accountFull.hidden = !full;
		}
		showBannerPic(me ? avatarUrlFor(me.avatar_path) : null);
		// The player icon opens your player profile (UV, 17 Nov); with no
		// player row there is none to open, so it is not shown.
		if (accountPlayer) {
			if (me && me.id) accountPlayer.href = '/players/?p=' + encodeURIComponent(me.id);
			else accountPlayer.removeAttribute('href');
			accountPlayer.hidden = !(me && me.id);
		}
	}

	// The profile page fires this after a picture is changed or removed, so the
	// nav follows without a reload.
	window.addEventListener('tdc:avatar-changed', (e) => {
		const url = avatarUrlFor(e.detail && e.detail.path);
		showNavAvatar(url);
		showBannerPic(url);
	});
	// The same for the names (the Account card's Personal details), the player as now kept
	window.addEventListener('tdc:details-changed', (e) => {
		navName = e.detail.display_name;
		showBanner(e.detail);
		showNavAvatar(avatarUrlFor(e.detail.avatar_path));
	});



	// ─── Notifications ────────────────────────────────────────────────
	//
	// The pip asks a counting function on load — one number, no list. The
	// list is read only when the tray is opened, because most page loads
	// never open it.
	//
	// Opening the tray marks everything seen, which is what clears the pip.
	// The rows already drawn keep the state they were drawn with, so somebody
	// can see what arrived while they were away; those grey out on the next
	// open. Marking seen also prunes, which is why there is no cron.

	let notifyBusy = false;

	async function refreshPip() {
		if (!notifyPip || !loggedIn) return;

		const { data, error } = await supabaseClient.rpc('tdc_unseen_notification_count');
		if (error) {
			// Not worth shouting about in the nav of every page: the bell just
			// stays quiet. The console still carries it.
			console.error('[' + AREA + '] could not count notifications.', error);
			return;
		}
		setPip(data > 0);
	}

	// The pip is on the bell in the menu and on the menu button on the bar.
	function setPip(on) {
		if (notifyPip) notifyPip.hidden = !on;
		if (menuPip) menuPip.hidden = !on;
	}

	function notifyWhen(iso) {
		const d = new Date(iso);
		if (isNaN(d)) return '';
		const mins = Math.round((Date.now() - d.getTime()) / 60000);
		if (mins < 1) return 'Just now';
		if (mins < 60) return mins + ' min ago';
		const hrs = Math.round(mins / 60);
		if (hrs < 24) return hrs === 1 ? 'An hour ago' : hrs + ' hours ago';
		const days = Math.round(hrs / 24);
		if (days === 1) return 'Yesterday';
		if (days < 7) return days + ' days ago';
		return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
	}

	function notifyRow(n) {
		const row = document.createElement('div');
		row.className = 'nav-notify-item' + (n.seen ? ' seen' : '');

		// A link where there is somewhere to go, a plain div where there is
		// not — never a link to nowhere.
		const main = document.createElement(n.link ? 'a' : 'div');
		main.className = 'nav-notify-main';
		if (n.link) main.href = n.link;

		const title = document.createElement('span');
		title.className = 'nav-notify-title';
		title.textContent = n.title;
		main.append(title);

		if (n.body) {
			const body = document.createElement('span');
			body.className = 'nav-notify-body';
			body.textContent = n.body;
			main.append(body);
		}

		const stamp = document.createElement('span');
		stamp.className = 'nav-notify-when';
		stamp.textContent = notifyWhen(n.created_at);
		main.append(stamp);

		const clear = document.createElement('button');
		clear.type = 'button';
		clear.className = 'nav-notify-clear';
		clear.textContent = '×';
		clear.setAttribute('aria-label', 'Clear: ' + n.title);
		clear.addEventListener('click', (e) => {
			// The row may be inside a link; clearing must not follow it.
			e.preventDefault();
			e.stopPropagation();
			clearOneNotification(n.id, row);
		});

		row.append(main, clear);
		return row;
	}

	async function loadNotifications() {
		if (!notifyList) return;

		const { data, error } = await supabaseClient.rpc('tdc_my_notifications', { p_limit: 50 });
		if (error) {
			TDC.showSupabaseError(AREA, error, notifyEmpty);
			notifyEmpty.hidden = false;
			return;
		}

		const rows = data || [];
		notifyList.replaceChildren(...rows.map(notifyRow));
		notifyEmpty.hidden = rows.length > 0;
		notifyEmpty.textContent = 'Nothing yet.';
		if (notifyClearAll) notifyClearAll.hidden = rows.length === 0;
	}

	async function clearOneNotification(id, row) {
		if (notifyBusy) return;
		notifyBusy = true;

		const { error } = await supabaseClient.rpc('tdc_clear_notification', { p_id: id });
		notifyBusy = false;
		if (error) { TDC.showSupabaseError(AREA, error, notifyEmpty); return; }

		// Taken off the screen rather than the whole list re-read: one row
		// going is not worth a round trip, and the others have not changed.
		row.remove();
		const left = notifyList.childElementCount;
		notifyEmpty.hidden = left > 0;
		if (notifyClearAll) notifyClearAll.hidden = left === 0;
		refreshPip();
	}

	async function openNotifications() {
		notifyTray.classList.add('open');
		notifyBtn.setAttribute('aria-expanded', 'true');

		// No "Reading…": the dots on the bell's row show it (UV, 29 Oct).
		notifyEmpty.hidden = true;
		notifyList.replaceChildren();

		// The list first, so what was unread is still drawn as unread. Marking
		// seen afterwards clears the pip without changing what is on screen:
		// the person gets to see what arrived while they were away, and it
		// greys out next time they look.
		await loadNotifications();

		const { error } = await supabaseClient.rpc('tdc_mark_notifications_seen');
		if (error) {
			console.error('[' + AREA + '] could not mark notifications seen.', error);
			return;
		}
		setPip(false);
	}

	function closeNotifications() {
		if (!notifyTray || !notifyBtn) return;
		notifyTray.classList.remove('open');
		notifyBtn.setAttribute('aria-expanded', 'false');
	}

	if (notifyBtn && notifyTray) {
		notifyBtn.addEventListener('click', () => {
			if (notifyTray.classList.contains('open')) closeNotifications();
			else serveUntil(notifyBtn, rings.bell, openNotifications());   // the dots while the tray reads
		});

		notifyClearAll.addEventListener('click', async () => {
			if (notifyBusy) return;
			if (!confirm('Clear all notifications?')) return;
			notifyBusy = true;

			const { error } = await supabaseClient.rpc('tdc_clear_all_notifications');
			notifyBusy = false;
			if (error) { TDC.showSupabaseError(AREA, error, notifyEmpty); return; }

			notifyList.replaceChildren();
			notifyEmpty.hidden = false;
			notifyEmpty.textContent = 'Nothing yet.';
			notifyClearAll.hidden = true;
			setPip(false);
		});

		// Escape closes it, as it should any layer over the page.
		document.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') closeNotifications();
		});

		// Coming back to a tab left open a while. One count, and only while
		// the tray is shut: re-reading under somebody's finger is worse than
		// being a minute out of date.
		document.addEventListener('visibilitychange', () => {
			if (!document.hidden && !notifyTray.classList.contains('open')) {
				refreshPip();
				TDC.flushPushes();
			}
		});
	}

	// --- Check login state on load ---
	TDCLoader.hold((async () => {
		const session = await TDC.getSession(AREA);
		if (!session) return;

		loggedIn = true;

		// Nothing to show a stranger, so the bell appears only now.
		if (notifyWrap) notifyWrap.hidden = false;
		makeRing('bell', 'nav-notify-ring', ['bell'], { bell: 'Notifications' });
		refreshPip();

		// Push anything waiting. The nav is on every page, so this is the
		// backstop: whatever the acting page did not send goes out the next
		// time anybody loads anything. Not awaited — the nav must not wait
		// on it, and a failure costs the push and nothing else.
		TDC.flushPushes();

		// A league record with this account's email becomes this account's
		// before anything about the player is read, since the merge changes
		// which player row is theirs.
		await linkLeagueRecords(session);

		// The player's picture and names, for the bar and the profile menu's
		// banner. A missing player row is not worth shouting about in the nav;
		// the generic icon simply stays.
		const { data: me, error: playerErr } = await supabaseClient
			.from('tbl_players')
			.select('id, avatar_path, display_name, first_name, last_name')
			.eq('user_id', session.user.id)
			.maybeSingle();

		if (playerErr) {
			console.error('[' + AREA + '] could not load the profile picture and names.', playerErr);
			showBanner(null);
			return;
		}
		showBanner(me);
		navName = (me && me.display_name) || '';
		showNavAvatar(me ? avatarUrlFor(me.avatar_path) : null);
	})(), 'Nav');

	// ─── League records (UV, 16 Nov) ──────────────────────────────────
	// A league's players were brought onto the site before they had accounts
	// (placeholders: docs/systems/leagues.md). Signed in with the email the
	// league has for them, tdc_link_my_league_records makes that record theirs
	// with nothing pressed, on whichever page they open, and returns the
	// league seasons it was in. The yellow strip above Get the app says so,
	// with a button to each, and stays on this device until ✕. A link that
	// fails says so in the same strip, on every page until it is sorted.
	const LINKED = 'tdc.league-linked';   // { user, seasons: [{ id, league, season }] }
	const linkedStrip = document.getElementById('nav-linked');
	// A button on a message pill (the strips are pills since 8 Dec; TDCParts.message)
	function pillButton(label, on, href) {
		const b = document.createElement(href ? 'a' : 'button');
		if (href) b.href = href; else b.type = 'button';
		b.className = 'btn btn-secondary btn-sm';
		b.textContent = label;
		if (on) b.addEventListener('click', on);
		return b;
	}

	function readLinked() {
		try { return JSON.parse(localStorage.getItem(LINKED) || 'null'); } catch (e) { return null; }
	}

	function showLinked(seasons) {
		if (!linkedStrip) return;
		linkedStrip.classList.remove('is-error');
		// Going to the league counts as done, like Done (UV, 16 Nov).
		TDCParts.message(linkedStrip, 'Your account has been linked to your existing league stats.', { buttons: [
			...seasons.map((s) => pillButton(s.league, forgetLinked, '/competition/?c=' + encodeURIComponent(s.id))),
			pillButton('Done', hideLinked)] });
		linkedStrip.hidden = false;
	}
	function showLinkError(message) {
		if (!linkedStrip) return;
		linkedStrip.classList.add('is-error');
		TDCParts.message(linkedStrip, message, { buttons: [pillButton('Hide', hideLinked)] });
		linkedStrip.hidden = false;
	}

	function forgetLinked() {
		try { localStorage.removeItem(LINKED); } catch (e) { /* nothing kept to clear */ }
	}

	function hideLinked() {
		const wasError = linkedStrip.classList.contains('is-error');
		linkedStrip.hidden = true;
		if (!wasError) forgetLinked();
	}

	async function linkLeagueRecords(session) {
		if (!linkedStrip) {
			console.error('[' + AREA + '] the league-linked strip is missing from the nav.');
		}
		const kept = readLinked();
		let seasons = kept && kept.user === session.user.id ? kept.seasons : [];

		let { data, error } = await supabaseClient.rpc('tdc_link_my_league_records');
		// A dropped connection (a phone on a weak signal, 16 Nov) is tried once
		// more after a moment before it is reported; anything else at once.
		if (error && /load failed|failed to fetch|networkerror|network request failed/i.test(error.message || '')) {
			console.warn('[' + AREA + '] linking your league record lost its connection; trying once more.', error);
			await new Promise((r) => setTimeout(r, 3000));
			({ data, error } = await supabaseClient.rpc('tdc_link_my_league_records'));
		}
		if (error) {
			console.error('[' + AREA + '] could not link your league record.', error);
			const msg = error.message || '';
			showLinkError(msg.startsWith('TDC (Error)') ? msg : 'TDC (Error): your league record could not be linked. ' + msg);
			return;
		}
		if (data && data.length) {
			const fresh = data.map((r) => ({ id: r.league_season_id, league: r.league_name, season: r.season_name }));
			seasons = fresh.concat(seasons.filter((s) => !fresh.some((f) => f.id === s.id)));
			try {
				localStorage.setItem(LINKED, JSON.stringify({ user: session.user.id, seasons }));
			} catch (e) { /* not kept: it shows on this page only */ }
		}
		if (seasons.length) showLinked(seasons);
	}

	// ─── Hiding on scroll (UV, 24 Oct) ────────────────────────────────
	// One long scroll down (SCROLL_FOR pixels without turning back up) slides
	// the bar away, closing whatever was open on it; one long scroll up brings
	// it back, as does the top of the page or tabbing into it. A small nudge
	// either way while reading does nothing (UV, 25 Oct: 200 both ways).
	const navBar = document.querySelector('.site-nav');
	const SCROLL_FOR = 200;
	let lastY = Math.max(0, window.scrollY);
	let upBy = 0, downBy = 0;

	function setNavHidden(hide) {
		if (!navBar || navBar.classList.contains('is-hidden') === hide) return;
		navBar.classList.toggle('is-hidden', hide);
		if (hide) {
			if (menu.classList.contains('open')) setMenu(false);
			setAccount(false);
			closeNotifications();
		}
	}

	window.addEventListener('scroll', () => {
		const y = Math.max(0, window.scrollY);   // a phone's bounce past the top reads negative
		const dy = y - lastY;
		lastY = y;
		// The top of the page brings the bar back, except on a page that keeps it
		// out of the way (below): there it goes again, its small tab left to
		// bring it back (UV, 8 Dec: "when I scroll to top of page, the nav bar
		// should hide and show the little arrow to allow user to open again")
		if (y <= 4) { upBy = 0; downBy = 0; if (autoOn) topAuto(); else setNavHidden(false); return; }
		if (dy > 0) {
			upBy = 0;
			downBy += dy;
			if (downBy >= SCROLL_FOR) setNavHidden(true);
		} else if (dy < 0) {
			downBy = 0;
			upBy -= dy;
			if (upBy >= SCROLL_FOR) setNavHidden(false);
		}
	}, { passive: true });

	if (navBar) navBar.addEventListener('focusin', () => setNavHidden(false));

	// ─── Out of the way until asked for (UV, 28 Nov) ──────────────────
	// A page whose screen is all it shows (the match stage, the finished
	// match's table) marks <body data-nav-auto> while that screen is up; this
	// script loads after the page's own, so it watches for the mark rather
	// than being called. While marked, the bar slides away after a moment and
	// comes back when asked for: the mouse at the screen's top edge, a short
	// pull down from the top (shorter than the pull that reloads, which
	// still works: pull-refresh.js), or the small tab left at the top. It goes
	// again PEEK_FOR after the last touch, or AWAY_FOR after the mouse leaves
	// it, never while one of its menus is open or it holds the focus. The
	// long-scroll rule above still applies too. Unmarked, the bar shows.
	const PEEK_FOR = 3000, AWAY_FOR = 1000, FIRST_FOR = 1500, EDGE = 12, PULL_FOR = 24;
	let autoOn = false, autoTimer = null, autoWaiting = false, pullFrom = null;
	const peekTab = document.createElement('button');
	peekTab.type = 'button';
	peekTab.className = 'nav-peek';
	peekTab.setAttribute('aria-label', 'Show the menu bar');
	peekTab.hidden = true;
	peekTab.innerHTML = '<svg viewBox="0 0 24 12" aria-hidden="true"><path d="M5 3l7 6 7-6"/></svg>';
	document.body.appendChild(peekTab);

	const navBusy = () => !!navBar && (menu.classList.contains('open') || account.classList.contains('open')
		|| (notifyTray && notifyTray.classList.contains('open')) || navBar.matches(':hover') || navBar.contains(document.activeElement));
	// The tab only at the top of the page (the stage, the finished match, which
	// does not scroll): further down it would sit over the content, and a long
	// scroll up brings the bar back there (above)
	function paintPeekTab() { peekTab.hidden = !autoOn || !navBar || !navBar.classList.contains('is-hidden') || window.scrollY > 40; }
	window.addEventListener('scroll', () => { if (autoOn) paintPeekTab(); }, { passive: true });
	function hideLater(ms) {
		clearTimeout(autoTimer);
		autoWaiting = false;
		if (!autoOn) return;
		autoWaiting = true;
		autoTimer = setTimeout(function again() {
			autoWaiting = false;
			if (!autoOn) return;
			if (navBusy()) { autoWaiting = true; autoTimer = setTimeout(again, AWAY_FOR); return; }
			setNavHidden(true);
			paintPeekTab();
		}, ms);
	}
	// At the top of a page that keeps the bar out of the way: a bar brought
	// back by a long scroll up goes again a moment later, unless it is already
	// on its way out (a peek keeps its own, longer, time)
	function topAuto() {
		if (!navBar) return;
		if (navBar.classList.contains('is-hidden')) paintPeekTab();
		else if (!autoWaiting) hideLater(AWAY_FOR);
	}
	function peekNav(ms) {
		if (!autoOn) return;
		setNavHidden(false);
		paintPeekTab();
		hideLater(ms || PEEK_FOR);
	}
	function setAuto(on) {
		if (on === autoOn || !navBar) return;
		autoOn = on;
		clearTimeout(autoTimer);
		autoWaiting = false;
		if (on) hideLater(FIRST_FOR);
		else setNavHidden(false);
		paintPeekTab();
	}
	peekTab.addEventListener('click', () => peekNav());
	if (navBar) {
		navBar.addEventListener('pointerleave', (e) => { if (autoOn && e.pointerType === 'mouse') hideLater(AWAY_FOR); });
		navBar.addEventListener('pointerdown', () => { if (autoOn) hideLater(PEEK_FOR); });
		// The long-scroll rule (above) shows and hides the bar itself; keep the tab in step
		new MutationObserver(paintPeekTab).observe(navBar, { attributes: true, attributeFilter: ['class'] });
	}
	window.addEventListener('pointermove', (e) => {
		if (autoOn && e.pointerType === 'mouse' && e.clientY <= EDGE) peekNav(PEEK_FOR);
	}, { passive: true });
	window.addEventListener('touchstart', (e) => {
		const t = e.touches[0];
		const top = navBar ? parseFloat(getComputedStyle(navBar).paddingTop) || 0 : 0;   // the notch
		pullFrom = autoOn && e.touches.length === 1 && t.clientY <= top + 40 ? t.clientY : null;
	}, { passive: true });
	window.addEventListener('touchmove', (e) => {
		if (pullFrom === null) return;
		if (e.touches[0].clientY - pullFrom >= PULL_FOR) { pullFrom = null; peekNav(); }
	}, { passive: true });
	window.addEventListener('touchend', () => { pullFrom = null; }, { passive: true });
	new MutationObserver(() => setAuto(document.body.hasAttribute('data-nav-auto')))
		.observe(document.body, { attributes: true, attributeFilter: ['data-nav-auto'] });
	setAuto(document.body.hasAttribute('data-nav-auto'));

	// ─── Offline ──────────────────────────────────────────────────────
	// The indicator is the nav's job on every page. What a page does about
	// being offline is the page's own business: it listens for tdc:offline
	// and tdc:online, or reads TDCNet.online.
	//
	// navigator.onLine only knows whether the device has a network, not
	// whether our server can be reached, so a page that cares about the
	// difference should treat a failed write as the real answer.
	const offlineTag = document.getElementById('nav-offline');

	function setOffline(off) {
		if (offlineTag) offlineTag.toggleAttribute('hidden', !off);
		document.body.classList.toggle('is-offline', off);
		window.dispatchEvent(new CustomEvent(off ? 'tdc:offline' : 'tdc:online'));
	}

	window.addEventListener('offline', () => setOffline(true));
	window.addEventListener('online', () => setOffline(false));

	// Set the starting state without announcing a change nobody asked about.
	if (offlineTag) offlineTag.toggleAttribute('hidden', navigator.onLine);
	document.body.classList.toggle('is-offline', !navigator.onLine);

	window.TDCNet = { get online() { return navigator.onLine; } };

	// ─── Getting the app (13 Nov) ─────────────────────────────────────
	// docs/systems/foundations.md, "Getting the app". UV's rules:
	//   - Phones only, never in the installed app.
	//   - The strip shows on the home page only (UV, 18 Nov; it used to follow
	//     the person to every page until ✕). ✕ hides it for that visit.
	//   - "Get the app" in the menu is always there on a phone in a browser.
	// On Android, where the browser offers a one-tap install (device.js), the
	// strip's button installs directly; everywhere else it opens /install/.
	//
	// In the installed app the strip is a one-off welcome instead: signed out,
	// "sign in once more" (an iPhone's app keeps its own sign-in); signed in,
	// "turn on notifications" until the phone has been asked, its Turn on asking
	// the phone in the tap (UV, 16 Nov; push-core.js) and naming the profile page
	// as where they are changed. ✕ ends it.
	//
	// And signed in, it records once a day which device and browser this is
	// and whether it is the app (tdc_record_device).
	(function () {
		const D = window.TDCDevice;
		if (!D) {
			console.error('[' + AREA + '] device.js is missing, so the install strip is off.');
			return;
		}
		const path = location.pathname;
		const onHome = path === '/' || path === '/index.html';
		// A message pill since 8 Dec, under the bar
		const strip = document.getElementById('nav-get-app');
		const row   = document.getElementById('nav-get-app-row');
		let go = null;   // the pill's button as last drawn (the dots show on it while it works)

		const WELCOMED = 'tdc.app-welcomed';  // the app's welcome is over
		const SEEN = 'tdc.device-seen';       // the last day's record, so it is sent once a day
		const store = {
			get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
			set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* not kept: it shows again */ } },
			del(k) { try { localStorage.removeItem(k); } catch (e) { /* nothing kept to clear */ } }
		};
		// The pill's words, its button (a plain link unless it is given something
		// to do) and Not now
		function fill(words, label, href, action) {
			if (!strip) return;
			go = pillButton(label, action ? (e) => { e.preventDefault(); action(); } : null, href);
			go.classList.replace('btn-secondary', 'btn-primary');
			TDCParts.message(strip, words, { buttons: [go, pillButton('Not now', dismiss)] });
			strip.hidden = false;
		}
		function hide() { if (strip) strip.hidden = true; }
		function dismiss() {
			hide();
			if (D.installed) store.set(WELCOMED, '1');
		}

		TDC.getSession(AREA).then((session) => {
			if (session) record(session);

			if (D.installed) {
				welcome(session);
				return;
			}
			if (!D.mobile) return;

			if (row) {
				row.hidden = false;
				makeRing('install', 'nav-get-app-ring', ['install'], { install: 'Get the app' });
			}
			// The strip on the home page only (UV, 18 Nov): every visit there
			// shows it, ✕ hides it for that visit; no other page offers it.
			if (!onHome) return;

			const offer = () => {
				if (D.canInstall) {
					fill('Get the app: one tap and it\'s on your home screen.', 'Install', '/install/', async () => {
						const outcome = await D.install();
						if (outcome === 'accepted') hide();
						else if (outcome === 'unavailable') location.href = '/install/';
					});
				} else if (D.kind === 'in-app') {
					fill('Open this in your browser to get the app.', 'How', '/install/');
				} else {
					fill('Get the app on your home screen.', 'How', '/install/');
				}
			};
			offer();
			// Android's offer often comes after the page has loaded.
			window.addEventListener('tdc:installable', () => { if (strip && !strip.hidden) offer(); });
		});

		window.addEventListener('tdc:installed', () => {
			hide();
			if (row) row.hidden = true;
		});

		function welcome(session) {
			if (store.get(WELCOMED)) return;
			if (!session) {
				fill(D.os === 'ios'
					? 'You\'re in the app. Sign in once more here: the app keeps its own sign-in.'
					: 'You\'re in the app. Sign in to see your matches.',
				'Sign in', '/accounts/?next=' + encodeURIComponent(path + location.search));
				return;
			}
			// Signed in: notifications, until the phone has asked.
			const canAsk = 'Notification' in window && 'PushManager' in window && Notification.permission === 'default';
			if (!canAsk) {
				store.set(WELCOMED, '1');
				return;
			}
			// Turn on asks the phone there and then (UV, 16 Nov: after signing in, not
			// waiting for the profile page), with the account named as where they are
			// changed later (the Account card's Notifications screen since 8 Dec; the
			// old address forwards to it). The flow is that screen's button's (push-core.js).
			fill('Turn on notifications to hear about your matches. You can change them any time in your account.',
				'Turn on', '/players/?me&account=notifications', () => {
					if (typeof TDCPush === 'undefined') {
						TDC.error(AREA, 'push-core.js is not loaded, so notifications cannot be turned on here.', null, null);
						return;
					}
					TDC.busy(go, TDCPush.subscribe().then((result) => {
						if (result.ok) {
							store.set(WELCOMED, '1');
							fill('Notifications are on. You can change them any time in your account.', 'Account', '/players/?me&account=notifications');
						} else if ('Notification' in window && Notification.permission === 'denied') {
							// The phone said no: only its own settings can undo that
							store.set(WELCOMED, '1');
							fill('Notifications are off on this phone. Turn them on in the phone\'s settings for this app, then in your account.', 'Account', '/players/?me&account=notifications');
						} else {
							console.error('[' + AREA + '] notifications could not be turned on from the welcome strip.', result.message);
							fill(result.message, 'Account', '/players/?me&account=notifications');
						}
					}));
				});
		}

		// Once a day per device, browser and app-or-not, for each person:
		// whether people use the app is something the points will count
		// (docs/systems/points.md), and every day not recorded is lost.
		function record(session) {
			const today = new Date().toISOString().slice(0, 10);
			const key = [session.user.id, D.os, D.browser, D.installed, today].join('|');
			if (store.get(SEEN) === key) return;
			supabaseClient.rpc('tdc_record_device', {
				p_os: D.os, p_browser: D.browser, p_installed: D.installed
			}).then(({ error }) => {
				if (error) {
					console.error('[' + AREA + '] could not record this device.', error);
					return;
				}
				store.set(SEEN, key);
			});
		}
	})();

	// ─── Signed out from another device ───────────────────────────────
	// The device manager (docs/systems/foundations.md) ends a session in the
	// database, but the browser keeps its access token, which works until it
	// runs out (up to an hour). So once per page load, signed in, the session
	// is checked with the server (getUser). One the server no longer has is
	// cleared here by supabase-js, and the page reloads signed out. A failed
	// check (offline, say) only goes to the console: it says nothing about
	// the sign-in.
	TDC.getSession(AREA).then(async (session) => {
		if (!session) return;
		const { error } = await supabaseClient.auth.getUser();
		if (!error) return;
		if (error.name === 'AuthSessionMissingError') {
			console.error('[' + AREA + '] this device was signed out from another device; reloading signed out.');
			location.reload();
			return;
		}
		console.error('[' + AREA + '] could not check this sign-in with the server.', error);
	});

	// ─── Reload ───────────────────────────────────────────────────────
	// An installed app has no address bar and no reload button, so there is
	// no way out of a page that has gone stale — a live page whose socket
	// dropped, or one opened before the last deploy. The pull down at the top
	// (pull-refresh.js, 17 Nov) does the same on every page; this button
	// stays for anyone who does not know the gesture.
	//
	// Only shown when running installed. In a browser the chrome already has
	// one and a second would be clutter.
	const reloadBtn = document.getElementById('nav-reload');

	function runningInstalled() {
		// iOS Safari predates display-mode and reports navigator.standalone.
		return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
			|| window.navigator.standalone === true;
	}

	if (reloadBtn && runningInstalled()) {
		reloadBtn.hidden = false;
		makeRing('reload', 'nav-reload-ring', ['reload'], { reload: 'Reload' });

		reloadBtn.addEventListener('click', () => {
			reloadBtn.disabled = true;
			// The dots stay until the page goes.
			serveUntil(reloadBtn, rings.reload, pageGoes(), { timeout: LEAVE_MS });
			// A new version first, then the reload (TDC.freshReload, shared
			// with the pull down at the top, pull-refresh.js).
			TDC.freshReload();
		});
	}
})();

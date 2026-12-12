// A player's profile (/players/?p=<player id>, UV's combined design, 5 Nov).
//
// The hero (picture left of the centre line, names right; a tap on a photo
// shows it large; Challenge, Follow, Share and More as ring icons), then a
// toggle between three tabs:
//   • Profile: teams, form (the last 10 frames),
//     competitions (league and tournament matches) and recent matches a page
//     at a time, about. (The frame difference per night, on Compare only
//     since 17 Nov, was removed on 20 Nov, UV.)
//   • (Head to head was removed on 20 Nov, UV; tdc_head_to_head is still in
//     the database, unused.)
//   • Compare (the tab that opens first for another player, UV 20 Nov): both profiles side by side, you on the left, each half headed
//     by its player's picture and names, which stay at the top as the page
//     scrolls (UV, 5 Nov); no sunken halves (UV, 17 Nov).
// Your own profile has no toggle and no buttons for others.
//
// Since 8 Dec (docs/design/new-ui.md §6; in-place-editing.md §2): its owner
// changes it in place: a tap on the picture opens the Picture card, on the
// names the Names card (each kept on Save, the page then read again), the
// verified mark and More open the Account card (account-card.js). For anyone,
// the hero's empty space (and for others its names) opens the Details card,
// which About became. Form is a row of squares; the match filters one switch
// of four stops; a match row's name is in its state's colour, no strip; a
// league is a small banner; finding a player and Compare someone else are add
// boxes (Compare's pinned heads are as they were). "Is this you?" and an
// earlier record are asked on the message pill under your own hero. Only the
// drawing changed: what is read and counted is as before.
//
// Each Profile section is drawn by one function for a "view": a player and
// the boxes to draw into (data-part). The Profile tab is one view, the
// player shown; Compare is two, you and them, so both sides are the Profile
// tab's own drawing, laid down the page where Compare asks (vertical).
//
// Every number is counted here from what tdc_player_profile returns (frames
// are the only record): only finished matches and their finished frames. The
// match lists show every match in any state, with its state strip (UV, 5 Nov;
// migration 20261105064410). A team night is the player's match too, won if
// their side won it (UV, 5 Nov). "Lags" is frames broken, as the standings
// count it.
//
// Challenge, Follow and More have nothing behind
// them yet (UV, 5 Nov: shown, a tap says so). Honours are off the page until
// they are built (UV, 5 Nov).
//
// Needs: tdc.js, match-settings.js (TDCMatchDef), player-star.js, and the
// shared parts: parts/common.js, card.js, squares.js (parts.css).
// (A team's place in its league was removed from the league cards on 20 Nov, UV.)

(() => {
	const AREA = 'Player';
	const el = (id) => document.getElementById(id);
	const els = {
		status: el('pp-status'), body: el('pp-body'),
		pic: el('pp-pic'), verified: el('pp-verified'), rating: el('pp-rating'), name: el('pp-name'), full: el('pp-full'),
		hero: document.querySelector('.pp-hero'), names: document.querySelector('.pp-names'), more: el('pp-more'), msg: el('pp-msg'),
		actions: el('pp-actions'), views: el('pp-views'),
		profile: el('pp-tab-profile'), cmpTab: el('pp-tab-cmp'),
		cAbout: el('pp-c-about'),
		follow: el('pp-follow'), find: el('pp-find'), findBox: el('pp-find-box'),
		following: el('pp-following'), followingNote: el('pp-following-note')
	};
	TDCCard.area = AREA;

	const params = new URLSearchParams(location.search);
	// ?me (the old Account page's forward, and "your own profile" from anywhere):
	// your own id, found once signed in (Start)
	let playerId = params.get('p');
	let them = null;     // tdc_player_profile of the player shown
	let mine = null;     // and of the person looking, for side by side; or whoever was picked for the left half (UV, 28 Nov)
	let me = null;       // the person looking (TDC.getMyPlayer), for the left card's "Me" row
	const days = 0;      // the period: all time (the period switch went with the Stats section, 20 Nov, UV)
	let iFollow = false; // tdc_i_follow: private to the person looking (UV, 5 Nov)

	// ─── Small helpers ───
	function node(tag, cls, text) {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined && text !== null) n.textContent = text;
		return n;
	}
	const initials = (name) => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
	// A player's picture (player-avatars) or their initials.
	function avatar(path, name, cls) {
		const box = node('span', cls || 'pp-person-pic');
		const url = TDC.pictureUrl('player-avatars', path);
		if (url) {
			const img = document.createElement('img');
			img.src = url;
			img.alt = '';
			img.loading = 'lazy';
			box.append(img);
		} else {
			box.textContent = initials(name);
		}
		return box;
	}
	const day = (iso) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
	const monthYear = (iso) => new Date(iso).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' });
	const kindLabel = (m) => (m.kind === 'social' ? 'Social' : m.competition || (m.kind === 'league' ? 'League' : 'Tournament'));
	// A team night's scorecard is the match page too (/match/?m=, 7 Dec; the old /leagues/card/ forwards there)
	const matchHref = (m) => (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.match_id);
	// A league's page (/competition/?c=<season id>, 7 Dec; the old /leagues/season/ forwards there)
	const leagueHref = (seasonId) => '/competition/?c=' + encodeURIComponent(seasonId);
	// A face for a row drawn by the shared parts (their own circle round it): the photo, or the initials
	function faceOf(path, name) {
		const url = TDC.pictureUrl('player-avatars', path);
		if (!url) return document.createTextNode(initials(name));
		const img = document.createElement('img');
		img.src = url;
		img.alt = '';
		img.loading = 'lazy';
		return img;
	}
	const playerHref = (id) => '/players/?p=' + encodeURIComponent(id);
	const themName = () => (them ? them.player.display_name : 'them');
	// The left half of Compare: you, or the player picked for it (UV, 28 Nov).
	const leftName = () => (mine && !mine.player.is_me ? mine.player.display_name : 'you');

	// ─── Counting ───
	// The player's finished matches and their frames inside the period: the
	// lists show every state, but only a finished match is counted.
	function inPeriod(p) {
		const since = days ? Date.now() - days * 86400000 : 0;
		// Doubles is listed, never counted in the singles numbers (UV, 19 Nov;
		// migration 20261119124608, which also leaves its frames out).
		const matches = p.matches.filter((m) => m.status === 'complete' && !m.doubles && (!since || new Date(m.played_at).getTime() >= since));
		const ids = new Set(matches.map((m) => m.match_id));
		return { matches, frames: p.frames.filter((f) => ids.has(f.match_id)) };
	}

	// ─── The hero ───
	function renderHero() {
		const p = them.player;
		els.pic.replaceChildren(avatar(p.avatar_path, p.display_name, 'pp-pic-inner'));
		els.verified.hidden = !p.verified;
		els.name.textContent = p.display_name;
		fitName();
		els.full.replaceChildren(TDC.fullName(p.full_name, p.surname));
		els.full.hidden = !p.full_name;
		document.title = p.display_name + ' — The Dive Club';

		// Only a photo can be shown large: initials help nobody recognise anyone.
		// On your own profile the picture opens its card instead (8 Dec), photo or not.
		const photo = !!TDC.pictureUrl('player-avatars', p.avatar_path);
		els.pic.classList.toggle('pp-pic-zoomable', photo || !!p.is_me);
		if (photo || p.is_me) {
			els.pic.setAttribute('role', 'button');
			els.pic.tabIndex = 0;
			els.pic.setAttribute('aria-label', p.is_me ? 'Change your picture' : 'Show ' + p.display_name + '\'s picture large');
		}
		// The names: yours open the Names card; anybody else's the Details card
		els.names.setAttribute('role', 'button');
		els.names.tabIndex = 0;
		els.names.setAttribute('aria-label', p.is_me ? 'Change your names' : 'About ' + p.display_name);
		// The verified mark on your own banner opens the Account card's ID screen (AC5)
		if (p.is_me) {
			els.verified.setAttribute('role', 'button');
			els.verified.tabIndex = 0;
			els.verified.title = 'ID verified. Tap for your ID';
			// More is your account, on your own profile
			els.more.removeAttribute('data-unbuilt');
			els.more.title = 'Your account';
			els.more.setAttribute('aria-label', 'Your account');
		}

		const other = !p.is_me;
		for (const b of els.actions.querySelectorAll('[data-others]')) b.hidden = !other;
		els.views.hidden = !other;
	}

	// ─── Changed in place by its owner (8 Dec; in-place-editing.md §2) ───
	// After every write the profile is read again and the hero drawn from it.
	async function readAgain() {
		const r = await supabaseClient.rpc('tdc_player_profile', { p_player_id: playerId });
		if (r.error) throw r.error;
		if (!check(r, 'profile')) throw new Error('the profile came back in a shape this page does not know.');
		them = r.data;
		for (const v of views) if (!v.side) v.p = them;
		renderHero();
		fitName();
		wakeIcons();
	}
	const ownWrite = TDCCard.writer(AREA, readAgain);
	// The picture (the shared picture screen): prepared in the browser, kept on
	// Save; tbl_players holds its path, as the old Account page wrote it.
	function openPicture() {
		const p = them.player;
		const shown = (address) => {
			const box = node('span', 'pp-card-pic');
			if (address) { const img = document.createElement('img'); img.src = address; img.alt = ''; box.append(img); }
			else box.textContent = initials(p.display_name);
			return box;
		};
		const { body, save } = TDCCard.picture({
			now: TDC.pictureUrl('player-avatars', p.avatar_path), bucket: 'player-avatars', owner: p.player_id, box: shown, write: ownWrite, area: AREA,
			set: async (path) => {
				const old = p.avatar_path || null;
				const { data, error } = await supabaseClient.from('tbl_players').update({ avatar_path: path }).eq('id', p.player_id).select('id');
				if (error) throw error;
				if (!data || data.length !== 1) throw new Error('the picture was not saved (no row updated).');
				// The nav shows this picture too, on every page
				window.dispatchEvent(new CustomEvent('tdc:avatar-changed', { detail: { path } }));
				return old;
			}
		});
		TDCCard.open('Picture', body, save);
	}
	// Your nationality on the Names card (UV, 12 Dec: an option): the country searched
	// for, then its name with a cross to take it off. What the home page's map colours.
	function nationalityField(now) {
		let code = now || null;
		const el = node('div'), chosen = node('div', 'mg-official pp-nationality');
		const search = TDCParts.addBox({
			label: 'Nationality', placeholder: 'Search for your country', none: 'No country by that name.',
			hint: 'Optional. Players see it on your profile.',
			find: async (term) => TDCCountries.find(term).slice(0, 8).map((c) => ({ name: c.name, value: c })),
			onPick: (c) => { search.reset(); TDC.cardResize(TDCCard.dlg, () => set(c.code)); }
		});
		const label = node('div', 'pp-nationality-label', 'Nationality');
		function set(to) {
			code = to;
			search.el.hidden = !!code;
			label.hidden = chosen.hidden = !code;
			chosen.replaceChildren(...(code ? [node('span', null, TDCCountries.name(code)), TDCParts.cross('Take your nationality off', () => TDC.cardResize(TDCCard.dlg, () => set(null)))] : []));
		}
		el.append(search.el, label, chosen);
		set(code);
		return { el, get value() { return code; } };
	}
	// The names: display name, first name, surname (your short link needs the last two),
	// and your nationality
	async function openNames(from) {
		const session = await TDC.getSession(AREA);
		const row = session ? await TDC.busy(from, TDC.getMyPlayer(AREA, session.user.id, els.status), els.status) : null;
		if (!row) return;
		const body = node('div', 'mg-entry-set');
		const display = TDCParts.input('text', row.display_name || '', { autocomplete: 'nickname', maxlength: '40' });
		const first = TDCParts.input('text', row.first_name || '', { autocomplete: 'given-name' });
		const last = TDCParts.input('text', row.last_name || '', { autocomplete: 'family-name' });
		body.append(TDCParts.field('Display name', display, 'What everybody sees beside your matches.'), TDCParts.field('First name', first),
			TDCParts.field('Surname', last, 'Your short link needs your full first name and surname.'));
		const nationality = nationalityField(them.player.nationality);
		body.append(nationality.el);
		TDCCard.open('Names', body, () => {
			const name = display.value.trim();
			if (!name) { TDC.status(TDCCard.els.status, 'Display name can\'t be empty.', 'error'); return false; }
			return ownWrite(TDCCard.els.status, async () => {
				const { data, error } = await supabaseClient.from('tbl_players')
					.update({ display_name: name, first_name: first.value.trim() || null, last_name: last.value.trim() || null, nationality: nationality.value })
					.eq('id', row.id).select('id');
				if (error) throw error;
				if (!data || data.length !== 1) throw new Error('details were not saved (no row updated).');
			});
		});
	}
	// Details (About, until 8 Dec): the same facts, on a card
	function openDetails() {
		const rows = aboutRows(them).filter(([label]) => label !== 'Plays' || discipline(them));   // Plays left out when nothing says what they play, as before
		TDCCard.open(them.player.display_name, TDCParts.facts(rows), null);
	}
	const openAccount = (screen, from) => {
		if (typeof TDCAccount === 'undefined') { TDC.error(AREA, 'account-card.js is not loaded, so your account cannot open.', null, els.status); return; }
		TDC.busy(from, TDCAccount.open(screen), els.status);
	};
	const pressed = (e) => e.type === 'click' || ((e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), true));
	for (const type of ['click', 'keydown']) {
		els.names.addEventListener(type, (e) => {
			if (!them || !pressed(e)) return;
			if (them.player.is_me) openNames(els.names); else openDetails();
		});
		els.verified.addEventListener(type, (e) => { if (them && them.player.is_me && pressed(e)) openAccount('id', els.verified); });
	}
	els.more.addEventListener('click', () => { if (them && them.player.is_me) openAccount(undefined, els.more); });
	// The hero's empty space: Details, for anybody
	els.hero.addEventListener('click', (e) => {
		if (!them || e.target.closest('button, a, [role="button"], .pp-pic-wrap, .pp-names, .mg-msg')) return;
		openDetails();
	});

	// ─── Asked on the message pill, on your own profile (8 Dec; AC6, AC7) ───
	// A director asking whether a tournament walk-in is you (tdc_my_connect_requests,
	// tdc_answer_connect) and an earlier walk-in record with your confirmed email
	// (tdc_find_my_walk_in, tdc_claim_my_walk_in): one question at a time, the
	// director's first. Yes and Link it run the walk-in merge on the server, so
	// the page loads again: the account's player id is now the walk-in's.
	async function askOwn() {
		const [asks, walkIns] = await Promise.all([supabaseClient.rpc('tdc_my_connect_requests'), supabaseClient.rpc('tdc_find_my_walk_in')]);
		if (asks.error) { TDC.showSupabaseError(AREA, asks.error, els.status); return; }
		if (walkIns.error) { TDC.error(AREA, 'could not check for an earlier walk-in record.', walkIns.error, els.status); return; }
		const button = (words, cls, run) => {
			const b = node('button', 'btn btn-sm ' + cls, words);
			b.type = 'button';
			b.addEventListener('click', () => TDC.busy(b, run(), els.status));
			return b;
		};
		const ask = (asks.data || [])[0], w = (walkIns.data || [])[0];
		if (ask) {
			const answer = async (yes) => {
				const { error } = await supabaseClient.rpc('tdc_answer_connect', { p_request_id: ask.id, p_accept: yes });
				TDC.flushPushes();
				if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
				if (yes) { location.reload(); return; }
				await askOwn();
			};
			TDCParts.message(els.msg, 'Is this you? “' + ask.walk_in_name + '” in ' + ask.tournament_name, {
				hint: 'Asked by ' + (ask.asked_by_name || 'whoever runs it') + '. Yes links their matches to your account.',
				buttons: [button('Yes', 'btn-primary', () => answer(true)), button('Not me', 'btn-secondary', () => answer(false))]
			});
		} else if (w) {
			const full = [w.first_name, w.last_name].filter(Boolean).join(' ');
			TDCParts.message(els.msg, 'We found your earlier record: ' + w.display_name, {
				hint: (full ? full + ' · ' : '') + 'added ' + new Date(w.created_at).toLocaleDateString() + '. Linking it brings its matches to your account.',
				buttons: [button('Link it', 'btn-primary', async () => {
					const { error } = await supabaseClient.rpc('tdc_claim_my_walk_in', { p_walk_in_player_id: w.player_id });
					if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
					location.reload();
				})]
			});
		} else TDCParts.message(els.msg, '');
	}

	// The display name in its half of the hero: wrapped between words, never
	// inside one, so its size comes down only as far as the longest word needs.
	function fitName() {
		const h = els.name;
		h.style.fontSize = '';
		// One line's height for the picture while the name is measured, so the picture
		// takes no more of the row than it will end up with.
		els.pic.parentElement.style.setProperty('--pp-pic-size', Math.round(parseFloat(getComputedStyle(h).lineHeight) || 0) + 'px');
		const room = h.clientWidth;
		if (room && h.scrollWidth > room) {
			const size = parseFloat(getComputedStyle(h).fontSize);
			h.style.fontSize = Math.floor(size * room / h.scrollWidth) + 'px';
		}
		sizePic();
	}

	// The picture as tall as one line of the display name beside it (UV, 17 Nov; the
	// full name moved below, 19 Nov). One line, not the name's whole height: a name
	// that wrapped would grow the picture and push its own words out of the row.
	// 21 Nov (UV): the one picture fills both rows, as tall as the display name and
	// the full name together (never over half the row). A bigger picture narrows the
	// names and may wrap them, so it is measured again until it stops changing.
	function sizePic() {
		const names = els.name.parentElement, row = names.parentElement;
		const cap = row.clientWidth / 2;
		let size = 0;
		for (let i = 0; i < 4; i++) {
			const next = Math.round(Math.min(names.getBoundingClientRect().height, cap));
			if (!(next > 0) || next === size) break;
			size = next;
			els.pic.parentElement.style.setProperty('--pp-pic-size', size + 'px');
		}
	}
	document.fonts.ready.then(() => { if (them) fitName(); });
	addEventListener('resize', () => { if (them) fitName(); });

	// The discipline they play most, from their matches, else their leagues.
	function discipline(p) {
		const n = {};
		for (const m of p.matches) if (m.discipline) n[m.discipline] = (n[m.discipline] || 0) + 1;
		for (const t of p.teams) if (t.discipline && !p.matches.length) n[t.discipline] = (n[t.discipline] || 0) + 1;
		const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
		return top ? (TDCMatchDef.DISCIPLINE[top] || top) : null;
	}

	// ─── The views ───
	// A view: the player (p), their boxes by data-part, and whether Compare
	// lays it down the page (vertical). side picks one half of Compare.
	function view(root, p, side) {
		const part = side
			? (name) => root.querySelector(`[data-side="${side}"][data-part="${name}"], [data-side="${side}"] [data-part="${name}"]`)
			: (name) => root.querySelector(`[data-part="${name}"]`);
		return { p, part, side, vertical: !!side };
	}
	let views = [];   // the Profile tab's, then Compare's two once there is a "you"

	// ─── Profile ───
	// Form: their last 10 frames across every finished match, newest right
	// (UV, 5 Nov), each won or lost, with a yellow ring where they broke. On
	// Compare the dots run down the page, newest at the foot (UV, 5 Nov).
	function renderForm(v) {
		const box = v.part('form');
		const byMatch = new Map(v.p.matches.map((m) => [m.match_id, m]));
		const all = v.p.frames.slice()
			.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.frame_no - b.frame_no));
		const last = all.slice(-10);
		// The streak (UV, 20 Nov): frames won since the last one lost, over every
		// finished frame, not only the ten shown; 0 when the latest was lost.
		// On Compare one row holds both streaks (renderCompareStreak).
		const streak = v.side ? null : v.part('streak');
		const run = streakOf(v.p);
		if (streak) {
			streak.replaceChildren(...(all.length ? [node('span', 'muted', 'Streak: '), node('b', run ? 'pp-primary' : null, String(run))] : []));
		}
		if (!last.length) { box.replaceChildren(node('span', 'muted', 'No finished frames yet.')); return; }
		if (last.some((f) => f.opponent === undefined)) {
			TDC.error(AREA, "The profile does not name each frame's opponent yet. Push migration 20261120130000.", null, els.status);
		}
		// A row of squares (8 Dec, new-ui.md §10 PL7; rows of dots until then):
		// a frame a square, oldest left, won filled in the player's colour, lost
		// grey, a yellow line round one they broke. A tap on a square says that
		// frame under the row: won or lost, the break, the player across the
		// table (the frame's own opponent, migration 20261120130000) and the day.
		// On Compare each player's row is under the other's (PL15).
		const words = (f) => {
			const m = byMatch.get(f.match_id);
			return (f.won ? 'Won' : 'Lost') + (f.broke ? ', broke' : '') + (f.opponent ? ' · v ' + f.opponent : '') + (m ? ' · ' + day(m.played_at) : '');
		};
		const won = last.filter((f) => f.won).length;
		const row = TDCSquares.meter({ squares: last.map((f) => (f.won ? 'in' : 'off')), said: (v.side ? v.p.player.display_name + ': ' : '') + won + ' of the last ' + last.length + ' frames won' });
		const line = node('p', 'muted pp-form-line');
		line.setAttribute('aria-live', 'polite');
		const squares = [...row.querySelectorAll('.mg-sq-box')];
		squares.forEach((sq, i) => {
			if (last[i].broke) sq.classList.add('pp-sq-broke');
			sq.title = words(last[i]);
		});
		row.addEventListener('click', (e) => {
			const sq = e.target.closest('.mg-sq-box'), at = squares.indexOf(sq);
			if (at < 0) return;
			const again = sq.classList.contains('is-chosen');
			for (const x of squares) x.classList.remove('is-chosen');
			if (!again) sq.classList.add('is-chosen');
			line.textContent = again ? '' : words(last[at]);
		});
		const wrap = node('div', 'pp-form-row' + (v.side ? ' is-' + v.side : ''));
		wrap.append(row, line);
		box.replaceChildren(wrap);
	}

	// Frames won since the last one lost, over every finished frame; null with none.
	function streakOf(p) {
		const all = p.frames.slice().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.frame_no - b.frame_no));
		if (!all.length) return null;
		let run = 0;
		for (let i = all.length - 1; i >= 0 && all[i].won; i--) run++;
		return run;
	}

	// Compare's streaks (UV, 28 Nov): one row, "Streak" in the middle, each number on
	// its player's side, "–" for a player with no frames; gone when neither has any.
	function renderCompareStreak() {
		const box = el('pp-cmp-streak');
		const a = streakOf(mine), b = streakOf(them);
		const num = (n) => node('b', n === null ? 'muted' : n ? 'pp-primary' : null, n === null ? '–' : String(n));
		box.replaceChildren(...(a === null && b === null ? [] : [num(a), node('span', 'muted', 'Streak'), num(b)]));
	}

	// Each league's star (UV, 19 Nov): its starting frames come from the league's
	// own schedule, so they are read once per team and season, for both sides of
	// Compare. Keyed season + team; a team with none read has no entry.
	async function leagueSets() {
		const teams = them.teams.concat(mine ? mine.teams : []).filter((t) => t.team_id);
		const sets = {};
		await Promise.all(teams.map(async (t) => {
			const key = t.league_season_id + t.team_id;
			if (sets[key]) return;
			const got = await TDCStar.leagueSettings(supabaseClient, t.league_season_id, t.team_id, !isSingles(t));
			if (got.error) { TDC.showSupabaseError(AREA, got.error, els.status); return; }
			sets[key] = { set: got.set, scheduled: got.scheduled, avg: got.avg };
		}));
		return sets;
	}

	// The key under each Leagues heading (UV, 21 Nov): the grey standard and the
	// yellow league average, once for every league star below it, in the size the
	// star's own labels are drawn at (11 in the picture, scaled with it). Shown only
	// when a labelled star is on screen there; measured again on a resize and a tab.
	function sizeKeys() {
		for (const key of document.querySelectorAll('.star-key')) {
			const tab = key.closest('#pp-tab-profile, #pp-tab-cmp');
			const svg = tab && !tab.hidden ? tab.querySelector('.pp-team-star .star-svg:not(.star-bare)') : null;
			const scale = svg ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 0;
			key.hidden = !(scale > 0);
			if (scale > 0) key.style.fontSize = (11 * scale).toFixed(2) + 'px';
		}
	}
	addEventListener('resize', sizeKeys);

	// A singles league (team size 1): its players are each captain of a team of
	// one, so the role is left off (UV, 20 Nov). The season's rules come with the team.
	const isSingles = (t) => !!(t.rules && t.rules.team_size === 1);
	// A card shows no team name or role (UV, 21 Nov) in a singles league, or where the
	// team is just the player under their own name (a league whose rules do not say
	// team size 1, e.g. a team called "Julie" for Julie). *Claude's reading, for UV to
	// judge:* a team named as the player's display or full name.
	const teamOfOne = (t, p) => isSingles(t) || [p && p.display_name, p && p.full_name]
		.some((n) => n && t.team_name && n.trim().toLowerCase() === t.team_name.trim().toLowerCase());

	// The leagues both players are in (UV, 20 Nov): on Compare each is one
	// combined card with one star for both, so it leaves the two halves' lists.
	// Both need a team, as the star is read by team. Empty on the Profile tab.
	let shared = new Set();
	function sharedSeasons() {
		if (!mine) return new Set();
		const ids = new Set(mine.teams.filter((t) => t.team_id).map((t) => t.league_season_id));
		return new Set(them.teams.filter((t) => t.team_id && ids.has(t.league_season_id)).map((t) => t.league_season_id));
	}

	// A league's or a team's name with its picture beside it (UV, 21 Nov), in its own
	// frame: the league's shield, the team's hexagon (TDC.leaguePic, TDC.teamPic).
	// The picture comes first in the markup; CSS puts it on the name's inside.
	function named(kind, path, nameNode) {
		const box = node('span', 'pp-nm pp-nm-' + kind);
		const pic = node('span', kind === 'league' ? 'pp-lg-pic' : 'team-pic pp-nm-pic');
		pic.append(kind === 'league' ? TDC.leaguePic(path) : TDC.teamPic(path));
		box.append(pic, nameNode);
		return box;
	}

	// A league as a small banner (8 Dec, new-ui.md §10 PL6; a card until then):
	// its shield, its name in the display face, the team and the role under it
	// (none for a team of one), the season and venues, the star at its end; the
	// edge green while they play in it, grey while away. It opens the league.
	function renderTeams(v, sets) {
		const box = v.part('teams');
		if (!v.p.teams.length) { box.replaceChildren(node('p', 'muted pp-empty', 'Not in a league yet.')); return; }
		const list = v.side ? v.p.teams.filter((t) => !shared.has(t.league_season_id)) : v.p.teams;
		box.replaceChildren(...list.map((t) => {
			const solo = teamOfOne(t, v.p.player);
			let star = null;
			const got = sets && t.team_id ? sets[t.league_season_id + t.team_id] : null;
			if (got) {
				const set = got.set;
				const certain = TDCStar.leagueSolid(v.p, t.league_season_id, got.scheduled);
				const counts = TDCStar.count(TDCStar.leagueFrames(v.p, t.league_season_id), set.walkovers);
				const { svg } = TDCStar.draw('Star for ' + v.p.player.display_name + ' in ' + t.league_name, [{ counts, certain, avg: got.avg, cls: (v.side ? v.side === 'mine' : v.p.player.is_me) ? '' : 'star-cream' }], set, TDCStar.LEAGUE_SPOKES, { bare: !!v.side });
				star = node('span', 'pp-team-star');
				star.append(svg);
			}
			const pic = node('span', 'pp-lg-pic');
			pic.append(TDC.leaguePic(t.league_picture));
			return TDCParts.smallBanner({
				href: leagueHref(t.league_season_id), pic, name: t.league_name, cls: 'pp-team' + (v.side ? ' is-' + v.side : ''),
				// No team line in a singles league (UV, 21 Nov): a team of one has no name of its own
				lines: [solo ? null : t.team_id ? named('team', t.team_picture, node('span', 'pp-team-name', t.team_name || 'No team yet')) : node('span', 'pp-team-name', 'No team yet'),
					solo ? null : (t.is_captain ? 'Captain' : 'Player'), seasonSub(t)],
				state: t.status === 'inactive' ? 'off' : 'in', said: t.status === 'inactive' ? 'Away' : 'Playing', end: star
			});
		}));
	}

	// One small banner for a league both players are in, with one star: yours the
	// green shape, theirs the solid cream line (UV, 20 Nov), the league's average
	// yellow and UV's standards the grey pentagon. Each player's team a line, yours
	// first; none in a singles league.
	function renderShared(sets) {
		const box = el('pp-cmp-shared');
		box.replaceChildren(...[...shared].map((sid) => {
			const m = mine.teams.find((t) => t.league_season_id === sid);
			const t = them.teams.find((x) => x.league_season_id === sid);
			const sides = [];
			for (const [x, cls, who] of [[m, 'pp-shared-me', mine.player], [t, 'pp-shared-them', them.player]]) {
				if (teamOfOne(x, who)) continue;   // no team line in a singles league (UV, 21 Nov)
				const side = node('span', 'pp-shared-side ' + cls);
				side.append(x.team_id ? named('team', x.team_picture, node('span', 'pp-team-name', x.team_name || 'No team yet'))
					: node('span', 'pp-team-name', 'No team yet'), node('span', 'pp-team-role', x.is_captain ? ' · Captain' : ' · Player'));
				sides.push(side);
			}
			let star = null;
			const gm = sets && sets[sid + m.team_id];
			const gt = sets && sets[sid + t.team_id];
			if (gm && gt) {
				const count = (p) => TDCStar.count(TDCStar.leagueFrames(p, sid), gm.set.walkovers);
				const { svg } = TDCStar.draw('Star comparing ' + leftName() + ' and ' + themName() + ' in ' + t.league_name, [
					{ counts: count(mine), certain: TDCStar.leagueSolid(mine, sid, gm.scheduled), avg: gm.avg },
					{ counts: count(them), dashed: true }
				], gt.set, TDCStar.LEAGUE_SPOKES);
				star = node('span', 'pp-team-star');
				star.append(svg);
			}
			const pic = node('span', 'pp-lg-pic');
			pic.append(TDC.leaguePic(t.league_picture));
			return TDCParts.smallBanner({
				href: leagueHref(sid), pic, name: t.league_name, cls: 'pp-team pp-team-shared',
				lines: [...sides, seasonSub(t)], state: 'in', said: 'Both playing', end: star
			});
		}));
	}

	// A league card's grey line: the season, then the venues each with their picture
	// (UV, 24 Nov; TDC.venueTags: the card is a link).
	function seasonSub(t) {
		const sub = node('span', 'muted pp-team-sub');
		const parts = [t.season_name, (t.venues || []).length ? TDC.venueTags(t.venues) : null].filter(Boolean);
		parts.forEach((p, i) => { if (i) sub.append(' · '); sub.append(p); });
		return sub;
	}

	// A match's state, as the league fixtures' strip names it (UV, 5 Nov):
	// colours from league.css (.fx-state-*).
	const STATE = { scheduled: 'Not started', in_progress: 'Playing', complete: 'Finished', abandoned: 'Abandoned' };

	// A row in its state's colour (8 Dec, new-ui.md §10 PL9; ui-list 19: a
	// match's state is the colour of its label, no badge and no strip): the
	// row's name grey not started, yellow playing, green finished, red
	// abandoned (player.css, .pp-row.is-*), the state in words read out.
	function matchRow(m) {
		const row = node('a', 'pp-row is-' + m.status);
		row.href = matchHref(m);
		row.title = STATE[m.status] || m.status;
		// The opponent's picture opens their profile, the row their match (UV, 5 Nov).
		const pic = m.team_match ? node('span', 'team-pic pp-row-pic') : TDC.profilePic(avatar(m.opponent_avatar, m.opponent), m.opponent_player_id);
		if (m.team_match) pic.append(TDC.teamPic(m.opponent_team_picture));
		// Doubles (20261119124608): "with Bob vs Carol & Dan".
		row.append(node('span', 'pp-sr', row.title + ':'), pic, rowNames((m.doubles && m.partner ? 'with ' + m.partner + ' ' : '') + 'vs ' + m.opponent, m),
			// The score once a frame is in.
			m.status !== 'complete' && !m.mine && !m.theirs ? node('span', 'pp-score muted', '–') : scoreNode('pp-score', m.mine, m.theirs));
		return row;
	}

	// A match row's words, a line each (UV, 17 Nov): who, the league or
	// tournament, the date (put back 20 Nov, UV), the venue.
	function rowNames(who, m) {
		const names = node('span', 'pp-row-names');
		// The year only when it is not this one.
		const when = new Date(m.played_at);
		const date = when.toLocaleDateString('en-ZA', when.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
		names.append(node('span', 'pp-row-name', who), node('span', 'muted pp-row-sub', kindLabel(m)), node('span', 'muted pp-row-sub', date));
		// The venues each with their picture (UV, 24 Nov; TDC.venueTags: the row is a link)
		if ((m.venues || []).length) {
			const venue = node('span', 'muted pp-row-sub');
			venue.append(TDC.venueTags(m.venues));
			names.append(venue);
		}
		return names;
	}

	// A score as "9 : 16" (UV, 17 Nov), no win or loss dot: won, yours green
	// and theirs grey; lost, both grey; drawn, both cream.
	function scoreNode(cls, mine, theirs) {
		const s = node('span', cls);
		const won = mine > theirs, lost = mine < theirs;
		s.append(node('span', won ? 'pp-primary' : lost ? 'muted' : null, String(mine)),
			node('span', 'muted pp-colon', ':'),
			node('span', won || lost ? 'muted' : null, String(theirs)));
		return s;
	}

	// Matches, one list a page at a time (UV, 20 Nov), 3 a page, its page number
	// the stepper above it, and a tab for each kind: All Matches, Leagues,
	// Tournaments and Singles. *Claude's reading, for UV to judge:* Singles is the
	// social matches between two people (not a doubles match, which only All lists).
	// One choice of tab for every view, so Compare's two halves follow one row.
	const MATCH_FILTERS = {
		all: { of: (ms) => ms, none: 'No matches yet.' },
		league: { of: (ms) => ms.filter((m) => m.kind === 'league'), none: 'No league matches yet.' },
		tournament: { of: (ms) => ms.filter((m) => m.kind === 'tournament'), none: 'No tournament matches yet.' },
		singles: { of: (ms) => ms.filter((m) => m.kind === 'social' && !m.doubles), none: 'No singles matches yet.' }
	};
	const PER_PAGE = 3;   // 5 until 20 Nov (UV: only 3 a page)
	let matchFilter = 'all';
	function renderMatches(v) {
		const f = MATCH_FILTERS[matchFilter], page = v.part('page-matches'), box = v.part('matches');
		const list = f.of(v.p.matches);
		const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
		page.max = String(pages);
		page.disabled = pages < 2;
		const at = Math.min(pages, Math.max(1, Math.round(page.valueAsNumber) || 1));
		if (page.valueAsNumber !== at) page.value = String(at);
		const shown = list.slice((at - 1) * PER_PAGE, at * PER_PAGE);
		box.replaceChildren(...(shown.length ? shown.map(matchRow) : [node('p', 'muted pp-empty', f.none)]));
	}
	// Each view's page number turns its own list's pages.
	function listenPages(v) {
		v.part('page-matches').addEventListener('change', () => renderMatches(v));
	}

	// About as label and value pairs: the Details card's facts (openDetails; a
	// list on the Profile tab until 8 Dec), one table on Compare (UV, 5 Nov).
	function aboutRows(p) {
		const rows = [];
		const add = (label, value) => rows.push([label, value]);
		add('Full name', p.player.full_name ? TDC.fullName(p.player.full_name, p.player.surname) : document.createTextNode('Not given'));
		add('Nationality', document.createTextNode(p.player.nationality ? TDCCountries.name(p.player.nationality) : '–'));
		const d = discipline(p);
		add('Plays', document.createTextNode(d || '–'));
		const teams = p.teams.filter((t) => t.team_id);
		const tl = node('span');
		if (!teams.length) tl.textContent = 'None';
		teams.forEach((t, i) => {
			if (i) tl.append(document.createTextNode(', '));
			const a = node('a', 'team-name', t.team_name + (t.is_captain && !isSingles(t) ? ' (C)' : ''));
			a.href = leagueHref(t.league_season_id);
			tl.append(a);
		});
		add('Teams', tl);
		add('Status', node('span', p.player.verified ? 'pp-primary' : 'muted', p.player.verified ? 'ID verified' : 'Not verified'));
		add('Member since', document.createTextNode(monthYear(p.player.since)));
		return rows;
	}

	// Compare's About: one table, yours on the left, theirs on the right, the
	// headings in the middle, every cell centred (UV, 5 Nov).
	function renderCompareAbout() {
		const a = aboutRows(mine), b = aboutRows(them);
		els.cAbout.replaceChildren(...a.map(([label, value], i) => {
			const tr = node('tr');
			const left = node('td'), mid = node('th', 'muted'), right = node('td');
			left.append(value);
			mid.textContent = label;
			mid.scope = 'row';
			right.append(b[i][1]);
			tr.append(left, mid, right);
			return tr;
		}));
	}

	// Compare's heads: each half's picture and names, the match stage's way
	// (match.css .mv-person): yours mirrored, so both pictures face the line.
	// Each picture wears the player's rating (UV, 28 Nov), as the hero's does. The
	// left card is a button that opens the search for another player (UV, 28 Nov),
	// so its picture does not open a profile; the right card's still does.
	function renderCompareHeads() {
		for (const [side, p] of [['mine', mine], ['them', them]]) {
			const who = document.querySelector(`.pp-c-who[data-side="${side}"]`);
			const person = node('div', 'pp-c-person');
			const names = node('div', 'pp-c-names');
			names.append(node('span', 'pp-c-name', p.player.display_name));
			if (p.player.full_name) {
				const full = node('span', 'pp-c-full');
				full.append(TDC.fullName(p.player.full_name, p.player.surname));
				names.append(full);
			}
			const pic = avatar(p.player.avatar_path, p.player.display_name, 'pp-c-pic');
			const wrap = node('span', 'pp-c-pic-wrap');
			wrap.append(side === 'them' ? TDC.profilePic(pic, p.player.player_id) : pic, ratingBadge(p, 'pp-c-rating'));
			person.append(wrap, names);
			who.replaceChildren(person);
		}
		const left = document.querySelector('.pp-c-who[data-side="mine"]');
		const label = 'Comparing ' + mine.player.display_name + '. Tap to compare someone else';
		left.setAttribute('role', 'button');
		left.tabIndex = 0;
		left.title = label;
		left.setAttribute('aria-label', label);
		left.setAttribute('aria-controls', 'pp-c-pick');
		left.setAttribute('aria-expanded', String(!el('pp-c-pick').hidden));
		const hint = node('span', 'pp-c-hint');
		hint.setAttribute('aria-hidden', 'true');
		hint.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>';
		left.append(hint);
	}

	// A rating badge (UV, 28 Nov): one number, 0 to 10, two decimals, from the
	// profile star's own counts and settings (TDCStar.rating).
	function ratingBadge(p, cls) {
		const r = TDCStar.rating(starCounts(p), STAR, SPOKES).toFixed(2);
		const b = node('span', cls, r);
		b.title = 'Rating, out of 10, from the star';
		b.setAttribute('aria-label', 'Rating ' + r + ' out of 10');
		return b;
	}

	// The player star (UV, 19 Nov; docs/design/player-star.md), drawn by
	// player-star.js from the frames in the period. The Profile tab shows the
	// raw star too, dashed (every Profile tab, UV); Compare is one star across
	// both halves, you green and them blue, without it (UV).
	// From 20 Nov it follows the sandbox's star (UV): the same five spokes and
	// labels (Win %, Lags Won, W | Own Brk, W | Opp Brk, B&F | Own Brk) and the
	// same standards and starting frames, TDCStar's defaults.
	const STAR = TDCStar.defaults();
	const SPOKES = TDCStar.LEAGUE_SPOKES;
	const starCounts = (p) => TDCStar.count(inPeriod(p).frames, STAR.walkovers);

	// Somebody else's star is cream, not green (UV, 20 Nov), as on Compare: the
	// green shape is yours alone (your own profile, and your half of Compare).
	function renderStar(v) {
		const box = v.part('star');
		const { svg } = TDCStar.draw('Star for ' + v.p.player.display_name, [{ counts: starCounts(v.p), adjusted: true, cls: v.p.player.is_me ? '' : 'star-cream' }], STAR, SPOKES, { stats: true });
		box.replaceChildren(svg);
	}

	function renderCompareStar() {
		const box = el('pp-cmp-star');
		// You green, the other player always cream, as on the league cards, each with
		// their adjusted star dotted in their own colour (UV, 20 Nov; actual and adjusted swapped 21 Nov).
		const { svg } = TDCStar.draw('Star comparing ' + leftName() + ' and ' + themName(), [
			{ counts: starCounts(mine), cls: 'star-a', adjusted: true },
			{ counts: starCounts(them), dashed: true, adjusted: true }
		], STAR, SPOKES, { stats: true });
		box.replaceChildren(svg);   // no names or caption above it (UV, 20 Nov)
	}

	// The rating badge on the profile picture (UV, 28 Nov): the profiled player's
	// rating from the profile star's own counts and settings, two decimals. On the
	// profile's picture only; nowhere else on the site.
	function renderRating() {
		const r = TDCStar.rating(starCounts(them), STAR, SPOKES);
		els.rating.textContent = r.toFixed(2);
		els.rating.title = 'Rating, out of 10, from the star';
		els.rating.setAttribute('aria-label', 'Rating ' + r.toFixed(2) + ' out of 10');
		els.rating.hidden = false;
	}

	// Everything that is drawn from the frames, in every view.
	function renderPeriod() {
		renderRating();
		for (const v of views) {
			if (!v.vertical) renderStar(v);   // the star on the Profile tab; Compare has one across both halves
		}
		if (mine) renderCompareStar();
	}

	// Compare's halves alone, after the left player changes (UV, 28 Nov): the
	// Profile tab and the hero are the right-hand player's and stay as they are.
	function renderCompare(sets) {
		for (const v of views) {
			if (!v.side) continue;
			renderForm(v);
			renderMatches(v);
			renderTeams(v, sets);
		}
		renderCompareStar();
		renderCompareStreak();
		renderCompareHeads();
		renderCompareAbout();
		renderShared(sets);
		sizeKeys();
	}

	function renderProfile() {
		for (const v of views) {
			renderForm(v);
			renderMatches(v);
		}
		renderPeriod();
		if (mine) { renderCompareStreak(); renderCompareHeads(); renderCompareAbout(); }
	}

	// ─── The tabs and the period ───
	const pause = () => new Promise((r) => setTimeout(r, 200));
	// Compare or Profile; only Profile on your own page. Compare opens by default
	// for somebody else's (UV, 20 Nov); &tab=profile keeps Profile on reload.
	function showTab(tab, btn) {
		const other = them && !them.player.is_me;
		const t = other && tab !== 'profile' ? 'cmp' : 'profile';
		if (viewSwitch.value !== t) viewSwitch.set(t);
		els.profile.hidden = t !== 'profile';
		els.cmpTab.hidden = t !== 'cmp';
		const url = new URL(location.href);
		if (!other || t === 'cmp') url.searchParams.delete('tab'); else url.searchParams.set('tab', 'profile');
		history.replaceState(null, '', url);
		sizeKeys();
		if (btn) TDC.busy(btn, pause(), els.status);
	}
	// An icon switch since 8 Dec (TDCParts.stops; new-ui.md §10 SN11: a tab pill
	// is an icon switch), two tab buttons in a sunken pill until then. Each stop
	// keeps the tab's name (data-tab), so a link or a check finds it as before
	const viewSwitch = TDCParts.stops({ stops: [{ key: 'cmp', name: 'Compare', icon: 'follow' }, { key: 'profile', name: 'Profile', icon: 'smile' }],
		value: 'profile', label: 'Show', onChange: (key) => showTab(key) });
	for (const b of viewSwitch.el.querySelectorAll('[data-stop]')) b.dataset.tab = b.dataset.stop;
	els.views.replaceChildren(viewSwitch.el);
	// The match filter (UV, 20 Nov: one choice for the Profile tab and both halves
	// of Compare; a new choice starts every list on its first page). Since 8 Dec
	// one switch of four stops (TDCParts.stops; four tab buttons until then),
	// drawn wherever the page has a place for it, each following the others.
	const FILTER_STOPS = [
		{ key: 'all', name: 'All matches', icon: 'list' },
		{ key: 'league', name: 'Leagues', icon: 'shield' },
		{ key: 'tournament', name: 'Tournaments', icon: 'bracket' },
		{ key: 'singles', name: 'Singles', icon: 'cue' }
	];
	const filterSwitches = [...document.querySelectorAll('.pp-mtabs')].map((box) => {
		const sw = TDCParts.stops({ stops: FILTER_STOPS, value: matchFilter, label: 'Show matches', onChange: setFilter });
		box.replaceChildren(sw.el);
		return sw;
	});
	function setFilter(key) {
		if (!them || !MATCH_FILTERS[key]) return;
		matchFilter = key;
		for (const sw of filterSwitches) if (sw.value !== key) sw.set(key);
		for (const v of views) { v.part('page-matches').value = '1'; renderMatches(v); }
	}

	// ─── The large picture ───
	// Players use it to recognise each other (UV, 5 Nov). A tap on the hero's
	// photo grows it into the middle of the screen in its green ring and glow;
	// any tap, key, scroll or swipe shrinks it back into the hero. With less
	// motion it fades in and out instead (data-motion, as dots.js reads it).
	const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
	function reduced() {
		const m = document.documentElement.dataset.motion;
		return m === 'reduce' ? true : m === 'full' ? false : lessMotion.matches;
	}
	const ZOOM_MS = 350;
	const ZOOM_CLOSERS = ['pointerdown', 'wheel', 'touchmove', 'keydown', 'scroll'];
	let zoom = null;

	// The hero picture's place as a transform on the large one.
	function fromHero(ring) {
		const a = els.pic.getBoundingClientRect(), b = ring.getBoundingClientRect();
		const dx = (a.left + a.width / 2) - (b.left + b.width / 2);
		const dy = (a.top + a.height / 2) - (b.top + b.height / 2);
		return 'translate(' + dx + 'px, ' + dy + 'px) scale(' + (a.width / b.width) + ')';
	}

	function openZoom() {
		const url = them && TDC.pictureUrl('player-avatars', them.player.avatar_path);
		if (!url || zoom) return;
		const box = node('div', 'pp-zoom');
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-label', them.player.display_name + '\'s picture');
		const shade = node('div', 'pp-zoom-shade');
		const ring = node('div', 'pp-zoom-pic');
		const inner = node('div', 'pp-zoom-inner');
		const img = document.createElement('img');
		img.src = url;
		img.alt = them.player.display_name;
		inner.append(img);
		ring.append(inner);
		box.append(shade, ring);
		document.body.append(box);

		const opts = { duration: ZOOM_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
		shade.animate([{ opacity: 0 }, { opacity: 1 }], opts);
		if (reduced()) ring.animate([{ opacity: 0 }, { opacity: 1 }], opts);
		else ring.animate([{ transform: fromHero(ring) }, { transform: 'none' }], opts);
		els.pic.classList.add('pp-pic-away');
		zoom = { box, shade, ring };
		// After this event has finished, so the tap or key that opened it does not close it.
		setTimeout(() => { if (zoom) for (const t of ZOOM_CLOSERS) window.addEventListener(t, closeZoom, { capture: true, passive: true }); }, 0);
	}

	function closeZoom() {
		if (!zoom || zoom.closing) return;
		zoom.closing = true;
		for (const t of ZOOM_CLOSERS) window.removeEventListener(t, closeZoom, { capture: true });
		const { box, shade, ring } = zoom;
		const opts = { duration: ZOOM_MS, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' };
		shade.animate([{ opacity: 1 }, { opacity: 0 }], opts);
		const done = reduced()
			? ring.animate([{ opacity: 1 }, { opacity: 0 }], opts)
			: ring.animate([{ transform: 'none' }, { transform: fromHero(ring) }], opts);
		done.finished.then(() => {
			box.remove();
			els.pic.classList.remove('pp-pic-away');
			zoom = null;
		});
	}

	// Your own picture opens its card (8 Dec); anybody else's is shown large
	const onPic = () => { if (them && them.player.is_me) openPicture(); else openZoom(); };
	els.pic.addEventListener('click', onPic);
	els.pic.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		onPic();
	});

	// ─── Not built yet, and the bar ───
	// A tap on anything with nothing behind it says so, on the note line of
	// its section (the page's own line otherwise).
	document.addEventListener('click', (e) => {
		const b = e.target.closest('[data-unbuilt]');
		if (!b) return;
		const box = b.closest('.pp-section, .pp-hero, .pp-c-body');
		const note = (box && box.querySelector('[data-note]')) || els.status;
		TDC.status(note, b.dataset.unbuilt + ' is not built yet.', '');
	});
	// The hero's buttons: each a ring icon (ring-status.js), shown already
	// drawn: a page load draws nothing in (UV, 16 Nov).
	function wakeIcons() {
		for (const b of els.actions.querySelectorAll('.pp-icon:not([hidden])')) {
			if (b.tdcRing) continue;
			const icon = b.dataset.icon;
			const face = node('span', 'tdc-ring');
			face.innerHTML = TDCRing.svg();
			b.append(face);
			try {
				b.tdcRing = new TDCRing.RingStatus(face, {
					icons: [icon],
					labels: { [icon]: b.getAttribute('aria-label'), empty: b.getAttribute('aria-label') },
					initial: icon
				});
			} catch (err) {
				TDC.error(AREA, 'an icon could not be drawn: ' + icon, err, els.status);
			}
		}
	}

	// ─── Follow (UV, 5 Nov) ───
	// One-way and private: a tap does it, the ring shows a tick in green once
	// you follow, and nobody else can see it (migration player_follows). The
	// page re-reads after every write; the icon redraws only if it changed.
	function drawFollow() {
		const name = them.player.display_name;
		const label = iFollow ? 'Following ' + name + '. Tap to stop' : 'Follow ' + name;
		const b = els.follow;
		b.title = label;
		b.setAttribute('aria-label', label);
		b.setAttribute('aria-pressed', String(iFollow));
		b.classList.toggle('pp-icon-primary', iFollow);
		b.dataset.icon = iFollow ? 'tick' : 'follow';
		b.replaceChildren();
		b.tdcRing = null;
		wakeIcons();
	}

	async function readFollow() {
		const { data, error } = await supabaseClient.rpc('tdc_i_follow', { p_player_id: playerId });
		if (error) { TDC.showSupabaseError(AREA, error, els.status); return false; }
		if (data !== iFollow) {
			iFollow = data;
			drawFollow();
		}
		return true;
	}

	const followWriter = TDC.writer({ area: AREA, status: els.status, reload: readFollow });
	els.follow.addEventListener('click', () => {
		const follow = !iFollow;
		followWriter.write(follow ? 'Following' : 'Stopping', () => supabaseClient.rpc('tdc_set_follow', {
			p_player_id: playerId,
			p_follow: follow
		}), () => '', { single: 'follow', dots: els.follow });
	});

	// ─── Finding a player (UV, 5 Nov) ───
	// /players/ with nobody in the address. Each result only links to the
	// profile. tdc_search_opponents already answers this: everyone with an
	// account but you, at least two letters typed.
	// Since 8 Dec the search is the add box (TDCParts.addBox; new-ui.md §10 PL1).
	const NOBODY = 'Nobody by that name. Only players with an account can be found.';
	async function searchPlayers(term) {
		const { data, error } = await supabaseClient.rpc('tdc_search_opponents', { p_query: term, p_limit: 20 });
		if (error) throw error;
		return data;
	}
	const found = (p) => ({ pic: faceOf(p.avatar_path, p.display_name), name: p.display_name, sub: p.full_name ? TDC.fullName(p.full_name, p.surname) : null, value: p.id });
	const findBox = TDCParts.addBox({
		id: 'pp-find-input', label: 'Search for a player', showLabel: false, placeholder: 'Search by name', none: NOBODY,
		find: async (term) => (await searchPlayers(term)).map(found),
		onPick: (id, b) => { TDC.busy(b, new Promise(() => {})); location.href = playerHref(id); },
		onError: (e) => TDC.showSupabaseError(AREA, e, els.status)
	});
	els.findBox.append(findBox.el);

	// ─── Compare any two players (UV, 28 Nov) ───
	// A tap on the left card opens a search (the find page's, tdc_search_opponents:
	// players with an account, at least two letters). The player on the right is
	// left out; once someone else is on the left, a "Me" row brings you back. The
	// one picked is read in full and takes the left half; the address keeps them
	// (&vs=), so a reload or a shared link opens the same pair.
	// Since 8 Dec the search is the add box (PL12).
	const pick = { box: el('pp-c-pick') };
	const leftCard = () => document.querySelector('.pp-c-who[data-side="mine"]');
	// "Me" heads the list while someone else is on the left.
	const meRows = () => (me && !mine.player.is_me ? [{ pic: faceOf(me.avatar_path, me.display_name), name: 'Me', sub: me.display_name, value: me.id }] : []);
	const pickBox = TDCParts.addBox({
		id: 'pp-c-pick-input', label: 'Search for a player to compare', showLabel: false, placeholder: 'Compare someone else: search by name', none: NOBODY,
		first: meRows,
		find: async (term) => meRows().concat((await searchPlayers(term)).filter((p) => p.id !== them.player.player_id && p.id !== mine.player.player_id).map(found)),
		onPick: (id) => setLeft(id),
		onError: (e) => TDC.showSupabaseError(AREA, e, els.status)
	});
	pick.box.append(pickBox.el);

	function openPick(open) {
		pick.box.hidden = !open;
		leftCard().setAttribute('aria-expanded', String(open));
		if (!open) return;
		pickBox.reset();
		pickBox.input.focus();
	}

	// The player picked takes the left half; the page re-reads their profile.
	let leftRun = 0;
	async function setLeft(id) {
		const run = ++leftRun;
		openPick(false);
		const r = await TDC.busy(leftCard(), supabaseClient.rpc('tdc_player_profile', { p_player_id: id }), els.status);
		if (run !== leftRun || !check(r, 'profile')) return;
		mine = r.data;
		const left = views.find((v) => v.side === 'mine');
		left.p = mine;   // the same view, so its page stepper's listener follows
		left.part('page-matches').value = '1';
		const url = new URL(location.href);
		if (mine.player.is_me) url.searchParams.delete('vs'); else url.searchParams.set('vs', id);
		history.replaceState(null, '', url);
		shared = sharedSeasons();
		renderCompare(null);
		// The league stars read next: the dots stay on the card they come into (UV, 9 Dec)
		const sets = await TDC.busy(leftCard(), leagueSets(), els.status);
		if (run !== leftRun) return;
		for (const v of views) if (v.side) renderTeams(v, sets);
		renderShared(sets);
		sizeKeys();
	}

	els.cmpTab.addEventListener('click', (e) => {
		if (e.target.closest('.pp-c-who[data-side="mine"]')) openPick(pick.box.hidden);
	});
	els.cmpTab.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && !pick.box.hidden) { openPick(false); leftCard().focus(); return; }
		if ((e.key === 'Enter' || e.key === ' ') && e.target === leftCard()) { e.preventDefault(); openPick(pick.box.hidden); }
	});
	// A tap anywhere else closes it.
	document.addEventListener('pointerdown', (e) => {
		if (!pick.box.hidden && !e.target.closest('#pp-c-pick, .pp-c-who[data-side="mine"]')) openPick(false);
	});
	// ─── The feed (UV, 5 Nov) ───
	// Matches being played and results from the players you follow, from
	// tdc_my_feed. Every row opens its match to watch, or a league night's card.
	// Live while the page is open: each match being played is watched as the
	// fixtures page watches its night, and any change reads the feed again, with
	// the score fading (TDC.liveFade). A match that starts meanwhile is not
	// heard, so it appears on coming back to the page.
	const FEED_STEP = 10;
	let feedLimit = FEED_STEP;
	let feedChannel = null;
	let feedKey = '';
	let feedSet = new Set();
	let feedTimer = null;

	function feedRow(m) {
		// In its state's colour, as a match row (8 Dec, new-ui.md §10 PL2; ui-list
		// 19: no strip and no badge): yellow playing, green finished
		const state = m.finished ? 'complete' : 'in_progress';
		const row = node('a', 'pp-row is-' + state);
		row.href = matchHref({ team_match: m.team_match, match_id: m.id });
		row.title = STATE[state];
		const strip = node('span', 'pp-sr', STATE[state] + ':');
		let pic;
		if (m.team_match) {
			pic = node('span', 'team-pic pp-row-pic');
			pic.append(TDC.teamPic(m.team_picture));
		} else {
			pic = avatar(m.avatar_path, (m.players || [])[0], 'pp-row-pic');
		}
		const names = node('span', 'pp-row-names');
		const race = !m.finished && !m.team_match && m.win_condition === 'free_play' ? TDCMatchDef.WIN_CONDITION.free_play
			: !m.finished && !m.team_match && m.target ? (TDCMatchDef.WIN_CONDITION[m.win_condition] || m.win_condition) + ' ' + m.target
			: null;
		const line = [STATE[state], m.finished ? day(m.played_at) : null, race, m.competition].filter(Boolean).join(' · ');
		names.append(node('span', 'pp-row-name', m.home + ' v ' + m.away), node('span', 'muted pp-row-sub', line));
		if (m.team_match) {
			names.append(node('span', 'muted pp-row-sub', (m.players || []).join(', ') + (m.finished ? ' played' : ' playing')));
		}
		const score = node('span', 'pp-score', m.home_frames + '–' + m.away_frames);
		score.dataset.live = 'feed-' + m.id;
		row.append(strip, pic, names, score);
		return row;
	}

	async function loadFeed() {
		const { data, error } = await supabaseClient.rpc('tdc_my_feed', { p_limit: feedLimit });
		if (error) {
			el('pp-feed-section').hidden = false;
			TDC.showSupabaseError(AREA, error, el('pp-feed-note'));
			return false;
		}
		const section = el('pp-feed-section');
		section.hidden = !data.follows;
		const list = el('pp-feed');
		const snap = TDC.liveSnapshot(list);
		TDC.status(el('pp-feed-note'), data.follows && !data.rows.length ? 'Nothing from the players you follow yet.' : '', '');
		list.replaceChildren(...data.rows.map(feedRow));
		TDC.liveFade(list, snap);
		el('pp-feed-more').hidden = !data.more;
		watchFeed(data.rows.filter((m) => !m.finished).map((m) => m.id));
		return true;
	}

	function onFeedLive() {
		clearTimeout(feedTimer);
		feedTimer = setTimeout(loadFeed, 400);
	}

	function watchFeed(ids) {
		const key = ids.slice().sort().join(',');
		if (key === feedKey) return;
		stopFeed();
		feedKey = key;
		feedSet = new Set(ids);
		if (!ids.length) return;
		// As the fixtures page: a long filter may pass its length limit, so a
		// big list drops it and sorts on arrival.
		const filter = ids.length <= 20 ? { filter: 'id=in.(' + ids.join(',') + ')' } : {};
		feedChannel = supabaseClient
			.channel('feed')
			.on('postgres_changes', Object.assign({ event: 'UPDATE', schema: 'public', table: 'tbl_matches' }, filter), (payload) => {
				if (payload && payload.new && !feedSet.has(payload.new.id)) return;
				onFeedLive();
			})
			.subscribe((status) => {
				if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
					console.error('[' + AREA + '] live scores in the feed are not running (' + status + ').');
				}
			});
	}

	function stopFeed() {
		clearTimeout(feedTimer);
		feedKey = '';
		if (!feedChannel) return;
		supabaseClient.removeChannel(feedChannel);
		feedChannel = null;
	}

	el('pp-feed-more').addEventListener('click', (e) => {
		feedLimit += FEED_STEP;
		TDC.busy(e.currentTarget, loadFeed());
	});

	// Hidden, the socket is let go (ui.md: battery) and taken up again when
	// shown; the read covers the gap, and finds a match started meanwhile.
	document.addEventListener('visibilitychange', () => {
		if (playerId) return;
		if (document.visibilityState !== 'visible') { stopFeed(); return; }
		loadFeed();
	});
	window.addEventListener('online', () => { if (!playerId) loadFeed(); });

	// ─── Whom you follow (UV, 5 Nov) ───
	// Under the search: each player links to their profile, and the green tick
	// stops following them. The list is read again after each stop.
	function followingRow(p) {
		const row = node('div', 'pp-following-row');
		const link = node('a', 'pp-row');
		link.href = '/players/?p=' + encodeURIComponent(p.player_id);
		const names = node('span', 'pp-row-names');
		names.append(node('span', 'pp-row-name', p.display_name));
		if (p.full_name) {
			const full = node('span', 'muted pp-row-sub');
			full.append(TDC.fullName(p.full_name, p.surname));
			names.append(full);
		}
		link.append(avatar(p.avatar_path, p.display_name, 'pp-row-pic'), names);

		const label = 'Following ' + p.display_name + '. Tap to stop';
		const stop = node('button', 'pp-icon pp-icon-primary');
		stop.type = 'button';
		stop.dataset.stop = p.player_id;
		stop.dataset.name = p.display_name;
		stop.title = label;
		stop.setAttribute('aria-label', label);
		const face = node('span', 'tdc-ring');
		face.innerHTML = TDCRing.svg();
		stop.append(face);
		try {
			new TDCRing.RingStatus(face, { icons: ['tick'], labels: { tick: label, empty: label }, initial: 'tick' });
		} catch (err) {
			TDC.error(AREA, 'an icon could not be drawn: tick', err, els.followingNote);
		}
		row.append(link, stop);
		return row;
	}

	async function loadFollowing() {
		const { data, error } = await supabaseClient.rpc('tdc_my_follows');
		if (error) { TDC.showSupabaseError(AREA, error, els.followingNote); return false; }
		els.following.replaceChildren(...(data.length
			? data.map(followingRow)
			: [node('p', 'muted pp-following-empty', 'You are not following anybody yet. Find a player above, then tap Follow on their profile.')]));
		return true;
	}

	const stopWriter = TDC.writer({
		area: AREA,
		status: els.followingNote,
		reload: async () => (await Promise.all([loadFollowing(), loadFeed()])).every(Boolean)
	});
	els.following.addEventListener('click', (e) => {
		const b = e.target.closest('button[data-stop]');
		if (!b) return;
		const name = b.dataset.name;
		stopWriter.write('Stopping', () => supabaseClient.rpc('tdc_set_follow', {
			p_player_id: b.dataset.stop,
			p_follow: false
		}), () => 'You no longer follow ' + name + '.', { single: 'stop|' + b.dataset.stop, dots: b, leaves: true });
	});

	// The short link once they have a first name and surname, else the long one
	// (UV, 10 Nov). Your own page says why yours is long.
	function wireShare() {
		TDC.shareButton(el('pp-share'), 'player', playerId, {
			area: AREA,
			status: els.status,
			title: () => them.player.display_name + ' — The Dive Club',
			longUrl: location.origin + '/players/?p=' + encodeURIComponent(playerId)
		}).then((link) => {
			if (link && !link.code && them.player.is_me) el('pp-link-note').hidden = false;
		});
	}

	// ─── Start ───
	function check(r, what) {
		if (r.error) { TDC.showSupabaseError(AREA, r.error, els.status); return false; }
		if (!r.data || (what === 'profile' && (!r.data.player || !Array.isArray(r.data.matches)))) {
			TDC.error(AREA, 'the ' + what + ' came back in a shape this page does not know.', r.data, els.status);
			return false;
		}
		// Each match's state arrives with migration 20261105064410; without it
		// every list and count would be empty, so say so.
		if (what === 'profile' && r.data.matches.some((m) => !m.status)) {
			TDC.error(AREA, 'the matches came without their state. Push migration 20261105064410.', null, els.status);
			return false;
		}
		return true;
	}

	TDCLoader.hold((async () => {
		const session = await TDC.requireSession(AREA);
		if (!session) return;
		// ?me: your own profile, its id put in the address so a reload and Share are as ever
		const account = params.get('account');
		if (!playerId && params.has('me')) {
			const row = await TDC.getMyPlayer(AREA, session.user.id, els.status);
			if (!row) return;
			playerId = row.id;
		}
		if (params.has('me') || account !== null) {
			const url = new URL(location.href);
			url.searchParams.delete('me');
			url.searchParams.delete('account');
			if (playerId) url.searchParams.set('p', playerId);
			history.replaceState(null, '', url);
		}
		if (!playerId) {
			document.title = 'Players — The Dive Club';
			els.find.hidden = false;
			await Promise.all([loadFollowing(), loadFeed()]);
			return;
		}

		const theirs = await supabaseClient.rpc('tdc_player_profile', { p_player_id: playerId });
		if (!check(theirs, 'profile')) return;
		them = theirs.data;

		if (!them.player.is_me) {
			me = await TDC.getMyPlayer(AREA, session.user.id, els.status);
			if (!me) return;
			// The left half: you, or the player in &vs= (UV, 28 Nov).
			const vs = params.get('vs');
			const leftId = vs && vs !== playerId && vs !== me.id ? vs : me.id;
			if (leftId === me.id && vs) {
				const url = new URL(location.href);
				url.searchParams.delete('vs');
				history.replaceState(null, '', url);
			}
			const [mp, fw] = await Promise.all([
				supabaseClient.rpc('tdc_player_profile', { p_player_id: leftId }),
				supabaseClient.rpc('tdc_i_follow', { p_player_id: playerId })
			]);
			if (!check(mp, 'profile')) return;
			mine = mp.data;
			// Not through check(): false is a good answer here.
			if (fw.error) { TDC.showSupabaseError(AREA, fw.error, els.status); return; }
			iFollow = fw.data;
		}

		views = [view(els.profile, them)];
		if (mine) views.push(view(els.cmpTab, mine, 'mine'), view(els.cmpTab, them, 'them'));
		views.forEach(listenPages);

		renderHero();
		wireShare();
		renderProfile();
		shared = sharedSeasons();
		for (const v of views) renderTeams(v, null);
		if (mine) renderShared(null);
		showTab(params.get('tab'));
		els.body.hidden = false;
		fitName();   // measured once it is shown
		if (them.player.is_me) wakeIcons(); else drawFollow();
		if (them.player.is_me) {
			// What you can change, shown once (in-place-editing.md §2), and what is asked of you
			TDCParts.cueTaps([els.pic, els.names], 'profile');
			askOwn();
			// The old Account page's address lands here with a screen to open
			if (account !== null) openAccount(account && account !== 'menu' ? account : undefined, els.more);
		}
		const sets = await leagueSets();
		for (const v of views) renderTeams(v, sets);
		if (mine) renderShared(sets);
		sizeKeys();
	})(), 'The player');
})();

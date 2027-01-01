// A player's profile (/players/?p=<player id>, UV's combined design, 5 Nov).
//
// The hero (picture and names on the left, the rating on the right with how it
// moved in 30 days and its line; a tap on a photo shows it large; frames,
// matches, events and titles under it; Challenge, Follow, Share and More as ring
// icons), then one card: the star, Where you stand, and a switch of six tabs
// (UV, 18 Dec: "Go on your first screens on a phone"; the design canvas "Player
// profile: the stats upgrade"): Overview (Rating over time, Form and the year,
// Streaks, Moments), Break (Break split, How the break goes), Pressure (Win from
// here, Scorelines, Through the match), Opponents (Rivals, Beating better
// players), Events (Leagues, Tournaments, League nights, Matches) and Game (Games
// and formats, Where they play, Time at the table). The drawings past Overview's
// first ones are player-stats.js (UV, 18 Dec: "Add all the other visualizations
// you suggested for player profile to the appropriate places").
//
// Somebody else's profile has a switch, Compare (first, UV 20 Nov) or Profile.
// Since 18 Dec Compare is the same graphs, each drawn once with both players on
// it, the left player green and the right one cream (UV: "use a different color
// on the same graphs for compare to other player (no more separate graphs on each
// side)"). Its two people sit at the top as the page scrolls; a tap on the left
// one compares somebody else (UV, 28 Nov). Your own profile has no switch.
//
// Since 8 Dec (docs/design/new-ui.md §6; in-place-editing.md §2): its owner
// changes it in place: a tap on the picture opens the Picture card, on the
// names the Account card's Personal details (each kept on Save, the page then read again), the
// verified mark and More open the Account card (account-card.js). For anyone,
// the hero's empty space (and for others its names) opens the Details card.
// "Is this you?" and an earlier record are asked on the message pill under
// your own hero.
//
// Every number is counted here from what tdc_player_profile returns (frames
// are the only record): only finished matches and their finished frames. The
// match lists show every match in any state. A team night is the player's
// match too, won if their side won it (UV, 5 Nov). "Lags" is frames broken, as
// the standings count it. Two more reads (migration 20261218150000):
// tdc_player_field, everybody's star rates without names, for Where you stand;
// tdc_player_events, the tournaments a player played and their place, for
// Events, Titles and the trophies. And (migration 20261218170000)
// tdc_player_opponents, the star's counts of everybody they have met, for
// Beating better players.
//
// Challenge and More (on somebody else's) have nothing behind them yet (UV, 5
// Nov: shown, a tap says so).
//
// A deleted player's profile (B9; UV, 1 Jan 2027; tdc_player_profile's deleted):
// "Deleted player" and its matches, nothing else (renderDeleted).
//
// Needs: tdc.js, match-settings.js (TDCMatchDef), player-star.js,
// player-graphs.js, player-stats.js, and the shared parts: parts/common.js, card.js, squares.js,
// hint.js (parts.css).
//
// Almost every drawing answers a tap (UV, 19 Dec: "almost every visualization we
// show should be interactive"): a hint card over the mark says what it stands
// for, with the matches involved as rows (TDCHint; the rows are resultOf and
// tourRow here, given to the drawings through TDCPlayerGraphs.look).

(() => {
	const AREA = 'Player';
	const el = (id) => document.getElementById(id);
	const els = {
		status: el('pp-status'), body: el('pp-body'),
		pic: el('pp-pic'), verified: el('pp-verified'), name: el('pp-name'), full: el('pp-full'),
		hero: document.querySelector('.pp-hero'), names: document.querySelector('.pp-names'), more: el('pp-more'), msg: el('pp-msg'),
		actions: el('pp-actions'), views: el('pp-views'), rate: el('pp-rate'), numbers: el('pp-numbers'),
		cHead: el('pp-c-head'), star: el('pp-star'), stand: el('pp-stand'), standKey: el('pp-stand-key'),
		secs: el('pp-secs'), secsNote: el('pp-secs-note'),
		trend: el('pp-trend'), form: el('pp-form'), streak: el('pp-streak'), year: el('pp-year'), moments: el('pp-moments'),
		aboutSection: el('pp-about-section'), cAbout: el('pp-c-about'),
		teams: el('pp-teams'), matches: el('pp-matches'), page: el('pp-page-matches'),
		follow: el('pp-follow'), find: el('pp-find'), findBox: el('pp-find-box'),
		following: el('pp-following'), followingNote: el('pp-following-note'),
		streaks: el('pp-streaks'), split: el('pp-split'), goes: el('pp-goes'),
		from: el('pp-from'), scores: el('pp-scores'), through: el('pp-through'),
		rivals: el('pp-rivals'), beat: el('pp-beat'),
		tours: el('pp-tours'), nights: el('pp-nights'), places: el('pp-places'),
		games: el('pp-games'), lengths: el('pp-lengths'), clubs: el('pp-clubs'), homeaway: el('pp-homeaway'),
		time: el('pp-time'), timeTiles: el('pp-time-tiles')
	};
	TDCCard.area = AREA;

	const params = new URLSearchParams(location.search);
	// ?me (the old Account page's forward, and "your own profile" from anywhere):
	// your own id, found once signed in (Start)
	let playerId = params.get('p');
	let them = null;     // tdc_player_profile of the player shown
	let mine = null;     // and of the person looking, for Compare; or whoever was picked for the left (UV, 28 Nov)
	let me = null;       // the person looking (TDC.getMyPlayer), for the left card's "Me" row
	let iFollow = false; // tdc_i_follow: private to the person looking (UV, 5 Nov)
	let comparing = false;   // Compare shown, on somebody else's profile
	let field = null;        // tdc_player_field's spokes once read: everybody's rates, no names
	let fieldSecs = null;    // and the middle length of a live frame, in seconds
	const opponents = new Map();   // player id → (opponent id → their rating now), tdc_player_opponents
	const events = new Map();   // player id → tdc_player_events' tournaments, once read
	const champsOf = new Map(); // player id → (competition id → its championship, { id, name }), from the same read
	let sets = null;         // each league's star settings (leagueSets), once read

	// ─── Small helpers ───
	function node(tag, cls, text) {
		const n = document.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined && text !== null) n.textContent = text;
		return n;
	}
	// A player's picture (player-avatars) or their initials, at the size of its place (cls).
	const avatar = (path, name, cls) => TDCParts.face(path, name, { cls, lazy: true });
	const kindLabel = (m) => (m.kind === 'social' ? 'Social' : m.competition || (m.kind === 'league' ? 'League' : 'Tournament'));
	// A team night's scorecard is the match page too (/match/?m=, 7 Dec; the old /leagues/card/ forwards there)
	const matchHref = (m) => (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.match_id);
	// A league's page (/competition/?c=<season id>, 7 Dec; the old /leagues/season/ forwards there)
	const leagueHref = (seasonId) => '/competition/?c=' + encodeURIComponent(seasonId);
	const playerHref = (id) => '/players/?p=' + encodeURIComponent(id);
	const themName = () => (them ? them.player.display_name : 'them');
	// The left of Compare: you, or the player picked for it (UV, 28 Nov).
	const leftName = () => (mine && !mine.player.is_me ? mine.player.display_name : 'you');
	const byTime = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.frame_no - b.frame_no);

	// ─── Counting ───
	// The player's finished matches and their frames: the lists show every
	// state, but only a finished match is counted. Doubles is listed, never
	// counted in the singles numbers (UV, 19 Nov; migration 20261119124608).
	function counted(p) {
		const matches = p.matches.filter((m) => m.status === 'complete' && !m.doubles);
		const ids = new Set(matches.map((m) => m.match_id));
		return { matches, frames: p.frames.filter((f) => ids.has(f.match_id)) };
	}

	// The player star (UV, 19 Nov; docs/design/player-star.md): its standards and
	// spokes, TDCStar's defaults, all time.
	const STAR = TDCStar.defaults();
	const SPOKES = TDCStar.LEAGUE_SPOKES;
	const NEW_RATING = TDCStar.rating(TDCStar.count([], STAR.walkovers), STAR, SPOKES);

	// Who each graph draws (UV, 18 Dec): on Compare the left player green ("me")
	// and the right cream ("them"), each graph once; on Profile the player alone,
	// green if it is you and cream if not (UV, 20 Nov: the green is yours alone).
	const series = new WeakMap();   // a profile's rating day by day, counted once
	function side(p, tone) {
		const c = counted(p);
		if (!series.has(p)) series.set(p, TDCPlayerGraphs.ratingSeries(c.frames, STAR, SPOKES));
		return { p, tone, name: p.player.display_name, frames: c.frames, matches: c.matches, counts: TDCStar.count(c.frames, STAR.walkovers), points: series.get(p) };
	}
	const sides = () => (comparing && mine ? [side(mine, 'me'), side(them, 'them')] : [side(them, them.player.is_me ? 'me' : 'them')]);
	const ratingOf = (s) => TDCStar.rating(s.counts, STAR, SPOKES);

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
		// The names: yours open your Personal details (the Account card); anybody else's the Details card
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
		renderRate();
	}

	// ─── A deleted player (B9; UV, 1 Jan 2027) ───
	// "Deleted player" and its matches, nothing else: no picture, names, numbers, icons or
	// tabs. The real name stays only in match histories (a match's page, a draw).
	function renderDeleted() {
		document.title = 'Deleted player — The Dive Club';
		els.pic.replaceChildren(avatar(null, 'Deleted player', 'pp-pic-inner'));
		els.name.textContent = 'Deleted player';
		for (const e of [els.full, els.verified, els.rate, els.numbers, els.actions, els.views, els.cHead]) e.hidden = true;
		// The tabs' card shows the Matches section alone
		const keep = els.matches.closest('.pp-section');
		const hideBut = (box) => {
			for (const c of box.children) {
				if (c === keep) continue;
				if (c.contains(keep)) { c.hidden = false; hideBut(c); } else c.hidden = true;
			}
		};
		hideBut(document.querySelector('.pp-tabs'));
		renderMatches();
		els.body.hidden = false;
		fitName();
	}

	// The rating, on the hero's right (UV, 18 Dec; on the picture's rim until then):
	// the profiled player's, with how it moved in 30 days and its line.
	function renderRate() {
		const s = side(them, them.player.is_me ? 'me' : 'them');
		els.rate.replaceChildren(TDCPlayerGraphs.heroRate(s.points, ratingOf(s), s.tone));
		fitName();
	}

	// ─── Changed in place by its owner (8 Dec; in-place-editing.md §2) ───
	// After every write the profile is read again and the hero drawn from it.
	async function readAgain() {
		const r = await supabaseClient.rpc('tdc_player_profile', { p_player_id: playerId });
		if (r.error) throw r.error;
		if (!check(r, 'profile')) throw new Error('the profile came back in a shape this page does not know.');
		them = r.data;
		renderHero();
		renderAll();
		fitName();
		wakeIcons();
	}
	const ownWrite = TDCCard.writer(AREA, readAgain);
	// The picture (the shared picture screen): prepared in the browser, kept on
	// Save; tbl_players holds its path, as the old Account page wrote it.
	function openPicture() {
		const p = them.player;
		const { body, save } = TDCCard.playerPicture({ id: p.player_id, avatar_path: p.avatar_path, display_name: p.display_name }, {
			write: ownWrite, area: AREA,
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
	// The names, the surname and the nationality are kept on the Account card's Personal
	// details (account-card.js; UV, 12 Dec), which says when they changed
	window.addEventListener('tdc:details-changed', () => {
		if (!them || !them.player.is_me) return;
		readAgain().catch((e) => TDC.error(AREA, 'your details were saved, but the page could not be read again. Reload it.', e, els.status));
	});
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
			if (!them || them.player.deleted || !pressed(e)) return;
			if (them.player.is_me) openAccount('details', els.names); else openDetails();
		});
		els.verified.addEventListener(type, (e) => { if (them && them.player.is_me && pressed(e)) openAccount('id', els.verified); });
	}
	els.more.addEventListener('click', () => { if (them && them.player.is_me) openAccount(undefined, els.more); });
	// The hero's empty space: Details, for anybody
	els.hero.addEventListener('click', (e) => {
		if (!them || them.player.deleted || e.target.closest('button, a, [role="button"], .pp-pic-wrap, .pp-names, .mg-msg')) return;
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
				hint: (full ? full + ' · ' : '') + 'added ' + TDC.when.date(w.created_at) + '. Linking it brings its matches to your account.',
				buttons: [button('Link it', 'btn-primary', async () => {
					const { error } = await supabaseClient.rpc('tdc_claim_my_walk_in', { p_walk_in_player_id: w.player_id });
					if (error) { TDC.showSupabaseError(AREA, error, els.status); return; }
					location.reload();
				})]
			});
		} else TDCParts.message(els.msg, '');
	}

	// The display name in its place in the hero: wrapped between words, never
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

	// ─── Frames, matches, events and titles (UV, 18 Dec) ───
	// Four tiles under the hero, the four numbers a player is asked about. Frames
	// and matches won–lost (a team night's match is the team's, as everywhere on the
	// profile; drawn ones last, only when there are any); events, every league season
	// with a finished match and every tournament played; titles, tournaments won. On
	// Compare each tile has both players, each in their colour.
	function tally(s) {
		const fw = s.frames.filter((f) => f.won).length;
		let mw = 0, ml = 0, md = 0;
		for (const m of s.matches) {
			const a = Number(m.mine) || 0, b = Number(m.theirs) || 0;
			if (a > b) mw++; else if (a < b) ml++; else md++;
		}
		const tours = events.get(s.p.player.player_id);
		const seasons = new Set(s.matches.filter((m) => m.league_season_id).map((m) => m.league_season_id));
		return {
			frames: fw + '–' + (s.frames.length - fw),
			matches: mw + '–' + ml + (md ? '–' + md : ''),
			events: tours ? String(seasons.size + tours.length) : '–',
			titles: tours ? String(tours.filter((t) => t.place === 1).length) : '–'
		};
	}
	function renderNumbers() {
		const ss = sides();
		const tallies = ss.map(tally);
		els.numbers.replaceChildren(...['frames', 'matches', 'events', 'titles'].map((key) => TDCParts.tile({
			key, name: key, vals: ss.map((s, i) => ({ text: tallies[i][key], tone: s.tone })),
			label: ss.map((s, i) => (ss.length > 1 ? s.name + ': ' : '') + tallies[i][key]).join(', ') + ' ' + key + ': show the list',
			on: () => openList(key)
		})));
	}

	// ─── What a tile counts, as a list (UV, 18 Dec) ───
	// A tap on a tile opens a card listing what it counts, newest first, a month a
	// heading, a row a line or two: Frames a match a row with its frames as small
	// squares in the order played and the player's frames won–lost; Matches a row a
	// match, W, L or D in a square; Events the tournaments with the place, then the
	// league seasons with their matches won–lost; Titles the tournaments won. A row
	// opens its match or competition. On Compare a switch over the list chooses
	// whose, the page's player first (*Claude's*). Every row is what the tile counts.
	const LISTS = { frames: 'Frames', matches: 'Matches', events: 'Events', titles: 'Titles' };
	const ORDINAL = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
	const monthOf = (at) => new Date(at).toLocaleString('en-ZA', { month: 'long', year: 'numeric' });
	const dayOf = (at) => { const d = new Date(at); return d.getDate() + ' ' + d.toLocaleString('en-ZA', { month: 'short' }); };   // "1 Dec": en-ZA would write "01 Dec"
	// The rows under a month heading each, newest first; items carry their time as at
	function byMonth(items, draw) {
		const out = [];
		let month = null;
		for (const it of items.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))) {
			const m = monthOf(it.at);
			if (m !== month) { out.push(node('p', 'pp-lmonth', m)); month = m; }
			out.push(draw(it));
		}
		return out;
	}
	const result = (a, b) => (a > b ? 'won' : a < b ? 'lost' : 'level');
	// A match as a row: W, L or D, "vs Dan", what it was and the day, its frames as
	// squares, the score; a tournament: its name, the day, the place
	function resultOf(m, tone, frames) {
		const a = Number(m.mine) || 0, b = Number(m.theirs) || 0;
		return TDCParts.resultRow({ href: matchHref(m), mark: result(a, b), tone, name: 'vs ' + m.opponent, sub: kindLabel(m) + ' · ' + dayOf(m.played_at), end: TDCParts.scoreSaid(a, b), frames });
	}
	const tourRow = (t, tone) => TDCParts.resultRow({ href: leagueHref(t.competition_id),
		name: t.name, sub: 'Tournament · ' + dayOf(t.at), end: node('span', 'mg-rrow-end' + (t.place === 1 ? ' is-' + tone : ''), ORDINAL[t.place] || '') });
	TDCPlayerGraphs.look.match = resultOf;
	TDCPlayerGraphs.look.tour = tourRow;
	function listOf(key, s) {
		const tone = s.tone;
		if (key === 'frames' || key === 'matches') {
			const framesOf = new Map();
			for (const f of s.frames) { if (!framesOf.has(f.match_id)) framesOf.set(f.match_id, []); framesOf.get(f.match_id).push(f); }
			const items = s.matches
				.map((m) => ({ m, at: m.played_at, frames: (framesOf.get(m.match_id) || []).sort((a, b) => a.frame_no - b.frame_no) }))
				.filter((x) => key === 'matches' || x.frames.length);
			const won = key === 'frames' ? s.frames.filter((f) => f.won).length : items.filter((x) => (Number(x.m.mine) || 0) > (Number(x.m.theirs) || 0)).length;
			const lost = key === 'frames' ? s.frames.length - won : items.filter((x) => (Number(x.m.mine) || 0) < (Number(x.m.theirs) || 0)).length;
			const head = node('p', 'pp-lhead');
			head.append(node('span', 'is-' + tone, won + ' won'), document.createTextNode(' · ' + lost + ' lost'),
				document.createTextNode(key === 'frames' ? ' · in ' + items.length + (items.length === 1 ? ' match' : ' matches') : (items.length - won - lost ? ' · ' + (items.length - won - lost) + ' drawn' : '')));
			const rows = byMonth(items, (x) => {
				const sub = kindLabel(x.m) + ' · ' + dayOf(x.at);
				if (key === 'matches') {
					const a = Number(x.m.mine) || 0, b = Number(x.m.theirs) || 0;
					return TDCParts.resultRow({ href: matchHref(x.m), mark: result(a, b), tone, name: 'vs ' + x.m.opponent, sub, end: TDCParts.scoreSaid(a, b) });
				}
				const fw = x.frames.filter((f) => f.won).length;
				return TDCParts.resultRow({ href: matchHref(x.m), tone, name: 'vs ' + x.m.opponent, sub, end: TDCParts.scoreSaid(fw, x.frames.length - fw), frames: x.frames });
			});
			return items.length ? [head, ...rows] : [node('p', 'muted pp-empty', key === 'frames' ? 'No finished frames yet.' : 'No finished matches yet.')];
		}
		const tours = events.get(s.p.player.player_id);
		if (!tours) return [node('p', 'muted pp-empty', 'The events could not be read.')];
		const tourRows = (list) => byMonth(list.map((t) => ({ t, at: t.at })), (x) => tourRow(x.t, tone));
		if (key === 'titles') {
			const won = tours.filter((t) => t.place === 1);
			return won.length ? tourRows(won) : [node('p', 'muted pp-empty', 'No titles yet.')];
		}
		// A league season: its matches won–lost, as the Matches tile counts them
		const seasons = new Map();
		for (const m of s.matches) {
			if (!m.league_season_id) continue;
			const x = seasons.get(m.league_season_id) || { id: m.league_season_id, name: m.competition || 'League', at: m.played_at, w: 0, l: 0 };
			const a = Number(m.mine) || 0, b = Number(m.theirs) || 0;
			if (a > b) x.w++; else if (a < b) x.l++;
			if (m.played_at > x.at) x.at = m.played_at;
			seasons.set(m.league_season_id, x);
		}
		const seasonRow = (x) => TDCParts.resultRow({ href: leagueHref(x.id), name: x.name, sub: 'League · last played ' + dayOf(x.at), end: x.w + '–' + x.l });
		// Championships first (UV, 19 Dec): a grey card each, its events' rows newest first, left out below
		const champ = champsOf.get(s.p.player.player_id) || new Map();
		const { cards, rest } = TDCParts.championshipCards([...tours.map((t) => ({ t, at: t.at, id: t.competition_id })), ...[...seasons.values()].map((x) => ({ x, at: x.at, id: x.id }))], {
			of: (it) => champ.get(it.id) || null,
			day: (it) => it.at,
			draw: (rows) => rows.map((it) => (it.t ? tourRow(it.t, tone) : seasonRow(it.x)))
		});
		const toursLeft = rest.filter((it) => it.t).map((it) => it.t), seasonsLeft = rest.filter((it) => it.x).map((it) => it.x);
		const out = [];
		if (cards.length) out.push(node('p', 'pp-lgroup', 'Championships'), ...cards);
		if (toursLeft.length) out.push(node('p', 'pp-lgroup', 'Tournaments'), ...tourRows(toursLeft));
		if (seasonsLeft.length) out.push(node('p', 'pp-lgroup', 'Leagues'), ...byMonth(seasonsLeft, seasonRow));
		return out.length ? out : [node('p', 'muted pp-empty', 'No events yet.')];
	}
	function openList(key) {
		const ss = sides();
		const body = node('div', 'pp-lcard');
		const list = node('div', 'pp-list-rows');
		// On Compare the page's player first, then the left one
		const order = ss.length > 1 ? [ss[1], ss[0]] : ss;
		const show = (tone) => list.replaceChildren(...listOf(key, order.find((s) => s.tone === tone)));
		if (order.length > 1) {
			const pick = TDCParts.stops({ stops: order.map((s) => ({ key: s.tone, name: s.name, icon: s.tone === 'me' ? 'user' : 'smile' })), value: order[0].tone, label: 'Whose', onChange: show });
			body.append(pick.el);
		}
		body.append(list);
		show(order[0].tone);
		TDCCard.open(LISTS[key], body, null);
	}

	// ─── The star ───
	// Somebody else's star is cream, not green (UV, 20 Nov). On Compare one star for
	// both: the left player green, the other cream, each with their adjusted star
	// dotted in their own colour (UV, 20 Nov; actual and adjusted swapped 21 Nov).
	function renderStar() {
		const ss = sides();
		const { svg } = ss.length > 1
			? TDCStar.draw('Star comparing ' + leftName() + ' and ' + themName(), [
				{ counts: ss[0].counts, cls: 'star-a', adjusted: true },
				{ counts: ss[1].counts, dashed: true, adjusted: true }
			], STAR, SPOKES, { stats: true })
			: TDCStar.draw('Star for ' + ss[0].name, [{ counts: ss[0].counts, adjusted: true, cls: ss[0].tone === 'me' ? '' : 'star-cream' }], STAR, SPOKES, { stats: true });
		// A spoke's label says its counts: what they did, steadied, and the standard
		for (const sp of SPOKES) {
			const label = svg.querySelector(`[data-spoke="${sp.key}"]`);
			if (!label) continue;
			TDCHint.on(label, () => ({
				head: sp.label,
				lines: [
					[{ text: sp.help, tone: 'muted' }],
					...ss.map((s) => {
						const v = TDCStar.spoke(s.counts, sp, STAR);
						return [...TDCPlayerGraphs.who(s, ss), v ? { text: Math.round(v.raw * 100) + '%', tone: s.tone } : { text: 'no data', tone: 'muted' },
							v ? ', ' + v.n + ' of ' + v.d + ' · steadied ' + Math.round(v.shown * 100) + '%' : ''];
					}),
					'The standard: ' + STAR.std[sp.key] + '%'
				]
			}), sp.label);
		}
		els.star.replaceChildren(svg);
	}

	// ─── Where you stand (UV, 18 Dec) ───
	// The star's five numbers among every player's with 20 chances or more on a
	// spoke (tdc_player_field): the player's own rate, not the steadied one, as the
	// field's are.
	function renderStand() {
		const n = field && field.win ? field.win.length : 0;
		els.standKey.textContent = field
			? 'Among ' + n + ' player' + (n === 1 ? '' : 's') + ' with 20 frames or more · grey: the middle half · yellow: the middle player · ▾ the standard'
			: '';
		els.stand.replaceChildren(TDCPlayerGraphs.stand(sides(), field, STAR, SPOKES));
	}

	// ─── Rating over time (UV, 18 Dec) ───
	// Each player's rating day by day, a ring for every tournament and a trophy for
	// every title (tdc_player_events).
	function renderTrend() {
		const ss = sides();
		if (!ss.some((s) => s.points.length)) { el('pp-trend-key').textContent = ''; els.trend.replaceChildren(node('p', 'muted pp-empty', 'No finished frames yet.')); return; }
		const marks = ss.flatMap((s) => (events.get(s.p.player.player_id) || []).map((t) => ({ t: new Date(t.at).getTime(), title: t.place === 1, tone: s.tone, ev: t })));
		els.trend.replaceChildren(TDCPlayerGraphs.trend(ss, marks, NEW_RATING));
		el('pp-trend-key').textContent = 'Dashed: where a new player starts, ' + NEW_RATING.toFixed(2) + ' · a ring: a tournament · a trophy: a title · tap a day';
	}

	// ─── Form ───
	// Their last 10 finished matches, newest right (UV, 19 Dec: "Let form show
	// matches rather than frames"), a row of squares: won filled in the player's
	// colour, lost grey, drawn outlined. A team night is the team's result, as
	// everywhere on the profile. A tap on a square shows the match in a hint card,
	// its frames as squares. On Compare each player's row is under the other's.
	const byPlayed = (a, b) => (a.played_at < b.played_at ? -1 : a.played_at > b.played_at ? 1 : 0);
	const FORM_SQUARE = { won: 'in', lost: 'off', level: 'free' };
	const FORM_WORD = { won: 'Won', lost: 'Lost', level: 'Drew' };
	function formRow(s, named) {
		const last = s.matches.slice().sort(byPlayed).slice(-10);
		const wrap = node('div', 'pp-form-row is-' + s.tone);
		if (!last.length) { wrap.append(node('span', 'muted', (named ? s.name + ': ' : '') + 'No finished matches yet.')); return wrap; }
		const res = (m) => result(Number(m.mine) || 0, Number(m.theirs) || 0);
		const won = last.filter((m) => res(m) === 'won').length;
		const row = TDCSquares.meter({ squares: last.map((m) => FORM_SQUARE[res(m)]), said: (named ? s.name + ': ' : '') + won + ' of the last ' + last.length + ' matches won' });
		[...row.querySelectorAll('.mg-sq-box')].forEach((sq, i) => {
			const m = last[i], r = res(m);
			const frames = s.frames.filter((f) => f.match_id === m.match_id).sort((a, b) => a.frame_no - b.frame_no);
			const said = FORM_WORD[r] + ' ' + (Number(m.mine) || 0) + ' : ' + (Number(m.theirs) || 0) + ' vs ' + m.opponent;
			TDCHint.on(sq, () => ({
				head: TDCPlayerGraphs.dayWords(m.played_at),
				lines: [[...TDCPlayerGraphs.who(s, named ? [s, s] : [s]), { text: FORM_WORD[r], tone: r === 'lost' ? 'muted' : s.tone }, ' ' + (Number(m.mine) || 0) + ' : ' + (Number(m.theirs) || 0) + ' · ' + kindLabel(m)]],
				rows: [resultOf(m, s.tone, frames)]
			}), said);
		});
		wrap.append(row);
		return wrap;
	}
	function renderForm() {
		const ss = sides();
		els.form.replaceChildren(...ss.map((s) => formRow(s, ss.length > 1)));
	}

	// Frames won since the last one lost, over every finished frame; null with none.
	function streakOf(s) {
		const all = s.frames.slice().sort(byTime);
		if (!all.length) return null;
		let run = 0;
		for (let i = all.length - 1; i >= 0 && all[i].won; i--) run++;
		return run;
	}
	// The streak (UV, 20 Nov): frames won since the last one lost, 0 when the latest
	// was lost. On Compare one row (UV, 28 Nov): "Streak" in the middle, each number
	// on its player's side, "–" for a player with no frames; gone when neither has any.
	function renderStreak() {
		const ss = sides();
		const runs = ss.map(streakOf);
		els.streak.classList.toggle('pp-c-streak', ss.length > 1);
		if (ss.length > 1) {
			const num = (n, s) => node('b', n === null ? 'muted' : 'is-' + s.tone, n === null ? '–' : String(n));
			els.streak.replaceChildren(...(runs.every((n) => n === null) ? [] : [num(runs[0], ss[0]), node('span', 'muted', 'Streak'), num(runs[1], ss[1])]));
			return;
		}
		els.streak.replaceChildren(...(runs[0] === null ? [] : [node('span', 'muted', 'Streak: '), node('b', runs[0] ? 'is-' + ss[0].tone : null, String(runs[0]))]));
	}

	// The year (UV, 18 Dec): every night of the last 26 weeks, as it went.
	function renderYear() {
		els.year.replaceChildren(TDCPlayerGraphs.year(sides()));
	}

	// ─── The rest of the sections (UV, 18 Dec; player-stats.js) ───
	// Each drawing for whoever the graphs show, or what it is waiting for.
	const empty = (words) => node('p', 'muted pp-empty', words);
	const put = (box, drawn, words) => box.replaceChildren(drawn || empty(words));
	const NO_FRAMES = 'No finished frames yet.';
	// A tile's numbers, a player each: the share won, "–" with nothing to count
	const shares = (vals, ss) => vals.map((v, k) => ({ text: v.n ? Math.round(100 * v.won / v.n) + '%' : '–', tone: ss[k].tone }));

	function renderStreaks() {
		put(els.streaks, TDCPlayerStats.streaks(sides()), NO_FRAMES);
	}
	function renderBreak() {
		const ss = sides();
		put(els.split, TDCPlayerStats.breakSplit(ss, field, STAR), 'No frames with who broke recorded yet.');
		put(els.goes, TDCPlayerStats.breakGoes(ss), 'No breaks with how they went recorded yet: a league scorecard records who broke, not how it went.');
	}
	// Pressure: the race drawn is the one the player (or the two) play most.
	function renderPressure() {
		const ss = sides();
		const race = TDCPlayerStats.raceOf(ss);
		el('pp-from-key').textContent = race ? 'Race to ' + race + ', the race played most · each square: the matches won from that score, %' : '';
		put(els.from, TDCPlayerStats.winFrom(ss, race), race ? 'No race to ' + race + ' played frame by frame yet.' : 'No races played yet.');
		el('pp-scores-key').textContent = race ? 'Race to ' + race + ' · wins above the line, losses below' : '';
		put(els.scores, TDCPlayerStats.scorelines(ss, race), race ? 'No finished race to ' + race + ' yet.' : 'No races played yet.');
		put(els.through, TDCPlayerStats.through(ss), 'Not enough frames yet: a frame number is drawn once 5 frames have been played at it.');
	}
	// Opponents. A rival's row opens head to head: their profile on Compare with
	// this player on the left (&vs=), or with you when it is your own profile.
	function renderOpponents() {
		const ss = sides();
		const solo = ss.length === 1;
		el('pp-rivals-key').textContent = solo
			? 'The people played most · frames lost to the left, won to the right · a row opens head to head'
			: 'The opponents both have played most · frames lost to the left, won to the right';
		const own = ss[0].p.player.player_id;
		const h2h = (id) => (!solo || ss[0].p.player.is_me || (me && id === me.id) ? playerHref(id) : playerHref(id) + '&vs=' + encodeURIComponent(own));
		put(els.rivals, TDCPlayerStats.rivals(ss, h2h), solo ? 'No opponents yet.' : 'No opponent both have played yet.');
		put(els.beat, TDCPlayerStats.beatBetter(ss, (s) => opponents.get(s.p.player.player_id), ratingOf), 'No opponent with 3 frames or more yet.');
	}
	// Events past the leagues: tournaments, league nights and the places in the order.
	function renderEventsMore() {
		const ss = sides();
		put(els.tours, TDCPlayerStats.tournaments(ss, (s) => events.get(s.p.player.player_id)), 'No tournament with a place yet.');
		put(els.nights, TDCPlayerStats.leagueNights(ss), 'No finished league nights yet.');
		const rows = TDCPlayerStats.places(ss);
		el('pp-places-key').hidden = !rows.length;
		els.places.replaceChildren(...rows.map((r) => TDCParts.tile({ name: 'position ' + r.place, vals: shares(r.vals, ss),
			label: 'Position ' + r.place + ': ' + r.vals.map((v, k) => (ss.length === 1 ? '' : ss[k].name + ' ') + v.won + ' of ' + v.n + ' frames won').join(', ') })));
	}
	function renderGame() {
		const ss = sides();
		const label = (d) => TDCMatchDef.DISCIPLINE[d] || d;
		put(els.games, TDCPlayerStats.games(ss, label, STAR.std.win, STAR.solid), NO_FRAMES);
		const len = TDCPlayerStats.lengths(ss);
		el('pp-lengths-key').hidden = !len;
		els.lengths.replaceChildren(...(len ? [len] : []));
		put(els.clubs, TDCPlayerStats.clubs(ss), 'No frames at a club yet.');
		const ha = TDCPlayerStats.homeAway(ss);
		el('pp-homeaway-key').hidden = !ha;
		els.homeaway.replaceChildren(...(ha || []).map((r) => TDCParts.tile({ name: r.name, vals: shares(r.vals, ss) })));
		put(els.time, TDCPlayerStats.tableTime(ss, fieldSecs), 'No frames scored live yet: only those have a length.');
		const facts = TDCPlayerStats.timeFacts(ss);
		els.timeTiles.replaceChildren(...(facts.some((f) => f.n || f.late.n) ? [
			TDCParts.tile({ name: 'frames timed', vals: facts.map((f, k) => ({ text: String(f.n), tone: ss[k].tone })) }),
			TDCParts.tile({ name: 'middle length', vals: facts.map((f, k) => ({ text: f.mid === null ? '–' : f.mid.toFixed(1) + ' min', tone: ss[k].tone })) }),
			TDCParts.tile({ name: 'after 22:00', vals: shares(facts.map((f) => f.late), ss) })
		] : []));
	}

	// ─── Moments (UV, 18 Dec) ───
	// What a player wants to show somebody, a tile each: break & finishes, golden
	// breaks, titles, the best run of frames, the biggest comeback (from two frames
	// down or more, in a match of their own: a team night's result is the team's) and
	// the biggest win. Each with when, and against whom.
	const when = (at) => TDC.when.near(at, { time: false });
	function momentsOf(s) {
		const real = s.frames.filter((f) => !f.entered);
		const last = (list) => list.slice().sort(byTime).pop();
		const vs = (f) => (f && f.opponent ? ' · vs ' + f.opponent : '');
		const bf = real.filter((f) => f.won && f.broke && f.result_event === 'break_and_finish');
		const gb = real.filter((f) => f.won && f.result_event === 'golden_break');
		const titles = (events.get(s.p.player.player_id) || []).filter((t) => t.place === 1);
		let best = 0, run = [], bestRun = [];
		for (const f of s.frames.slice().sort(byTime)) {
			if (f.won) { run.push(f); if (run.length > best) { best = run.length; bestRun = run.slice(); } } else run = [];
		}
		const bestEnd = bestRun[bestRun.length - 1];
		const ids = (list) => [...new Set(list.map((f) => f.match_id))];
		// The furthest behind they came back from, in a match they won
		let back = null, big = null;
		const own = s.matches.filter((m) => !m.team_match && (Number(m.mine) || 0) > (Number(m.theirs) || 0));
		for (const m of own) {
			const margin = m.mine - m.theirs;
			if (!big || margin > big.margin || (margin === big.margin && m.played_at > big.m.played_at)) big = { m, margin };
			const fs = real.filter((f) => f.match_id === m.match_id).sort((a, b) => a.frame_no - b.frame_no);
			let a = 0, b = 0, worst = null;
			for (const f of fs) {
				if (f.won) a++; else b++;
				if (b - a >= 2 && (!worst || b - a > worst.b - worst.a)) worst = { a, b };
			}
			if (worst && (!back || worst.b - worst.a > back.b - back.a)) back = { ...worst, m };
		}
		const opp = (m) => (m.opponent ? ' · vs ' + m.opponent : '');
		return [
			{ name: 'Break & finish', value: bf.length ? '×' + bf.length : null, line: bf.length ? 'latest ' + when(last(bf).at) + vs(last(bf)) : '', ids: ids(bf) },
			{ name: 'Golden break', value: gb.length ? '×' + gb.length : null, line: gb.length ? 'latest ' + when(last(gb).at) + vs(last(gb)) : '', ids: ids(gb) },
			{ name: 'Titles', value: titles.length ? '×' + titles.length : null, line: titles.length ? titles[0].name : '', tours: titles },
			{ name: 'Best run', value: best ? String(best) : null, line: best ? 'frames won, to ' + when(bestEnd.at) : '', ids: ids(bestRun) },
			{ name: 'Comeback', value: back ? back.a + '–' + back.b + ' → ' + back.m.mine + '–' + back.m.theirs : null, line: back ? when(back.m.played_at) + opp(back.m) : '', ids: back ? [back.m.match_id] : [] },
			{ name: 'Biggest win', value: big ? big.m.mine + '–' + big.m.theirs : null, line: big ? when(big.m.played_at) + opp(big.m) : '', ids: big ? [big.m.match_id] : [] }
		];
	}
	function renderMoments() {
		const ss = sides();
		const all = ss.map(momentsOf);
		els.moments.replaceChildren(...all[0].map((tile, i) => {
			const box = node('div', 'pp-moment');
			box.append(node('span', 'pp-moment-name', tile.name));
			ss.forEach((s, k) => {
				const t = all[k][i];
				box.append(node('span', 'pp-moment-val ' + (t.value ? 'is-' + s.tone : 'muted'), t.value || '–'));
			});
			// When and against whom: on Profile, or the line of the one player who has it
			const lines = all.map((x) => x[i].line);
			if (ss.length === 1) box.append(node('span', 'pp-moment-line', lines[0] || 'not yet'));
			// A tap shows the matches (or the titles) the tile counts
			if (ss.some((s, k) => all[k][i].value)) {
				TDCHint.on(box, () => ({
					head: tile.name,
					lines: ss.map((s, k) => { const t = all[k][i]; return [...TDCPlayerGraphs.who(s, ss), t.value ? { text: t.value, tone: s.tone } : { text: 'not yet', tone: 'muted' }, t.value && t.line ? ' · ' + t.line : '']; }),
					rows: ss.flatMap((s, k) => { const t = all[k][i]; return t.tours ? t.tours.map((x) => tourRow(x, s.tone)) : TDCPlayerGraphs.matchRows(s, t.ids || []); })
				}), tile.name);
			}
			return box;
		}));
	}

	// ─── Compare's About (UV, 5 Nov) ───
	// About as label and value pairs: the Details card's facts (openDetails), and
	// on Compare one table, the left player's on the left, theirs on the right, the
	// headings in the middle, every cell centred.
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
		add('Member since', document.createTextNode(TDC.when.month(p.player.since)));
		return rows;
	}
	function renderAbout() {
		els.aboutSection.hidden = !(comparing && mine);
		if (els.aboutSection.hidden) return;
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

	// ─── Leagues ───
	// Each league's star (UV, 19 Nov): its starting frames come from the league's
	// own schedule, so they are read once per team and season, for both players of
	// Compare. Keyed season + team; a team with none read has no entry.
	async function leagueSets() {
		const teams = them.teams.concat(mine ? mine.teams : []).filter((t) => t.team_id);
		const got = {};
		await Promise.all(teams.map(async (t) => {
			const key = t.league_season_id + t.team_id;
			if (got[key]) return;
			const r = await TDCStar.leagueSettings(supabaseClient, t.league_season_id, t.team_id, !isSingles(t));
			if (r.error) { TDC.showSupabaseError(AREA, r.error, els.status); return; }
			got[key] = { set: r.set, scheduled: r.scheduled, avg: r.avg };
		}));
		return got;
	}

	// The key under the Leagues heading (UV, 21 Nov): the grey standard and the
	// yellow league average, once for every league star below it, in the size the
	// star's own labels are drawn at (11 in the picture, scaled with it). Shown only
	// when a labelled star is on screen there; measured again on a resize and a tab.
	function sizeKeys() {
		for (const key of document.querySelectorAll('.star-key')) {
			const tab = key.closest('#pp-sec-events');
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

	// The leagues both players are in (UV, 20 Nov): on Compare each is one card with
	// one star for both. Both need a team, as the star is read by team.
	function sharedSeasons() {
		if (!(comparing && mine)) return new Set();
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

	// A league as a small banner (8 Dec, new-ui.md §10 PL6): its shield, its name in
	// the display face, the team and the role under it (none for a team of one), the
	// season and venues, the star at its end in its player's colour; the edge green
	// while they play in it, grey while away. It opens the league. whose: on Compare,
	// the player's name first, in their colour, as each league is one player's.
	function teamBanner(t, s, whose) {
		const solo = teamOfOne(t, s.p.player);
		let star = null;
		const got = sets && t.team_id ? sets[t.league_season_id + t.team_id] : null;
		if (got) {
			const certain = TDCStar.leagueSolid(s.p, t.league_season_id, got.scheduled);
			const counts = TDCStar.count(TDCStar.leagueFrames(s.p, t.league_season_id), got.set.walkovers);
			const { svg } = TDCStar.draw('Star for ' + s.name + ' in ' + t.league_name, [{ counts, certain, avg: got.avg, cls: s.tone === 'me' ? '' : 'star-cream' }], got.set, TDCStar.LEAGUE_SPOKES);
			star = node('span', 'pp-team-star');
			star.append(svg);
		}
		const pic = node('span', 'pp-lg-pic');
		pic.append(TDC.leaguePic(t.league_picture));
		return TDCParts.smallBanner({
			href: leagueHref(t.league_season_id), pic, name: t.league_name, cls: 'pp-team',
			// No team line in a singles league (UV, 21 Nov): a team of one has no name of its own
			lines: [whose ? node('span', 'pp-whose is-' + s.tone, s.name) : null,
				solo ? null : t.team_id ? named('team', t.team_picture, node('span', 'pp-team-name', t.team_name || 'No team yet')) : node('span', 'pp-team-name', 'No team yet'),
				solo ? null : (t.is_captain ? 'Captain' : 'Player'), seasonSub(t)],
			state: t.status === 'inactive' ? 'off' : 'in', said: t.status === 'inactive' ? 'Away' : 'Playing', end: star, mark: t.sanctioned && TDCSanctioned.mark('league')
		});
	}

	// One small banner for a league both players are in, with one star: the left
	// player the green shape, the other the solid cream line (UV, 20 Nov), the league's
	// average yellow and UV's standards the grey pentagon. Each player's team a line,
	// the left player's first; none in a singles league.
	function sharedBanner(sid) {
		const m = mine.teams.find((t) => t.league_season_id === sid);
		const t = them.teams.find((x) => x.league_season_id === sid);
		const lines = [];
		for (const [x, cls, who] of [[m, 'pp-shared-me', mine.player], [t, 'pp-shared-them', them.player]]) {
			if (teamOfOne(x, who)) continue;   // no team line in a singles league (UV, 21 Nov)
			const line = node('span', 'pp-shared-side ' + cls);
			line.append(x.team_id ? named('team', x.team_picture, node('span', 'pp-team-name', x.team_name || 'No team yet'))
				: node('span', 'pp-team-name', 'No team yet'), node('span', 'pp-team-role', x.is_captain ? ' · Captain' : ' · Player'));
			lines.push(line);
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
			lines: [...lines, seasonSub(t)], state: 'in', said: 'Both playing', end: star, mark: t.sanctioned && TDCSanctioned.mark('league')
		});
	}

	// Leagues: on Profile the player's; on Compare one list, the leagues both play in
	// first, then the right player's, then the left player's.
	function renderTeams() {
		const ss = sides();
		const shared = sharedSeasons();
		const list = [...shared].map(sharedBanner);
		for (const s of ss.slice().reverse()) {
			for (const t of s.p.teams) if (!shared.has(t.league_season_id)) list.push(teamBanner(t, s, ss.length > 1));
		}
		els.teams.replaceChildren(...(list.length ? list : [node('p', 'muted pp-empty', 'Not in a league yet.')]));
		sizeKeys();
	}

	// A league card's grey line: the season, then the venues each with their picture
	// (UV, 24 Nov; TDC.venueTags: the card is a link).
	function seasonSub(t) {
		const sub = node('span', 'muted pp-team-sub');
		const parts = [t.season_name, (t.venues || []).length ? TDC.venueTags(t.venues) : null].filter(Boolean);
		parts.forEach((p, i) => { if (i) sub.append(' · '); sub.append(p); });
		return sub;
	}

	// ─── Matches ───
	// A match's state, as the league fixtures' strip names it (UV, 5 Nov)
	const STATE = { scheduled: 'Not started', in_progress: 'Playing', complete: 'Finished', abandoned: 'Abandoned' };

	// The site's one match row (TDCParts.matchRow): its name in its state's
	// colour (ui-list 19), the state in words read out.
	function matchRow(m) {
		return TDCParts.matchRow({
			href: matchHref(m), state: m.status, said: STATE[m.status] || m.status,
			pic: TDCParts.matchPic({ picture: m.team_match ? m.opponent_team_picture : m.opponent_avatar, name: m.opponent, player_id: m.opponent_player_id, team: m.team_match }),
			// Doubles (20261119124608): "with Bob vs Carol & Dan".
			name: (m.doubles && m.partner ? 'with ' + m.partner + ' ' : '') + 'vs ' + m.opponent,
			// The league or tournament, the date (put back 20 Nov, UV), the venues each
			// with their picture (UV, 24 Nov; TDC.venueTags: the row is a link)
			lines: [kindLabel(m), TDC.when.near(m.played_at), (m.venues || []).length ? TDC.venueTags(m.venues) : null],
			// The score once a frame is in.
			score: m.status !== 'complete' && !m.mine && !m.theirs ? null : { mine: m.mine, theirs: m.theirs }
		});
	}

	// Matches, one list a page at a time (UV, 20 Nov), 3 a page, its page number
	// the stepper above it, and a stop for each kind: All Matches, Leagues,
	// Tournaments and Singles. *Claude's reading, for UV to judge:* Singles is the
	// social matches between two people (not a doubles match, which only All lists).
	// The profiled player's matches, on Compare too (18 Dec: a list, not a graph).
	const MATCH_FILTERS = {
		all: { of: (ms) => ms, none: 'No matches yet.' },
		league: { of: (ms) => ms.filter((m) => m.kind === 'league'), none: 'No league matches yet.' },
		tournament: { of: (ms) => ms.filter((m) => m.kind === 'tournament'), none: 'No tournament matches yet.' },
		singles: { of: (ms) => ms.filter((m) => m.kind === 'social' && !m.doubles), none: 'No singles matches yet.' }
	};
	const PER_PAGE = 3;   // 5 until 20 Nov (UV: only 3 a page)
	let matchFilter = 'all';
	function renderMatches() {
		const f = MATCH_FILTERS[matchFilter], page = els.page;
		const list = f.of(them.matches);
		const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
		page.max = String(pages);
		page.disabled = pages < 2;
		const at = Math.min(pages, Math.max(1, Math.round(page.valueAsNumber) || 1));
		if (page.valueAsNumber !== at) page.value = String(at);
		const shown = list.slice((at - 1) * PER_PAGE, at * PER_PAGE);
		els.matches.replaceChildren(...(shown.length ? shown.map(matchRow) : [node('p', 'muted pp-empty', f.none)]));
	}
	els.page.addEventListener('change', () => { if (them) renderMatches(); });

	// ─── Compare's heads ───
	// Each player's picture and names, the match stage's way (match.css
	// .mv-person): the left mirrored, so both pictures face the line; green on the
	// left, cream on the right, the colours of every graph under them. Each picture
	// wears the player's rating (UV, 28 Nov). The left card is a button that opens
	// the search for another player (UV, 28 Nov), so its picture does not open a
	// profile; the right card's still does.
	function renderCompareHeads() {
		for (const [key, p] of [['mine', mine], ['them', them]]) {
			const who = document.querySelector(`.pp-c-who[data-side="${key}"]`);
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
			wrap.append(key === 'them' ? TDC.profilePic(pic, p.player.player_id) : pic, ratingBadge(p, 'pp-c-rating'));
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
		const r = TDCStar.rating(TDCStar.count(counted(p).frames, STAR.walkovers), STAR, SPOKES).toFixed(2);
		const b = node('span', cls, r);
		b.title = 'Rating, out of 10, from the star';
		b.setAttribute('aria-label', 'Rating ' + r + ' out of 10');
		return b;
	}

	// ─── Everything under the hero, drawn for whoever the graphs show ───
	function renderAll() {
		TDCHint.close();
		els.cHead.hidden = !(comparing && mine);
		if (comparing && mine) renderCompareHeads();
		renderNumbers();
		renderStar();
		renderStand();
		renderTrend();
		renderForm();
		renderStreak();
		renderYear();
		renderStreaks();
		renderMoments();
		renderAbout();
		renderBreak();
		renderPressure();
		renderOpponents();
		renderTeams();
		renderEventsMore();
		renderMatches();
		renderGame();
	}

	// ─── Compare or Profile ───
	const pause = () => new Promise((r) => setTimeout(r, 200));
	// Only Profile on your own page. Compare opens by default for somebody else's
	// (UV, 20 Nov); &tab=profile keeps Profile on reload.
	function showTab(tab, btn) {
		const other = them && !them.player.is_me;
		const t = other && tab !== 'profile' ? 'cmp' : 'profile';
		if (viewSwitch.value !== t) viewSwitch.set(t);
		comparing = t === 'cmp';
		const url = new URL(location.href);
		if (!other || t === 'cmp') url.searchParams.delete('tab'); else url.searchParams.set('tab', 'profile');
		history.replaceState(null, '', url);
		if (them) renderAll();
		if (btn) TDC.busy(btn, pause(), els.status);
	}
	// An icon switch since 8 Dec (TDCParts.stops; new-ui.md §10 SN11: a tab pill
	// is an icon switch). Each stop keeps the tab's name (data-tab), so a link or a
	// check finds it as before
	const viewSwitch = TDCParts.stops({ stops: [{ key: 'cmp', name: 'Compare', icon: 'follow' }, { key: 'profile', name: 'Profile', icon: 'smile' }],
		value: 'profile', label: 'Show', onChange: (key) => showTab(key) });
	for (const b of viewSwitch.el.querySelectorAll('[data-stop]')) b.dataset.tab = b.dataset.stop;
	els.views.replaceChildren(viewSwitch.el);

	// ─── The tabs under Where you stand (UV, 18 Dec) ───
	// One switch of six stops. Overview and Events are built; a stop that is not
	// built says so and the switch goes back. &s=events keeps Events on reload.
	// *Claude's:* the icons.
	const SECS = [
		{ key: 'overview', name: 'Overview', icon: 'grid' },
		{ key: 'break', name: 'Break', icon: 'cue' },
		{ key: 'pressure', name: 'Pressure', icon: 'bolt' },
		{ key: 'opponents', name: 'Opponents', icon: 'user' },
		{ key: 'events', name: 'Events', icon: 'podium' },
		{ key: 'game', name: 'Game', icon: 'list' }
	];
	let sec = SECS.some((s) => s.key === params.get('s') && !s.unbuilt) ? params.get('s') : 'overview';
	const secSwitch = TDCParts.stops({ stops: SECS, value: sec, label: 'Show', onChange: (key) => showSec(key) });
	for (const b of secSwitch.el.querySelectorAll('[data-stop]')) b.dataset.sec = b.dataset.stop;
	els.secs.replaceChildren(secSwitch.el);
	function showSec(key) {
		const s = SECS.find((x) => x.key === key);
		if (s.unbuilt) {
			secSwitch.set(sec);
			TDC.status(els.secsNote, s.name + ' is not built yet.', '');
			return;
		}
		TDC.status(els.secsNote, '', '');
		sec = key;
		for (const x of SECS) if (!x.unbuilt) el('pp-sec-' + x.key).hidden = x.key !== sec;
		const url = new URL(location.href);
		if (sec === 'overview') url.searchParams.delete('s'); else url.searchParams.set('s', sec);
		history.replaceState(null, '', url);
		sizeKeys();
	}

	// The match filter (UV, 20 Nov; a new choice starts the list on its first
	// page). Since 8 Dec one switch of four stops (TDCParts.stops).
	const FILTER_STOPS = [
		{ key: 'all', name: 'All matches', icon: 'list' },
		{ key: 'league', name: 'Leagues', icon: 'shield' },
		{ key: 'tournament', name: 'Tournaments', icon: 'bracket' },
		{ key: 'singles', name: 'Singles', icon: 'cue' }
	];
	const filterSwitch = TDCParts.stops({ stops: FILTER_STOPS, value: matchFilter, label: 'Show matches', onChange: setFilter });
	document.querySelector('.pp-mtabs').replaceChildren(filterSwitch.el);
	function setFilter(key) {
		if (!them || !MATCH_FILTERS[key]) return;
		matchFilter = key;
		els.page.value = '1';
		renderMatches();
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
	const found = (p) => ({ pic: avatar(p.avatar_path, p.display_name), name: p.display_name, sub: TDCParts.under(p), value: p.id });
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
	// one picked is read in full and takes the left (green) side of every graph;
	// the address keeps them (&vs=), so a reload or a shared link opens the same pair.
	// Since 8 Dec the search is the add box (PL12).
	const pick = { box: el('pp-c-pick') };
	const leftCard = () => document.querySelector('.pp-c-who[data-side="mine"]');
	// "Me" heads the list while someone else is on the left.
	const meRows = () => (me && !mine.player.is_me ? [{ pic: avatar(me.avatar_path, me.display_name), name: 'Me', sub: me.display_name, value: me.id }] : []);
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

	// The player picked takes the left side; the page re-reads their profile and
	// their tournaments, then their leagues' stars.
	let leftRun = 0;
	async function setLeft(id) {
		const run = ++leftRun;
		openPick(false);
		const [r] = await TDC.busy(leftCard(), Promise.all([supabaseClient.rpc('tdc_player_profile', { p_player_id: id }), readEvents(id), readOpponents(id)]), els.status);
		if (run !== leftRun || !check(r, 'profile')) return;
		mine = r.data;
		checkMore(mine);
		els.page.value = '1';
		const url = new URL(location.href);
		if (mine.player.is_me) url.searchParams.delete('vs'); else url.searchParams.set('vs', id);
		history.replaceState(null, '', url);
		renderAll();
		// The league stars read next: the dots stay on the card they come into (UV, 9 Dec)
		const got = await TDC.busy(leftCard(), leagueSets(), els.status);
		if (run !== leftRun) return;
		sets = got;
		renderTeams();
	}

	els.cHead.addEventListener('click', (e) => {
		if (e.target.closest('.pp-c-who[data-side="mine"]')) openPick(pick.box.hidden);
	});
	els.cHead.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && !pick.box.hidden) { openPick(false); leftCard().focus(); return; }
		if ((e.key === 'Enter' || e.key === ' ') && e.target === leftCard()) { e.preventDefault(); openPick(pick.box.hidden); }
	});
	// A tap anywhere else closes it.
	document.addEventListener('pointerdown', (e) => {
		if (!pick.box.hidden && !e.target.closest('#pp-c-pick, .pp-c-who[data-side="mine"]')) openPick(false);
	});

	// ─── The two reads beside the profile (migration 20261218150000) ───
	// Without the migration, both say so and the page goes on without them.
	const MIGRATION = 'Where you stand, the events and the titles need migration 20261218150000. Push it.';
	async function readEvents(id) {
		const { data, error } = await supabaseClient.rpc('tdc_player_events', { p_player_id: id });
		if (error) {
			if (error.code === 'PGRST202') TDC.error(AREA, MIGRATION, error, els.status); else TDC.showSupabaseError(AREA, error, els.status);
			return;
		}
		if (!data || !Array.isArray(data.tournaments)) { TDC.error(AREA, 'the events came back in a shape this page does not know.', data, els.status); return; }
		events.set(id, data.tournaments);
		champsOf.set(id, new Map((data.championships || []).map((c) => [c.competition_id, { id: c.championship_id, name: c.championship }])));
	}
	async function readField() {
		const { data, error } = await supabaseClient.rpc('tdc_player_field');
		if (error) {
			if (error.code === 'PGRST202') TDC.error(AREA, MIGRATION, error, els.status); else TDC.showSupabaseError(AREA, error, els.status);
			return;
		}
		if (!data || !data.spokes) { TDC.error(AREA, 'where players stand came back in a shape this page does not know.', data, els.status); return; }
		field = data.spokes;
		fieldSecs = data.frame_secs || null;
	}
	// Everybody they have met, their rating now from their counts, as the star
	// works out anybody's (migration 20261218170000).
	const MIGRATION_MORE = 'Rivals, Beating better players and Time at the table need migration 20261218170000. Push it.';
	async function readOpponents(id) {
		const { data, error } = await supabaseClient.rpc('tdc_player_opponents', { p_player_id: id });
		if (error) {
			if (error.code === 'PGRST202') TDC.error(AREA, MIGRATION_MORE, error, els.status); else TDC.showSupabaseError(AREA, error, els.status);
			return;
		}
		if (!data || !Array.isArray(data.opponents)) { TDC.error(AREA, 'the opponents came back in a shape this page does not know.', data, els.status); return; }
		opponents.set(id, new Map(data.opponents.map((o) => [o.player_id, TDCStar.rating(o, STAR, SPOKES)])));
	}
	// A profile read before the migration has no opponent or length on its frames: say so.
	function checkMore(p) {
		if (p.frames.length && !('opponent_id' in p.frames[0])) TDC.error(AREA, MIGRATION_MORE, null, els.status);
	}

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
		const race = !m.finished && !m.team_match && m.win_condition === 'free_play' ? TDCMatchDef.WIN_CONDITION.free_play
			: !m.finished && !m.team_match && m.target ? (TDCMatchDef.WIN_CONDITION[m.win_condition] || m.win_condition) + ' ' + m.target
			: null;
		return TDCParts.matchRow({
			href: matchHref({ team_match: m.team_match, match_id: m.id }), state, said: STATE[state],
			pic: TDCParts.matchPic({ picture: m.team_match ? m.team_picture : m.avatar_path, name: (m.players || [])[0], team: m.team_match }),
			name: m.home + ' vs ' + m.away,
			lines: [[STATE[state], m.finished ? TDC.when.near(m.played_at) : null, race, m.competition].filter(Boolean).join(' · '),
				m.team_match ? (m.players || []).join(', ') + (m.finished ? ' played' : ' playing') : null],
			// Nobody's side picked out: neither is the reader's
			score: { mine: m.home_frames, theirs: m.away_frames, mark: false, live: 'feed-' + m.id }
		});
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
		link.append(TDCParts.person(avatar(p.avatar_path, p.display_name, 'pp-row-pic'), p.display_name, TDCParts.under(p)));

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

		const [theirs] = await Promise.all([
			supabaseClient.rpc('tdc_player_profile', { p_player_id: playerId }),
			readEvents(playerId),
			readField(),
			readOpponents(playerId)
		]);
		if (!check(theirs, 'profile')) return;
		them = theirs.data;
		if (them.player.deleted) { renderDeleted(); return; }
		checkMore(them);

		if (!them.player.is_me) {
			me = await TDC.getMyPlayer(AREA, session.user.id, els.status);
			if (!me) return;
			// The left side: you, or the player in &vs= (UV, 28 Nov).
			const vs = params.get('vs');
			const leftId = vs && vs !== playerId && vs !== me.id ? vs : me.id;
			if (leftId === me.id && vs) {
				const url = new URL(location.href);
				url.searchParams.delete('vs');
				history.replaceState(null, '', url);
			}
			const [mp, fw] = await Promise.all([
				supabaseClient.rpc('tdc_player_profile', { p_player_id: leftId }),
				supabaseClient.rpc('tdc_i_follow', { p_player_id: playerId }),
				readEvents(leftId),
				readOpponents(leftId)
			]);
			if (!check(mp, 'profile')) return;
			mine = mp.data;
			// Not through check(): false is a good answer here.
			if (fw.error) { TDC.showSupabaseError(AREA, fw.error, els.status); return; }
			iFollow = fw.data;
		}

		renderHero();
		wireShare();
		showTab(params.get('tab'));
		showSec(sec);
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
		sets = await leagueSets();
		renderTeams();
	})(), 'The player');
})();

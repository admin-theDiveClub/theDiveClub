// The home page (UV, 12 Dec): the moving sport icons of /sandbox/manage/, as they
// are when that page opens. The drawing, the movement and the shadows are
// sport-icons.js's, played with the sandbox's own options; what is here is the row:
// every icon lying on its side, all as tall as the tallest, as long as fills the row.
// Where five to a row would be under LEAST they split into more rows, evenly (UV, 15 Dec:
// "always be in a row and should split into multiple rows evenly"): 3 and 2, then 2, 2
// and 1, then one each, as on a phone held upright.
// Each has its sport's name painted on its ground (UV, 15 Dec: "in grey, like table
// markings"), under the shadows and the dots, gone while it fills the screen (home.css).
//
// A tap on one fills the screen with it (UV, 12 Dec: "the animation stretches to
// fill the screen", turning upright as it goes where the screen is taller than it is
// wide: "let the rotate and scale happen at the same time"), and the game plays on.
// The court and the field grow until one side meets the screen's, then the other is
// stretched to meet it; the tables and the track are stretched alone, so their
// pockets and its width stay as they are in the row (UV, 12 Dec). A table's scale
// is set by its balls, in the row as well (UV: "let the pockets be proportional to the
// ball size", "go with 2x ball size"): a ball is always the same size, so a pocket is too. Everything else on the page
// fades away, and nothing scrolls. Another tap, or Escape, puts it back the same
// way. Its lines and dots stay the thickness they are. At once under less motion.
// A finger pulls it down to close too, as it does a pop-up card (UV, 15 Dec: "swipe down
// to close, like pop-ups"), everything on the table coming with it (pulled).
//
// Once the pool table fills the screen, a card for each kind of event fades in on its
// cloth (UV, 12 Dec: "cards for each type of scorecard and event that we have"; "the
// cards should be 'on the cloth', under the animation"), drawn as the competition
// page's four tiles (parts.css, .mg-rule), in the table's baulk: a row, or on a table
// lying down a column (UV, 12 Dec). What stands up and the balls (the icon's
// lifted layer) are held over them meanwhile. Each opens its pop-up (UV, 12 Dec;
// parts/new-event.js); the other sports' come later (CARDS). The upper of the two
// halves lists the affiliate clubs (UV, 12 Dec; drawClubs), each opening its pop-up (parts/venue.js).
// The lower lists whom you
// follow, a card each with their latest news (UV, 12 Dec; readNews), opening their pop-up. At the table's far end,
// past the cross, four more: Players, Tournaments, Leagues, Coaching and Officials (UV, 12 Dec),
// each opening a pop-up (parts/find.js). No card links straight to a page (UV, 13 Dec).
(() => {
	'use strict';
	// Every load starts at the top (UV, 14 Dec): the browser would put back where it was
	// scrolled to on a reload or a Back, and a page kept whole (pageshow) is as it was left
	history.scrollRestoration = 'manual';
	const toTop = () => scrollTo({ top: 0, left: 0, behavior: 'instant' });
	toTop();
	addEventListener('pageshow', (e) => { if (e.persisted) toTop(); });
	const AREA = 'Home';
	const TIME = 800;   // ms, as the sandbox's banner
	const TABLES = ['cue_sports', 'snooker'], TRACK = 'racing';   // stretched, never grown
	const LEAST = 200;   // px, an icon's length before the row is split
	const POCKET = 2;   // a pocket's width, in balls (UV, 12 Dec)
	const statusEl = document.getElementById('home-status');
	const step = document.getElementById('home-step');
	const list = document.getElementById('home-sports');
	const room = document.getElementById('home-room');
	const cards = document.getElementById('home-cards');
	const over = document.getElementById('home-over');   // what lies over the cards

	const lessMotion = () => (typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches);
	const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
	const lerp = (a, b, t) => a + (b - a) * t;
	// fn(eased 0..1) each frame for ms
	const tween = (ms, fn) => new Promise((done, fail) => {
		const t0 = performance.now();
		const tick = (now) => {
			try {
				const t = Math.max(0, Math.min(1, (now - t0) / ms));
				fn(ease(t));
				if (t < 1) requestAnimationFrame(tick); else done();
			} catch (e) { fail(e); }
		};
		requestAnimationFrame(tick);
	});

	let svgs = [];
	const iconOf = new WeakMap();   // each icon's box in the row: { turn, full, px, pad, width, height, stretch, across }
	let full = null;                // the one filling the screen: { btn, svg, frame, rest, fades }
	let busy = false, stale = false;

	// A table's scale: a corner pocket POCKET times as wide as a ball is drawn
	const tablePx = (m) => m.px * POCKET * TDCSportIcons.ball / (TDCSportIcons.pocket * m.unit);
	// Each stood upright at its size to be measured, then all laid down at the
	// tallest one's height
	function lay() {
		const gap = parseFloat(getComputedStyle(list).columnGap);
		let rows = 0, each, size;
		do {
			each = Math.ceil(svgs.length / ++rows);
			size = Math.floor((list.clientWidth + gap) / each - gap);
		} while (size < LEAST && each > 1);
		step.style.setProperty('--si-size', size + 'px');
		svgs.forEach((svg) => TDCSportIcons.shape(svg, null));
		const height = Math.max(...svgs.map((svg) => TDCSportIcons.measure(svg).thin));
		svgs.forEach((svg) => {
			const m = TDCSportIcons.measure(svg), table = TABLES.includes(svg.dataset.sport);
			const box = { turn: 90, full: table, px: table ? tablePx(m) : m.px, pad: m.pad, width: m.px, height };
			iconOf.set(svg, Object.assign(box, TDCSportIcons.shape(svg, box)));
			svg.parentElement.querySelector('.home-name').style.bottom = parseFloat(svg.style.height) / 2 - TDCSportIcons.foot(svg) + 'px';
		});
		if (full) {
			pulled(0);
			hold();
			show(filled(full.svg), middle());
			if (CARDS[full.svg.dataset.sport]) fitCards();
		}
	}

	// ─── One, filling the screen ───

	// Each sport's cards, by its icon's key: { key (TDCNewEvent's), words, picture }, a
	// <br> where the words break in a narrow card (home.css). The bracket and the
	// shield are what tournaments and leagues wear on the Matches page
	const WHISTLE = '<svg class="mg-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="M40 40L74 40L74 51L55 51A16 16 0 1 1 40 40"/><path d="M40 51A5 5 0 1 1 40 61A5 5 0 1 1 40 51"/><path d="M50 33L50 27M60 33L63 28M40 33L37 28"/></svg>';
	// The same four for every sport with rules (17 Dec: snooker, padel and soccer),
	// each pop-up starting from its sport's (TDCNewEvent.open, TDCMatchDef.rulesFor)
	const FOUR = [
		{ key: 'singles', words: 'New 1 : 1 <br>Match', picture: TDCFields.typePicture('singles') },
		{ key: 'teams', words: 'New Team <br>Match', picture: TDCFields.typePicture('team') },
		{ key: 'tournaments', words: 'Run a <br>Tournament', picture: TDCParts.ring('bracket') },
		{ key: 'leagues', words: 'Run a <br>League', picture: TDCParts.ring('shield') }
	];
	const CARDS = Object.fromEntries(Object.keys(TDCMatchDef.SPORTS).map((sport) => [sport, FOUR]));
	// The four at the far end
	const FAR = [
		{ key: 'find-players', words: 'Players', picture: TDCParts.ring('user') },
		{ key: 'find-tournaments', words: 'Tournaments', picture: TDCParts.ring('bracket') },
		{ key: 'find-leagues', words: 'Leagues', picture: TDCParts.ring('shield') },
		{ key: 'find-officials', words: 'Coaching and Officials', picture: WHISTLE }
	];
	const card = (c) => '<button type="button" class="mg-rule" data-card="' + c.key + '" aria-haspopup="dialog" data-no-dots>' +
		'<span class="mg-rule-picture" aria-hidden="true">' + c.picture + '</span><span class="mg-rule-name">' + c.words + '</span></button>';
	// No headings over them (UV, 14 Dec); each part is named for a screen reader
	function showCards(sport) {
		if (!CARDS[sport]) return;
		const part = (cls, name, inside) => '<div class="' + cls + '" role="group" aria-label="' + name + '">' + inside + '</div>';
		cards.innerHTML = CARDS[sport].map(card).join('') +
			part('home-half', 'Clubs', '<div class="home-list home-clubs" data-pull="off"></div>') +   // a list in each half of the table
			part('home-half', 'Your Feed', '<div class="home-list home-feed" data-pull="off"></div>') +
			part('home-far', TDCSportIcons.label(sport), FAR.map(card).join(''));
		drawClubs();
		drawNews();
		over.append(TDCSportIcons.lift(full.svg));   // out of its button, or the cards could only lie over or under all of it
		fitCards();
		cards.classList.add('is-shown');
	}
	// Every affiliate club in the upper half (UV, 12 Dec: "add cards for each affiliate
	// club. The cards will be Venue pic | Name"; "a single column, full width cards"): the
	// small banner of the Affiliate Clubs page, its picture and name alone, green
	// where you have a tie (UV, 14 Dec; tdc_my_clubs): filled for its owner and while a match of yours is played
	// there, outlined where you play. Yours come first, in TIE's order; the rest under them, a group of their own, in a grey outline; every one stood up, in centred rows (UV, 14 Dec)
	// (UV, 13 Dec: "my clubs should be shown in a row above the other clubs", "playing should be before associates"). Asked for as the table starts to grow, so they are there with the rest
	const TIE = { playing: 'You are playing here now', owner: 'You own this club', plays: 'You play here' };
	const nth = (v) => (v.tie ? Object.keys(TIE).indexOf(v.tie) : 3);   // by name within each, as they are read
	let clubs = null;
	const read = (fn) => supabaseClient.rpc(fn).then(({ data, error }) => { if (error) throw error; return data || []; });
	// Your ties not read: said, and the clubs still shown, all in the second group
	const readTies = async () => {
		if (!(await TDC.getSession(AREA))) return [];
		try { return await read('tdc_my_clubs'); } catch (e) { TDC.showSupabaseError(AREA, e, statusEl); return []; }
	};
	const askClubs = () => {
		clubs = Promise.all([read('tdc_venues'), readTies()]).then(([all, ties]) => all.map((v) => Object.assign({ tie: (ties.find((t) => t.venue_id === v.id) || {}).tie }, v)).sort((a, b) => nth(a) - nth(b)));
		clubs.catch(() => {});   // a failure is told by drawClubs
	};
	async function drawClubs() {
		const box = cards.querySelector('.home-clubs');
		try {
			const all = await TDC.busy(box, clubs, statusEl);
			const banner = (v) => TDCParts.smallBanner({ onTap: () => TDCVenue.pop(v), pic: TDC.venueMark(v), name: v.name, cls: v.tie && 'is-' + v.tie, said: TIE[v.tie] });
			const groups = [all.filter((v) => v.tie), all.filter((v) => !v.tie)].filter((g) => g.length);
			// Two to a row upright, or three where that saves a row (one lying down has four), the same in both groups
			const rows = (by) => groups.reduce((n, g) => n + Math.ceil(g.length / by), 0);
			box.classList.toggle('is-three', rows(3) < rows(2));
			box.replaceChildren(...groups.map((g) => { const row = el('div', 'home-club-row'); row.append(...g.map(banner)); return row; }));
			share();
		} catch (e) { TDC.showSupabaseError(AREA, e, statusEl); }
	}
	// Whom you follow in the lower half (UV, 12 Dec), a card each: their latest news, and
	// at its foot, at the right, their picture and name. Players alone so far: an event cannot
	// be followed yet. The news is the Players page's feed (tdc_my_feed): a match being played, or
	// the last result. It names the players it is about and gives no ids, so two you follow
	// under one name would show the same; and of the last 200 matches alone.
	// Read from the foot up (UV, 14 Dec: "from bottom to top (most recent at the bottom)"); people holds the most recent first.
	// Being played first, then the latest; after that the card whose match starts, ends or has a
	// frame scored (UV: "Yes, every frame moves it up") moves to that end (UV: "Most recent update
	// animates to top of the list", the foot since). Live as that feed is: the matches being played are listened to, and the
	// whole is read again when the page is come back to, which is when a new match is found
	const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
	let news = null, people = [], channel = null, heard = null;
	async function readNews() {
		if (!(await TDC.getSession(AREA))) return [];
		const [who, feed] = await Promise.all([supabaseClient.rpc('tdc_my_follows'), supabaseClient.rpc('tdc_my_feed', { p_limit: 200 })]);
		if (who.error || feed.error) throw who.error || feed.error;
		const rows = feed.data.rows, at = (p) => (p.match ? rows.indexOf(p.match) : rows.length);
		return who.data.map((p) => ({ id: p.player_id, name: p.display_name, picture: p.avatar_path, match: rows.find((m) => m.players.includes(p.display_name)) }))
			.sort((a, b) => at(a) - at(b));
	}
	const askNews = () => { news = readNews(); news.catch(() => {}); };   // a failure is told by drawNews
	const told = (p) => (p.match ? [p.match.id, p.match.finished, p.match.home_frames, p.match.away_frames].join() : '');   // what moves a card: another match, a frame (UV) or the end
	// One line (UV): the score, theirs first, and against whom; a team's night, or a side that
	// cannot be told, as it is written. One being played has no date (UV: no need to say Playing)
	function newsCard(p) {
		const box = el('button', 'home-news'), m = p.match, line = el('div', 'home-news-line'), foot = el('div', 'home-news-foot');
		box.dataset.player = p.id;
		box.type = 'button';
		box.dataset.noDots = '';
		if (m) {
			const on = (side) => !m.team_match && (side === p.name || side.split(' & ').includes(p.name));
			const away = on(m.away) && !on(m.home), known = away || on(m.home);
			const score = el('span', '', away ? TDCParts.scoreSaid(m.away_frames, m.home_frames) : TDCParts.scoreSaid(m.home_frames, m.away_frames));
			score.dataset.live = p.id + m.id;
			const when = m.finished ? TDC.when.near(m.played_at, { time: false }) : '';
			line.append(known ? '' : m.home + ' ', score, known ? ' vs ' + (away ? m.home : m.away) : ' ' + m.away, el('span', 'home-news-sub', [when, m.competition].filter(Boolean).map((x) => ' · ' + x).join('')));
		} else line.append(el('span', 'home-news-sub', 'Nothing new yet'));
		line.title = line.textContent;   // cut short where there is no room
		foot.append(TDCParts.face(p.picture, p.name), el('span', 'home-news-name', p.name));
		box.append(line, foot);
		box.addEventListener('click', () => TDCFind.person({ id: p.id, name: p.name, picture: p.picture, line: m ? line.textContent : null }));
		return box;
	}
	const tops = (box) => new Map([...box.children].map((c) => [c.dataset.player, c.getBoundingClientRect().top]));
	function putNews(box) {
		if (!people.length) { box.replaceChildren(el('p', 'home-feed-none', 'Click on the + icon to follow events or players and get updates here.')); share(); return; }
		const were = tops(box), texts = TDC.liveSnapshot(box), at = box.scrollTop;
		const low = !were.size || box.scrollHeight - at - box.clientHeight < 2;   // at its foot: kept there, or left where it was scrolled to
		box.replaceChildren(...[...people].reverse().map(newsCard));
		share();
		box.scrollTop = low ? box.scrollHeight : at;
		TDC.liveFade(box, texts);
		if (!were.size || lessMotion()) return;
		const now = tops(box);
		for (const c of box.children) {
			const from = were.get(c.dataset.player) - now.get(c.dataset.player);
			// The most recent goes over those it passes
			const z = c === box.lastElementChild ? 1 : 0;
			if (from) c.animate([{ transform: 'translateY(' + from + 'px)', zIndex: z }, { transform: 'none', zIndex: z }], { duration: 500, easing: 'ease' });
		}
	}
	async function drawNews() {
		const box = cards.querySelector('.home-feed');
		try {
			const all = await TDC.busy(box, news, statusEl);
			if (!box.isConnected) return;
			people = all;
			putNews(box);
			listen();
		} catch (e) { TDC.showSupabaseError(AREA, e, statusEl); }
	}
	// Read again: the cards stay in the order they are in, those with other news first
	async function rereadNews() {
		const box = cards.querySelector('.home-feed');
		try {
			const all = await readNews();
			if (!box.isConnected || !cards.classList.contains('is-shown')) return;
			const was = new Map(people.map((p, i) => [p.id, { i, told: told(p) }]));
			const place = (p) => { const w = was.get(p.id); return w && w.told === told(p) ? w.i : -1; };
			people = all.sort((a, b) => place(a) - place(b));
			putNews(box);
			listen();
		} catch (e) { TDC.showSupabaseError(AREA, e, statusEl); }
	}
	function deaf() {
		clearTimeout(heard);
		if (channel) supabaseClient.removeChannel(channel);
		channel = null;
	}
	function listen() {
		deaf();
		const ids = new Set(people.filter((p) => p.match && !p.match.finished).map((p) => p.match.id));
		if (!ids.size || !cards.classList.contains('is-shown') || document.hidden) return;
		channel = supabaseClient.channel('home-news')
			// A long filter may pass its length limit (player.js, watchFeed)
			.on('postgres_changes', Object.assign({ event: 'UPDATE', schema: 'public', table: 'tbl_matches' }, ids.size <= 20 ? { filter: 'id=in.(' + [...ids].join(',') + ')' } : {}), (change) => {
				if (!ids.has(change.new.id)) return;
				clearTimeout(heard);
				heard = setTimeout(rereadNews, 400);
			})
			.subscribe((status) => { if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.error('[' + AREA + '] live news is not running (' + status + ').'); });
	}
	// The socket let go while the page is hidden, and the gap read on coming back
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) deaf();
		else if (cards.classList.contains('is-shown')) rereadNews();
	});
	// In the baulk (UV, 12 Dec), up to its line, the first of the table's marks, and as far
	// from it as from each other (UV: "normal padding"): upright under it, lying down
	// beside it. The rest is home.css's. The last mark is one of the cross's two lines, and
	// both have their middle there
	function fitCards() {
		const r = room.getBoundingClientRect(), column = r.width >= r.height;   // as filled turns it
		// Pool's table has the baulk line and the spot the cards are fitted to. Another sport's
		// drawing has its own lines (a net, a halfway line, snooker's D): its cards go where
		// pool's would, the line a quarter of the way from the near end and the spot a quarter
		// from the far (Claude's, 17 Dec, for UV to look at)
		const pool = full.svg.dataset.sport === 'cue_sports', d = full.svg.getBoundingClientRect(), [cx, cy] = centre(d);
		const marks = pool ? [...full.svg.querySelectorAll('.si-mark:not(.si-hole)')].map((m) => centre(m.getBoundingClientRect()))
			: column ? [[d.left + d.width / 4, cy], [d.right - d.width / 4, cy]] : [[cx, d.bottom - d.height / 4], [cx, d.top + d.height / 4]];
		cards.classList.toggle('is-column', column);
		cards.style.width = cards.style.height = cards.style.top = '';
		const at = cards.getBoundingClientRect(), gap = parseFloat(getComputedStyle(cards).rowGap);
		if (column) cards.style.width = marks[0][0] - gap - at.left + 'px';
		else {
			// Its foot from the room as it is measured, as the table's is: a phone's WebKit can lay the two out a few px apart
			const foot = r.bottom - (parseFloat(getComputedStyle(cards).bottom) - parseFloat(getComputedStyle(room).bottom)), top = marks[0][1] + gap;
			Object.assign(cards.style, { top: top + 'px', height: foot - top + 'px' });
		}
		// How far the cross's lines reach from its middle: upright, the clubs start clear of them
		const arm = pool ? Math.max(...[...full.svg.querySelectorAll('.si-mark:not(.si-hole)')].slice(-2).map((m) => m.getBoundingClientRect().height)) / 2 : 0;
		fitHalves(marks[0], marks[marks.length - 1], gap, column, arm);
		fitFar(marks[marks.length - 1], gap, column);
		share();
	}
	// The clubs past the halfway line where they need it, as far as the feed leaves free; a feed
	// that fills its half keeps it (UV, 15 Dec: "extend the section so it shows all content. If the
	// feed is long, then limit to 50:50"). The lists move and the halves stay, as the clubs'
	// pictures are sized by their half. Not before the feed is read, or the clubs would jump back
	function share() {
		const [clubs, feed] = cards.querySelectorAll('.home-list'), half = (box) => box.parentElement.clientHeight;   // not one height: the cross takes some of the first
		const needs = (box) => { const a = box.firstElementChild, b = box.lastElementChild; return a ? b.offsetTop + b.offsetHeight - a.offsetTop + 1 : 0; };   // 1: they are rounded
		const free = feed.firstElementChild ? half(feed) - needs(feed) - parseFloat(getComputedStyle(feed).rowGap) : 0;
		cards.style.setProperty('--home-more', Math.max(0, Math.min(needs(clubs) - half(clubs), free)) + 'px');
	}
	// Placed within the cards, from and to
	function place(el, x, y) {
		const at = cards.getBoundingClientRect();
		Object.assign(el.style, { left: x[0] - at.left + 'px', top: y[0] - at.top + 'px', width: x[1] - x[0] + 'px', height: y[1] - y[0] + 'px' });
	}
	// A card each side of the table's halfway line, between its line and its cross (UV, 12
	// Dec): upright, one over the other, as wide as the row; lying down, one in the top
	// half and one in the bottom, as tall together as the column
	function fitHalves(line, cross, gap, column, arm) {
		const at = cards.getBoundingClientRect(), half = middle()[1];
		const x = column ? [line[0] + gap, cross[0] - gap] : [at.left, at.right];
		const y = column ? [at.top, at.bottom] : [cross[1] + arm + gap, line[1] - gap];
		[[y[0], half - gap / 2], [half + gap / 2, y[1]]].forEach((part, i) => place(cards.querySelectorAll('.home-half')[i], x, part));
	}
	// The far end's four (UV, 12 Dec), from the cross to the cushion, as far from that as the
	// baulk's are: upright a row across the top, lying down a column down the right. The cross's
	// own arm runs between the middle two
	function fitFar(cross, gap, column) {
		const at = cards.getBoundingClientRect(), r = room.getBoundingClientRect();
		const off = column ? at.left - r.left : parseFloat(getComputedStyle(cards).bottom) - parseFloat(getComputedStyle(room).bottom);
		place(cards.querySelector('.home-far'), column ? [cross[0] + gap, r.right - off] : [at.left, at.right], column ? [at.top, at.bottom] : [r.top + off, cross[1] - gap]);
	}
	const hideCards = () => { cards.classList.remove('is-shown'); deaf(); };

	const centre = (r) => [r.left + r.width / 2, r.top + r.height / 2];
	const middle = () => centre(room.getBoundingClientRect());
	// The button keeps its icon's size while its drawing is away
	function hold() {
		const icon = iconOf.get(full.svg);
		Object.assign(full.btn.style, { width: icon.width + 'px', height: icon.height + 'px' });
	}
	// The drawing as given, its middle at the point given
	function show(box, at) {
		TDCSportIcons.shape(full.svg, box);
		for (const el of [full.frame, over]) Object.assign(el.style, { left: at[0] - box.width / 2 + 'px', top: at[1] - box.height / 2 + 'px' });
	}
	// The box that fills the room: the drawing's lines at its edges (the margin
	// round every drawing hangs over), as large as fits, then stretched the rest
	function filled(svg) {
		const r = room.getBoundingClientRect(), turn = r.height > r.width ? 0 : 90;
		const m = TDCSportIcons.measure(svg, turn), table = TABLES.includes(svg.dataset.sport), track = svg.dataset.sport === TRACK;
		const px = table ? tablePx(m) : track ? m.px : m.px * Math.min(r.width / (m.wide - 2 * m.pad), r.height / (m.tall - 2 * m.pad));
		// The pool table's cross as it is in the row (UV, 12 Dec)
		const box = { turn, full: svg.dataset.sport === 'cue_sports' ? iconOf.get(svg).cross : table || track, px, pad: m.pad, width: r.width + 2 * m.pad, height: r.height + 2 * m.pad };
		return Object.assign(box, TDCSportIcons.shape(svg, box));
	}
	// From one box and place to another, its own box always just what it needs
	const move = (a, b, from, to) => tween(TIME, (t) => {
		const box = { full: a.full && b.full === true ? a.full : b.full || a.full, pad: a.pad };
		for (const k of ['turn', 'px', 'stretch', 'across']) box[k] = lerp(a[k], b[k], t);
		const m = TDCSportIcons.measure(full.svg, box.turn, box.stretch, box.across);
		box.width = (m.wide - 2 * m.pad) * box.px / m.px + 2 * m.pad;
		box.height = (m.tall - 2 * m.pad) * box.px / m.px + 2 * m.pad;
		show(box, [lerp(from[0], to[0], t), lerp(from[1], to[1], t)]);
	});
	// All of the page but the icon: what stands beside it, and beside each thing it is in
	function rest(btn) {
		const all = [];
		for (let el = btn; el !== document.body; el = el.parentElement) {
			all.push(...[...el.parentElement.children].filter((o) => o !== el && o !== room && o !== cards && o !== over && !o.matches('script, template, style, dialog, .tdc-loader, .status')));
		}
		return all;
	}
	// No scrolling, and the page no wider for its scroll bar going
	function still(on) {
		const root = document.documentElement, bar = innerWidth - root.clientWidth;
		root.style.overflow = on ? 'hidden' : '';
		document.body.style.paddingRight = on && bar ? bar + 'px' : '';
		if (on) document.body.dataset.pull = 'off'; else delete document.body.dataset.pull;   // a pull down is the animation's, not the page's reload (pull-refresh.js)
	}
	// The drawing, what is lifted off it and the cards, all dy px down under the finger
	let down = 0;
	const parts = () => [full.frame, over, cards];
	function pulled(dy) {
		down = Math.round(dy);   // whole pixels, or its lines blur
		parts().forEach((el) => { el.style.translate = down ? '0 ' + down + 'px' : ''; });
	}
	// Let go too soon: back in its place, as a pop-up springs back (tdc.js, cardGrab)
	async function back() {
		const from = '0 ' + down + 'px', ms = lessMotion() ? 0 : parseFloat(getComputedStyle(cards).getPropertyValue('--cc-rise')) * 1000 / 2;
		pulled(0);
		await Promise.all(parts().map((el) => el.animate([{ translate: from }, { translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' }).finished));
	}

	async function open(btn) {
		const svg = btn.querySelector('.sport-icon:not(.si-top)'), from = centre(btn.getBoundingClientRect()), icon = iconOf.get(svg);
		const ms = lessMotion() ? 0 : TIME;
		full = { btn, svg, frame: btn.querySelector('.mg-frame'), rest: rest(btn) };
		full.rest = full.rest.filter((el) => !el.inert);   // the menus shut off the screen are already
		full.rest.forEach((el) => { el.inert = true; });
		full.fades = full.rest.map((el) => el.animate({ opacity: 0 }, { duration: ms, easing: 'ease', fill: 'both' }));
		if (CARDS[svg.dataset.sport]) { askClubs(); askNews(); }
		hold();
		still(true);
		btn.classList.add('is-full');
		btn.setAttribute('aria-expanded', 'true');
		const to = middle(), end = filled(svg);
		if (ms) {
			show(icon, from);
			await move(icon, end, from, to);
		}
		show(end, to);
		showCards(svg.dataset.sport);
	}
	async function close() {
		hideCards();
		// The page goes with it (UV, 14 Dec): its place in the row brought to the middle of the
		// screen while nothing else is seen, so it shrinks to what is looked at; and the keyboard's focus
		full.btn.scrollIntoView({ block: 'center', behavior: 'instant' });
		full.btn.focus({ preventScroll: true });
		const { btn, svg, fades } = full, icon = iconOf.get(svg), home = centre(btn.getBoundingClientRect()), from = middle();
		from[1] += down;   // from where a pull left it; the cards fade there
		for (const el of [full.frame, over]) el.style.translate = '';
		const now = filled(svg);
		show(now, from);
		if (!lessMotion()) {
			fades.forEach((a) => a.reverse());
			await move(now, icon, from, home);
		}
		TDCSportIcons.shape(svg, icon);
		end();
	}
	// The page as it was
	function end() {
		const { btn, frame, rest: others, fades } = full;
		hideCards();
		pulled(0);
		frame.append(...over.children);   // the lifted layer back in its button
		fades.forEach((a) => a.cancel());
		others.forEach((el) => { el.inert = false; });
		still(false);
		btn.classList.remove('is-full');
		btn.setAttribute('aria-expanded', 'false');
		btn.style.width = btn.style.height = frame.style.left = frame.style.top = '';
		full = null;
	}
	async function act(fn) {
		if (busy) return;
		busy = true;
		try { await fn(); } catch (e) {
			if (full) end();
			stale = true;   // laid out again, from nothing
			TDC.error(AREA, 'the animation could not fill the screen.', e, statusEl);
		}
		busy = false;
		if (stale) relay();
	}

	// Laid again when the page's width changes or the screen does (a phone turned),
	// a frame later, out of the observer's own call; one on its way is let arrive first
	function relay() {
		if (busy) { stale = true; return; }
		stale = false;
		requestAnimationFrame(() => {
			if (busy) { stale = true; return; }
			try { lay(); } catch (e) { TDC.error(AREA, 'the sport icons could not be laid out.', e, statusEl); }
		});
	}

	try {
		// data-no-dots: a tap here waits on nothing
		list.innerHTML = TDCSportIcons.keys.map((key) => '<button type="button" class="mg-sport" aria-expanded="false" aria-label="' + TDCSportIcons.label(key) +
			', fill the screen" data-no-dots><span class="mg-frame"><span class="home-name">' + TDCSportIcons.label(key) + '</span>' + TDCSportIcons.svg(key) + '</span></button>').join('');
		svgs = [...list.querySelectorAll('.sport-icon')];
		svgs.forEach((svg) => {
			TDCSportIcons.lift(svg, svg.closest('.mg-frame'));
			TDCSportIcons.play(svg, statusEl, { shadows: true, dots: true });
		});
		lay();
		let seen = list.clientWidth;
		new ResizeObserver(() => {
			if (list.clientWidth === seen) return;
			seen = list.clientWidth;
			relay();
		}).observe(list);
		new ResizeObserver(() => { if (full) relay(); }).observe(room);
		list.addEventListener('click', (e) => {
			const btn = e.target.closest('.mg-sport');
			if (btn) act(() => (full ? close() : open(btn)));
		});
		cards.addEventListener('click', (e) => {
			const b = e.target.closest('.mg-rule[aria-haspopup]'), key = b && b.dataset.card;
			if (b) (key.startsWith('find-') ? TDCFind.open(key.slice(5)) : TDCNewEvent.open(key, full.svg.dataset.sport)).catch((err) => TDC.error(AREA, 'the pop-up could not be opened.', err, statusEl));
			else if (full && !e.target.closest('button')) act(close);   // a list's empty room is the table's (UV, 14 Dec: "clicking anywhere on the table that isn't an element should close that table")
		});
		// The pull down to close, by the pop-up cards' rules (tdc.js, cardGrab): from anywhere
		// on the screen, a list first scrolling to its top; past the same distance it closes
		let pull = null;   // { x, y, box, on } while a finger is down; on once it is pulling
		const letGo = (e) => {
			const on = pull && pull.on;
			pull = null;
			if (!on || !full || busy) return;
			act(e.type === 'touchend' && down > Math.min(120, room.offsetHeight / 4) ? close : back);
		};
		document.addEventListener('touchstart', (e) => {
			letGo(e);   // a second finger: the pull is over
			if (!full || busy || e.touches.length !== 1 || document.querySelector('dialog[open]')) return;
			pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, box: e.target.closest('.home-list'), on: false };
			// Heard on what is touched, so also when the feed has drawn its cards again meanwhile
			for (const end of ['touchend', 'touchcancel']) e.target.addEventListener(end, letGo);
		}, { passive: true });
		document.addEventListener('touchmove', (e) => {
			if (!pull) return;
			if (!full || busy) { pull = null; return; }
			const t = e.touches[0];
			if (!pull.on) {
				if (pull.box && pull.box.scrollTop > 0) { pull.x = t.clientX; pull.y = t.clientY; return; }
				const dx = t.clientX - pull.x, dy = t.clientY - pull.y;
				if (dy < -4 || (Math.abs(dx) > 8 && Math.abs(dx) > dy)) { pull = null; return; }   // up, or more sideways than down
				if (dy < 6) return;
				pull.on = true;
				pull.y = t.clientY;
			}
			if (e.cancelable) e.preventDefault();   // no list scrolls or bounces under the finger
			pulled(Math.max(0, t.clientY - pull.y));
		}, { passive: false });
		document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && full && !document.querySelector('dialog[open]')) act(close); });   // with a pop-up up, Escape is the pop-up's
		// A sport from the menu (UV, 17 Dec; nav.js): /?sport=key opens it, as a tap on it
		// would, once the row is laid. The address goes back to / so a reload is the page.
		const asked = new URLSearchParams(location.search).get('sport');
		if (asked) {
			history.replaceState(history.state, '', location.pathname + location.hash);
			const btn = TDCSportIcons.keys.includes(asked) && svgs.find((svg) => svg.dataset.sport === asked);
			if (btn) requestAnimationFrame(() => act(() => open(btn.closest('.mg-sport'))));
			else TDC.error(AREA, 'there is no sport called “' + asked + '”.', new Error('?sport=' + asked), statusEl);
		}
	} catch (e) {
		TDC.error(AREA, 'the sport icons could not be drawn.', e, statusEl);
	}
})();

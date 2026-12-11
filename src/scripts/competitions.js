// Leagues and tournaments, one list (/competitions/; 8 Dec,
// docs/design/new-ui.md §6; docs/design/competitions.md §11.1). The way into
// a league or a tournament; /leagues/ and /tournaments/ forward here.
//
// One call, tdc_competitions_list (migrations 20261208064541,
// 20261211154432): the league seasons and tournaments this account runs or
// is in, under Yours, and every one Visible to public, under Public (UV,
// 11 Dec: "visible to public should mean visible to public"), each in one
// shape. Signed out (UV, 11 Dec), the public ones only, and no Yours. Each is drawn as a small banner
// (TDCParts.smallBanner): its picture, its name, the season, the date, the
// venues, the game, how this person stands in it, and its places as squares
// (TDCSquares.meter); its status is the colour of its outline, never a badge
// or a bar (UV, 10 Dec): grey finished, yellow everything else.
//
// What shows is chosen in the browser from that one answer: the search (name,
// season, venue), the racks as picture choices (a tap chooses a discipline, a
// tap on the chosen one shows them all again), a switch for leagues or
// tournaments, one for singles or teams, and one for New, Active or Finished
// (UV, 10 Dec). Each choice is kept
// in this browser.
//
// Needs: tdc.js, ring-status.js, match-settings.js (the disciplines),
// competition-settings.js (a season's formats), poster-words.js (a
// tournament's words), parts/common.js, parts/fields.js (the racks),
// parts/squares.js.

(() => {
	'use strict';
	const AREA = 'Competitions';
	const el = (id) => document.getElementById(id);
	const els = {
		search: el('cl-search'), racks: el('cl-racks'), type: el('cl-type'), kind: el('cl-kind'), when: el('cl-when'), msg: el('cl-msg'),
		mine: el('cl-mine'), mineCount: el('cl-mine-count'), open: el('cl-open'), openCount: el('cl-open-count'),
		run: el('cl-run'), status: el('cl-status')
	};
	const missing = Object.entries(els).filter(([, v]) => !v).map(([k]) => k);
	if (missing.length) { TDC.error(AREA, 'the list page is missing expected elements: ' + missing.join(', ')); return; }

	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

	// The status, as the colour of the banner's outline (TDCParts.eventState:
	// running green, finished grey, every other status yellow) and in words
	// read out: a league season's are the league's own (competition.js,
	// a season's status words)
	const LEAGUE_SAID = { open: 'Taking entries', in_progress: 'Running', on_break: 'On break', complete: 'Finished' };
	const DONE = ['complete'];
	// The switch's three places (UV, 10 Dec): New, not started yet (Claude's
	// reading: not open yet, taking entries, ready); Active, running only (UV,
	// 10 Dec: "Active should only be running tournaments"); Finished
	const NEW = ['draft', 'open', 'ready'];
	const RUNNING = ['in_progress'];
	const WHEN = [{ key: 'all', name: 'All', icon: 'list' }, { key: 'new', name: 'New', icon: 'plus' }, { key: 'active', name: 'Active', icon: 'play' }, { key: 'finished', name: 'Finished', icon: 'tick' }];
	const inWhen = (c, key) => key === 'all' ? true : key === 'new' ? NEW.includes(c.status) : key === 'finished' ? DONE.includes(c.status) : RUNNING.includes(c.status);
	function statusSaid(c) {
		const words = c.kind === 'league' ? LEAGUE_SAID : TDCPosterWords.STATUS;
		if (words[c.status]) return words[c.status];
		TDC.error(AREA, 'a ' + c.kind + ' has a status this page has no words for: "' + c.status + '".', c, els.status);
		return c.status;
	}
	function said(list, key, what) {
		if (!key) return '';
		if (list[key]) return list[key];
		TDC.error(AREA, 'unknown ' + what + ' on a competition: ' + key, null, els.status);
		return key;
	}
	// A season's format in the Format card's own words (competition-settings.js); fixtures set in advance is a league as anybody means it
	function seasonFormat(key) {
		if (!key || key === 'fixed') return 'League';
		const f = TDCCompetitionDef.SEASON_FORMAT[key];
		if (f) return f.name;
		TDC.error(AREA, 'unknown season format on a league: ' + key, null, els.status);
		return key;
	}

	// How this person stands in it, in the old lists' words
	const MINE = {
		league: { interested: 'Your name is down', active: 'You are in this one', withdrawn: 'You withdrew', inactive: 'Away', suspended: 'Suspended' },
		tournament: { interested: 'You are interested', confirmed: 'You are in this one', withdrawn: 'You withdrew' }
	};
	const ENTER = { interested: 'Taking names', self_confirm: 'Join straight away' };
	// Said only while it takes entries: a public one may be running or finished
	const TAKING = ['draft', 'open'];

	// A day, the year only when it is not this one
	const thisYear = new Date().getFullYear();
	function day(d, withTime) {
		if (isNaN(d)) return '';
		const words = d.toLocaleDateString('en-ZA', d.getFullYear() === thisYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
		if (!withTime) return words;
		const time = d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });
		return time === '00:00' ? words : words + ' · ' + time;
	}
	function whenSaid(c) {
		if (c.kind === 'tournament') return c.starts_at ? day(new Date(c.starts_at), true) : '';
		const a = c.starts_on ? day(new Date(c.starts_on + 'T00:00:00')) : '', b = c.ends_on ? day(new Date(c.ends_on + 'T00:00:00')) : '';
		return a && b ? a + ' – ' + b : a ? 'From ' + a : b ? 'Until ' + b : '';
	}

	// The places as squares (new-ui.md §3.1): in green, a name down a green
	// outline, free grey; with no limit one dotted square after them. Only the
	// confirmed take a place (UV, 8 Dec): free is the maximum less them
	function places(c) {
		const groups = [{ state: 'in', count: c.confirmed }, { state: 'waiting', count: c.interested }];
		// The words: interested, then confirmed against the maximum (UV, 10 Dec)
		const bits = [];
		if (c.interested) bits.push(c.interested + (c.kind === 'league' ? ' name' + (c.interested === 1 ? '' : 's') + ' down' : ' interested'));
		bits.push(c.confirmed + (c.max_entries != null ? '/' + c.max_entries : '') + ' confirmed');
		if (c.max_entries != null) {
			const free = Math.max(0, c.max_entries - c.confirmed);
			// The blocks stay the maximum: an interested name sits in a free place
			groups[1].count = Math.min(c.interested, free);
			groups.push({ state: 'free', count: free - groups[1].count });
		} else groups.push({ state: 'open', count: 1 });
		const words = bits.join(' · ');
		const meter = TDCSquares.meter({ groups, words, said: 'Places: ' + words + (c.max_entries == null ? ', no limit' : '') });
		meter.classList.add('cl-places');
		return meter;
	}

	function banner(c) {
		const league = c.kind === 'league';
		const pic = league ? TDC.leaguePic(c.picture_path) : TDC.tournamentPic(c.picture_path);
		const game = [said(TDCMatchDef.DISCIPLINE, c.discipline, 'discipline'),
			c.team_size === 1 ? 'Singles' : c.team_size ? 'Teams of ' + c.team_size : '',
			league ? seasonFormat(c.format) : said(TDCPosterWords.FORMAT, c.format, 'format')
		].filter(Boolean).join(' · ');
		let where = null;
		if ((c.venues || []).length) { where = node('span', 'cl-venues'); where.append(TDC.venueTags(c.venues)); }
		const me = [];
		if (c.i_run_it) me.push('You run this');
		if (c.needs_me) me.push('Say you are playing');
		else if (c.my_status) me.push(said(MINE[c.kind], c.my_status, 'place'));
		else if (!c.mine && TAKING.includes(c.status)) me.push(ENTER[c.entry_mode] || '');
		const mine = me.filter(Boolean).length ? node('span', 'cl-me' + (c.needs_me ? ' is-asked' : ''), me.filter(Boolean).join(' · ')) : null;
		const b = TDCParts.smallBanner({
			href: '/competition/?c=' + encodeURIComponent(c.id), pic, name: c.name, cls: 'cl-banner is-' + c.kind,
			lines: [c.season && c.season !== c.name ? c.season : '', whenSaid(c), where, game, mine, places(c)],
			state: TDCParts.eventState(c.status), said: statusSaid(c)
		});
		b.dataset.competition = c.id;
		b.dataset.kind = c.kind;
		b.dataset.status = c.status;
		return b;
	}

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
		if (!inWhen(c, when)) return false;
		const term = els.search.value.trim().toLowerCase();
		if (!term) return true;
		return [c.name, c.season, ...(c.venues || []).map((v) => v.name)].some((s) => s && s.toLowerCase().includes(term));
	}
	const filtered = () => !!(discipline || type !== 'all' || size !== 'all' || els.search.value.trim());
	function fill(box, count, rows, none) {
		box.replaceChildren(...(rows.length ? rows.map(banner) : [node('p', 'muted cl-none', none)]));
		count.textContent = rows.length ? String(rows.length) : '';
	}
	function draw() {
		try {
			const list = all.filter(shown);
			// Some of yours are left out by the switch: say which place shows nothing
			const switchSaid = { all: 'None of yours to show.', new: 'None of yours is new.', active: 'None of yours is running.', finished: 'None of yours is finished yet.' };
			fill(els.mine, els.mineCount, list.filter((c) => c.mine),
				filtered() ? 'None of yours match that.' : all.some((c) => c.mine) ? switchSaid[when]
					: 'You are not in a league or a tournament yet.');
			fill(els.open, els.openCount, list.filter((c) => !c.mine),
				filtered() ? 'Nothing public matches that.' : { all: 'Nothing is public right now.', new: 'Nothing public is new.', active: 'Nothing public is running.', finished: 'Nothing public is finished.' }[when]);
			// What needs this person, on the message pill (new-ui.md §3.10)
			const asked = all.filter((c) => c.needs_me);
			if (asked.length) {
				const go = node('a', 'btn btn-secondary', 'Open it');
				go.href = '/competition/?c=' + encodeURIComponent(asked[0].id);
				TDCParts.message(els.msg, 'Say you are playing in ' + asked[0].name, { hint: asked.length > 1 ? 'And ' + plural(asked.length - 1, 'more league') + ' below.' : 'Whoever runs it is waiting to hear.', buttons: [go] });
			} else if (els.msg.classList.contains('mg-msg')) TDCParts.message(els.msg, '');
			els.msg.hidden = !asked.length;
		} catch (e) { TDC.error(AREA, 'the list could not be drawn.', e, els.status); }
	}

	TDCLoader.hold((async () => {
		// Signed out: the public ones, and nothing of their own to list
		const session = await TDC.getSession(AREA);
		els.mine.closest('.cl-section').hidden = !session;
		const [list, canCreate] = await Promise.all([
			supabaseClient.rpc('tdc_competitions_list', { p_limit: 200 }),
			// Running one is for a venue's owner for now (UV, 27 Nov; TDC.canCreateCompetitions)
			session ? TDC.canCreateCompetitions(AREA, session.user.id, els.status) : false
		]);
		els.run.hidden = !canCreate;
		if (list.error) { TDC.showSupabaseError(AREA, list.error, els.status); return; }
		if (!Array.isArray(list.data)) { TDC.error(AREA, 'the list came back in a shape this page does not know.', list.data, els.status); return; }
		all = list.data;
		draw();
	})(), 'Leagues and tournaments');
})();

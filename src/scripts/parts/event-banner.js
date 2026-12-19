// A league season or a tournament as a small banner, from a row of
// tdc_competitions_list: the Competitions page's (scripts/competitions.js, 8 Dec,
// docs/design/new-ui.md §6), moved here unchanged on 13 Dec for the home page's
// Tournaments and Leagues pop-ups (parts/find.js).
//
//   TDCEventBanner.make(c, statusEl, { venues })   its banner, a link to its page;
//     venues: false leaves its venues out (a club's own page, since 15 Dec)
//   TDCEventBanner.said(c, statusEl)               its status in words
//
// Since 19 Dec every list of events shows event cards instead (TDCEventCard;
// UV: "We should not show full width cards for events anymore"): only said()
// is used, for a card's status read out. make() is kept, unused, for the lines
// it knows how to say, until a way to fill a card's details is described.
//
// Needs: tdc.js, match-settings.js, competition-settings.js (a season's formats),
// poster-words.js (a tournament's words), parts/common.js, parts/squares.js.
const TDCEventBanner = (() => {
	'use strict';
	const AREA = 'Competitions';
	let statusEl = null;   // where an error is said: the page's, or the pop-up's
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	// The status, as the colour of the banner's outline (TDCParts.eventState:
	// finished green, not open or cancelled grey, the rest yellow) and in words
	// read out: a league season's are the league's own (competition.js,
	// a season's status words)
	const LEAGUE_SAID = { open: 'Taking entries', in_progress: 'Running', on_break: 'On break', complete: 'Finished' };
	function statusSaid(c) {
		const words = c.kind === 'league' ? LEAGUE_SAID : TDCPosterWords.STATUS;
		if (words[c.status]) return words[c.status];
		TDC.error(AREA, 'a ' + c.kind + ' has a status this page has no words for: "' + c.status + '".', c, statusEl);
		return c.status;
	}
	function said(list, key, what) {
		if (!key) return '';
		if (list[key]) return list[key];
		TDC.error(AREA, 'unknown ' + what + ' on a competition: ' + key, null, statusEl);
		return key;
	}
	// A season's format in the Format card's own words (competition-settings.js); fixtures set in advance is a league as anybody means it
	function seasonFormat(key) {
		if (!key || key === 'fixed') return 'League';
		const f = TDCCompetitionDef.SEASON_FORMAT[key];
		if (f) return f.name;
		TDC.error(AREA, 'unknown season format on a league: ' + key, null, statusEl);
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

	// A day, and its time where one is set (00:00 is none)
	function day(d, withTime) {
		const time = withTime ? TDC.when.time(d) : '00:00';
		return time === '00:00' ? TDC.when.date(d) : TDC.when.date(d) + ' · ' + time;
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

	function banner(c, { venues = true } = {}) {
		const league = c.kind === 'league';
		const pic = league ? TDC.leaguePic(c.picture_path) : TDC.tournamentPic(c.picture_path);
		const game = [said(TDCMatchDef.DISCIPLINE, c.discipline, 'discipline'),
			c.team_size === 1 ? 'Singles' : c.team_size ? 'Teams of ' + c.team_size : '',
			league ? seasonFormat(c.format) : said(TDCPosterWords.FORMAT, c.format, 'format')
		].filter(Boolean).join(' · ');
		let where = null;
		if (venues && (c.venues || []).length) { where = node('span', 'cl-venues'); where.append(TDC.venueTags(c.venues)); }
		const me = [];
		if (c.i_run_it) me.push('You run this');
		if (c.needs_me) me.push('Confirm you are playing');
		else if (c.my_status) me.push(said(MINE[c.kind], c.my_status, 'place'));
		else if (!c.mine && TAKING.includes(c.status)) me.push(ENTER[c.entry_mode] || '');
		const mine = me.filter(Boolean).length ? node('span', 'cl-me' + (c.needs_me ? ' is-asked' : ''), me.filter(Boolean).join(' · ')) : null;
		const b = TDCParts.smallBanner({
			href: '/competition/?c=' + encodeURIComponent(c.id), pic, name: c.name, cls: 'cl-banner is-' + c.kind,
			lines: [c.season && c.season !== c.name ? c.season : '', whenSaid(c), where, game, mine, places(c)],
			state: TDCParts.eventState(c.status), said: statusSaid(c), mark: c.sanctioned && TDCSanctioned.mark(c.kind)
		});
		b.dataset.competition = c.id;
		b.dataset.kind = c.kind;
		b.dataset.status = c.status;
		return b;
	}

	return {
		make(c, el, options) { statusEl = el; return banner(c, options); },
		// Its status in words, as its banner reads it out (an event card's, event-card.js)
		said(c, el) { statusEl = el; return statusSaid(c); }
	};
})();

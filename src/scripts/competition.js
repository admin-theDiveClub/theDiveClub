// The tournament page (/competition/?c=<id>; docs/design/competition-page.md,
// docs/systems/competition.md). One page, in the state everyone sees it, edited
// in place through pop-up cards by whoever runs it (docs/design/in-place-
// editing.md). It draws the shared parts (scripts/parts/) from one read,
// tdc_competition_view, and reads again after every write (CLAUDE.md §5.6): it
// works out nothing the server decides.
//
// Step 1 (4 Dec): the banner and the four tiles, for whoever runs it (each
// empty part's label shown, so it can be filled), a player and someone signed
// out (an empty part left out: Claude's, 4 Dec, Q2 of the plan); the QR's card
// for everyone, the one card someone who does not run it gets (Claude's,
// accepted by UV 4 Dec, Q1). The cards that change things come with steps 2
// and 3. A tournament not visible to the public asks a stranger to sign in.
(() => {
	'use strict';
	const AREA = 'Competition';
	const statusEl = document.getElementById('mg-status');
	const bannerStep = document.getElementById('mg-sport-step');
	const rulesStep = document.getElementById('mg-rules-step');
	const id = new URLSearchParams(location.search).get('c');
	TDCCard.area = AREA;

	let view = null;        // the last answer of tdc_competition_view
	let mounted = false;    // the banner drawn once

	async function read() {
		const { data, error } = await supabaseClient.rpc('tdc_competition_view', { p_competition_id: id });
		if (error) throw error;
		return data;
	}

	// The day it is played (starts_on, YYYY-MM-DD) as a day in this browser, and
	// the time it starts (the first stage's starts_at) on the 24-hour clock, as
	// the poster shows it. Which time zone a venue's day is in is step 2's
	// question (Q6 of the plan).
	function dayOf(c, stage) {
		if (c.starts_on) { const [y, m, d] = c.starts_on.split('-').map(Number); return new Date(y, m - 1, d); }
		return stage && stage.starts_at ? new Date(stage.starts_at) : null;
	}
	const timeOf = (stage) => stage && stage.starts_at
		? new Date(stage.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
	// The series' line: a recurring tournament's series by name (Recurring when it
	// has the tournament's own name), nothing for a one-off, which is never shown
	// as a series (docs/design/competitions.md §1). What the Season name is, is
	// step 2's question (Q5 of the plan).
	function seriesLine(v) {
		if (!v.series.recurring) return '';
		return v.series.name && v.series.name !== v.competition.name ? v.series.name : 'Recurring';
	}
	// The event's QR: its short link (/T-<code>), as the follow page's
	const qrLink = (c) => c.short_code ? location.origin + '/T-' + c.short_code : location.origin + location.pathname + location.search;

	function bannerView(v) {
		const c = v.competition, stage = v.stages[0];
		if (!TDCParts.STATUS_WORDS[c.status]) throw new Error('the tournament’s status "' + c.status + '" has no words to show it by.');
		return {
			picture: TDC.pictureUrl('tournament-pictures', c.picture_path),
			name: c.name,
			series: seriesLine(v),
			day: dayOf(c, stage),
			time: timeOf(stage),
			venues: c.venues.map((x) => x.name),
			officials: v.officials,
			status: c.status,
			qr: qrLink(c),
			placeholders: c.i_run_it
		};
	}

	// The four tiles: what is chosen, over its name. A tap opens nothing yet:
	// their cards come with step 3.
	function drawTiles(v) {
		const r = v.competition.rules, stage = v.stages[0];
		if (!TDCMatchDef.WIN_CONDITION[r.win_condition_type]) throw new Error('the win condition "' + r.win_condition_type + '" has no words to show it by.');
		if (!stage) throw new Error('the tournament has no stage, so its format cannot be shown.');
		const format = TDCCompetitionDef.FORMAT[stage.format];
		if (!format) throw new Error('the format "' + stage.format + '" has no words to show it by.');
		const disc = TDCMatchDef.DISCIPLINE[r.discipline];
		if (!disc) throw new Error('the discipline "' + r.discipline + '" has no words to show it by.');
		const rule = { win_type: r.win_condition_type, target: r.win_condition_target, minutes: r.max_match_minutes };
		const win = TDCFields.winWords(rule), n = v.competition.settings.side_size, size = TDCCompetitionDef.vs(n);
		TDCFields.tiles(document.getElementById('mg-rules'), [
			{ key: 'win', picture: '<span class="mg-rule-number">' + TDCFields.winPicture(rule) + '</span>', words: win,
				said: 'Win condition: ' + win + (TDCFields.NUMBERLESS[rule.win_type] || !rule.target ? '' : ', ' + rule.target + ' frames'), open: null },
			{ key: 'discipline', picture: TDCFields.rack(r.discipline), words: disc, said: 'Discipline: ' + disc, open: null },
			{ key: 'format', picture: TDCFields.formatDrawing(stage.format), words: format, said: 'Format: ' + format, open: null },
			{ key: 'team', picture: TDCFields.sizePicture(n), words: size, said: 'Team size: ' + size, open: null }
		]);
	}

	// The QR, as large as the card, to show someone (UV, 4 Dec: "QR code should
	// just bring up the QR code so user can show to someone else"); nothing to save
	function qrCard() {
		const body = document.createElement('div');
		body.className = 'mg-card-qr';
		body.append(TDCCredits.qrSvg(qrLink(view.competition)));
		TDCCard.open('QR code', body, null);
	}
	// A tap on a part of the banner: the QR's card for everyone; the rest are
	// whoever runs it's, and come with step 2
	function onPart(part) {
		if (part === 'qr') qrCard();
	}

	async function draw(v) {
		view = v;
		document.title = v.competition.name + ' — The Dive Club';
		document.getElementById('cp-title').textContent = v.competition.name;
		bannerStep.hidden = false;
		rulesStep.hidden = false;
		try { drawTiles(v); }
		catch (e) { TDC.error(AREA, 'the win condition, discipline, format and team size could not be shown.', e, statusEl); }
		const banner = bannerView(v);
		if (mounted) { TDCBanner.draw(banner); return; }
		await TDCBanner.mount({ list: document.getElementById('mg-sports'), step: bannerStep, area: AREA, statusEl, onPart }, banner);
		mounted = true;
	}

	async function start() {
		if (!id) {
			TDC.status(statusEl, 'TDC (Error): no tournament was given. Open a tournament from its link (it ends ?c= and the tournament’s id).', 'error');
			console.error('[' + AREA + '] no ?c= in the address.');
			return;
		}
		const v = await read();
		if (!v) {
			// Not there, or not public and nobody signed in: the read says the same
			// for both, so a stranger learns nothing of an unlisted tournament
			const session = await TDC.getSession(AREA);
			if (!session) {
				TDC.status(statusEl, 'Sign in to see this tournament.', '');
				TDC.requireSession(AREA);
				return;
			}
			TDC.status(statusEl, 'TDC (Error): there is no such tournament, or it has been deleted.', 'error');
			console.error('[' + AREA + '] tdc_competition_view answered nothing for ' + id + '.');
			return;
		}
		await draw(v);
	}

	TDCLoader.hold(start().catch((e) => TDC.error(AREA, 'the tournament could not be read.', e, statusEl)), AREA);
})();

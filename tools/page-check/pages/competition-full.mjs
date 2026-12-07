// The tournament page with every part of the banner filled, on a tournament
// visible to the public (the seed's full_tournament_id: a date and time a week
// on, The Dive Club and Basil's, a referee, recurring, four confirmed). As the
// director, a player and signed out: the same banner for all three, a stranger
// included, since it is public. Then who may change what (Q1, DECISIONS 4
// Dec): the director's tap on the name opens its card; anyone else's opens
// nothing, nor does a tile, and a match opens only its summary, with no
// director's buttons. Everyone sees the players and the draw.
//
// The new UI's parts (docs/design/new-ui.md §4, 7 Dec): the places meter shows
// to all three, a button only for the director; for anyone else a tap on it,
// on a list, on the status badge or beside the standings opens nothing, and a
// match's card holds no squares. For the director alone each part that opens
// a card was outlined once as the page opened. Then See it as a player, the
// Status card's switch: the director's controls go (every tap above opens
// nothing, the players read as a player reads them), a pill says so, it holds
// through a reload (kept in the browser), and both ways back work: the pill's
// button, and the status badge, which then opens the switch alone.

// What a step's script starts with
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
// A tap that must open nothing: what it opened, if it did
const nothing = async (sel, what) => { const el = $(sel); if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(500); if (!card()) return null; const t = card().querySelector('h2').textContent; await close(); return 'a tap on ' + what + ' opened the ' + t + ' card'; };
// Every tap that is whoever runs it's, in turn: the first that opened anything
const allShut = async () => {
	for (const [sel, what] of [['.mg-sport .mg-event', 'the name'], ['.mg-sport .mg-pic', 'the picture'], ['.mg-sport .mg-when', 'the date'], ['.mg-sport .mg-venue', 'the venues'], ['.mg-sport .mg-directors', 'the co-ordinators'],
		['#mg-rules .mg-rule[data-rule=win]', 'the Win condition tile'], ['#mg-rules .mg-rule[data-rule=discipline]', 'the Discipline tile'], ['#mg-rules .mg-rule[data-rule=format]', 'the Format tile'],
		['#mg-entities .mg-places', 'the places'], ['#mg-entities .mg-entity-list[data-list=confirmed]', 'the Confirmed list'], ['#mg-entities .mg-entity-list[data-list=interested]', 'the Interested list'],
		['#mg-matches .mg-round-head', 'a round’s name'], ['#mg-matches', 'the draw’s own space']]) {
		const e = await nothing(sel, what); if (e) return e;
	}
	return null;
};
const pill = () => { const p = $('#mg-seen-as'); return p && !p.hidden && p.hasAttribute('data-shown') ? p.textContent : null; };
`;
const js = (body) => '(async () => { ' + H + body + ' })()';
const text = (sel) => 'document.querySelector(' + JSON.stringify(sel) + ').textContent';
const has = (sel, want, what) => '(() => { const t = ' + text(sel) + '; return ' + JSON.stringify(want) + '.every((w) => t.includes(w)) ? null : ' + JSON.stringify(what) + ' + " says " + JSON.stringify(t); })()';

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => [
		{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900, shot: true },
		{ name: 'the name', eval: has('.mg-details .mg-event', ['Page check full'], 'the name') },
		{ name: 'the series line', eval: has('.mg-details .mg-series', ['Recurring'], 'the series line') },
		{ name: 'the date and time', eval: '(() => { const t = ' + text('.mg-details .mg-when') + '; return /\\d+ \\w+ · 19:00/.test(t) ? null : "the date line says " + JSON.stringify(t); })()' },
		{ name: 'the venues, in order', eval: has('.mg-details .mg-venue', ['The Dive Club, Basil’s Billiards Pool Lounge'.replace('’', "'")], 'the venues line') },
		{ name: 'the director and the referee', eval: has('.mg-details .mg-directors', ['Page Check Director', 'Director', 'Player 16', 'Referee'], 'the officials') },
		{ name: 'the status', eval: has('.mg-details .mg-status', ['Open for entries'], 'the status badge') },
		{ name: 'tap the QR', click: '.mg-sport .mg-qr', wait: 450 },
		{ name: 'the QR card shown', expect: 'dialog.mg-card[open] .mg-card-qr svg' },
		{ name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 450 },
		{ name: 'a tap on the name', click: '.mg-sport .mg-event', wait: 450 },
		visitor === 'director'
			? { name: 'its card for the director', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector("#mg-name")) return "no Event name card"; d.querySelector(".cc-icon[aria-label=Close]").click(); return null; })()', wait: 450 }
			: { name: 'nothing for anyone else', eval: 'document.querySelector("dialog.mg-card[open]") ? "a card opened on the name" : null' },
		{ name: 'the players shown', eval: '(() => { const n = document.querySelectorAll("#mg-entities .mg-entity-list[data-list=confirmed] .mg-entity-display").length; return n >= 4 ? null : n + " confirmed shown"; })()' },
		{ name: 'the draw shown', eval: '(() => { const n = document.querySelectorAll("#mg-matches .mg-match.has-sides").length; return n >= 2 ? null : n + " matches drawn"; })()', shot: 'full' },
		{ name: 'a tap on a tile', click: '#mg-rules .mg-rule[data-rule=format]', wait: 450 },
		visitor === 'director'
			? { name: 'the format card for the director', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector("#mg-format-select")) return "no Format card"; d.querySelector(".cc-icon[aria-label=Close]").click(); return null; })()', wait: 450 }
			: { name: 'no tile card for anyone else', eval: 'document.querySelector("dialog.mg-card[open]") ? "a tile opened its card" : null' },
		{ name: 'a tap on a match', click: '#mg-matches .mg-match.has-sides', wait: 600 },
		visitor === 'director'
			? { name: 'the match card with its buttons', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector(".mg-mc")) return "no match card"; const b = d.querySelector(".mg-run-actions button"); d.querySelector(".cc-icon[aria-label=Close]").click(); return b ? null : "no buttons for the director"; })()', wait: 450 }
			: { name: 'the match card, no buttons', eval: '(() => { const d = document.querySelector("dialog.mg-card[open]"); if (!d || !d.querySelector(".mg-mc")) return "no match card"; const b = d.querySelector(".mg-run-actions button, input, .mg-sq-set, .mg-entry-settings"); d.querySelector(".cc-icon[aria-label=Close]").click(); return b ? "a director’s control showed: " + (b.textContent || b.className) : null; })()', wait: 450 },
		// The places: the same count for all three (the view's own), a button only for whoever runs it
		{ name: 'the places shown to everyone', eval: js(`
			const m = $('#mg-entities .mg-places'); if (!m) return 'no places over the players';
			const words = m.querySelector('.mg-sq-words').textContent;
			if (!/4 confirmed · 0 interested · no limit/.test(words)) return 'the places say ' + words;
			if (m.querySelectorAll('.mg-sq-box.is-in').length !== 4 || m.querySelectorAll('.mg-sq-box.is-open').length !== 1) return 'not four green squares and a dotted one';
			return (m.tagName === 'BUTTON') === ${visitor === 'director'} ? null : 'the places are ' + (m.tagName === 'BUTTON' ? '' : 'not ') + 'a button for the ${visitor}';`), shot: true },
		...(visitor === 'director' ? [
			// What can be tapped was outlined once as the page opened, and has gone
			{ name: 'what can be tapped was shown once', eval: js(`
				const n = Number($('.mg-page').dataset.tapCue || 0);
				if (n < 20) return 'only ' + n + ' parts were shown as ones to tap';
				return (await until(() => !$('.mg-tap-cue'), 4000)) ? null : 'the outline did not go';`) },
			{ name: 'a tap on the places opens the Confirmed card', eval: js(`
				$('#mg-entities .mg-places').click();
				if (!(await until(() => card() && card().querySelector('#mg-entry-search')))) return 'no Confirmed card';
				const head = card().querySelector('.mg-places-head .mg-places');
				await close();
				return head && /4 confirmed/.test(head.textContent) ? null : 'no places at the head of the Confirmed card';`) },
			// See it as a player: the switch on the Status card, at once
			{ name: 'See it as a player turns the controls off', eval: js(`
				if (pill()) return 'the pill shows before the switch is on';
				$('.mg-sport .mg-status').click();
				const sw = await until(() => card() && card().querySelector('#mg-as-player')); if (!sw) return 'no See it as a player on the Status card';
				if (sw.checked) return 'the switch is on to start';
				await sleep(400);
				sw.click();
				if (!(await until(() => !card() && pill()))) return 'the card did not close on a pill: ' + pill();
				await quiet();
				if (!/Seeing it as a player/.test(pill())) return 'the pill says ' + pill();
				if (localStorage.getItem('tdc.competition.as-player') !== '1') return 'not kept in the browser';
				if ($('#mg-entities .mg-places').tagName === 'BUTTON') return 'the places are still a button';
				if ($('#mg-table-list') && $('#mg-table-list').getClientRects().length && /Tap to set/.test($('#mg-table-list').textContent)) return 'the tables card still asks to be set';
				const e = await allShut(); if (e) return e;
				// A match: its summary or who plays, nothing to change
				$('#mg-matches .mg-match.has-sides').click();
				if (!(await until(() => card() && card().querySelector('.mg-mc')))) return 'no match card';
				const b = card().querySelector('.mg-run-actions button, input, .mg-sq-set, .mg-entry-settings');
				await close();
				return b ? 'a director’s control showed on a match: ' + (b.textContent || b.className) : null;`), shot: true },
			{ name: 'it holds through a reload', goto: '/competition/?c=' + seed.full_tournament_id },
			{ name: 'still as a player, nothing outlined, and the pill’s way back', eval: js(`
				if (!(await until(() => pill()))) return 'no pill after a reload';
				if ($('.mg-page').dataset.tapCue) return 'parts were outlined to tap while seen as a player';
				let e = await allShut(); if (e) return 'after a reload, ' + e;
				const back = [...$('#mg-seen-as').querySelectorAll('button')].find((x) => /Run it again/.test(x.textContent)); if (!back) return 'the pill has no way back';
				back.click();
				if (!(await until(() => !pill()))) return 'the pill stayed';
				await quiet();
				if (localStorage.getItem('tdc.competition.as-player')) return 'still kept in the browser';
				if ($('#mg-seen-as').getClientRects().length) return 'the pill still takes room on the page';
				$('.mg-sport .mg-event').click();
				if (!(await until(() => card() && card().querySelector('#mg-name')))) return 'the name’s card did not come back';
				await close();
				return $('#mg-entities .mg-places').tagName === 'BUTTON' ? null : 'the places are not a button again';`) },
			{ name: 'on again, and back by the status badge', eval: js(`
				$('.mg-sport .mg-status').click();
				let sw = await until(() => card() && card().querySelector('#mg-as-player')); if (!sw) return 'no switch on the Status card';
				if (!card().querySelector('[data-status]')) return 'the Status card lost its statuses';
				await sleep(400);
				sw.click();
				if (!(await until(() => !card() && pill()))) return 'the switch did not turn it on';
				await quiet();
				$('.mg-sport .mg-status').click();
				sw = await until(() => card() && card().querySelector('#mg-as-player')); if (!sw) return 'the status badge did not open the switch';
				if (card().querySelector('[data-status]') || !card().querySelector('.mg-card-save').hidden) return 'the statuses or Save show while seen as a player';
				if (!sw.checked) return 'the switch does not show it is on';
				await sleep(400);
				sw.click();
				if (!(await until(() => !card() && !pill()))) return 'the switch did not turn it off';
				await quiet();
				$('#mg-rules .mg-rule[data-rule=format]').click();
				if (!(await until(() => card() && card().querySelector('#mg-format-select')))) return 'the Format card did not come back';
				await close();
				return null;`) }
		] : [
			// Anyone else: nothing new to press, nothing outlined, no pill
			{ name: 'nothing outlined, no pill, no switch', eval: js(`
				await sleep(1800);
				if ($('.mg-page').dataset.tapCue || $('.mg-tap-cue')) return 'parts were outlined to tap for the ${visitor}';
				if (pill() || $('#mg-seen-as').getClientRects().length) return 'the pill shows to the ${visitor}';
				const e = await nothing('.mg-sport .mg-status', 'the status badge'); if (e) return e;
				return document.querySelector('#mg-as-player') ? 'the switch is on the page for the ${visitor}' : null;`) },
			{ name: 'no tap of whoever runs it opens anything', eval: js(`return await allShut();`) },
			{ name: 'the switch kept in a browser does nothing for someone who does not run it', eval: js(`localStorage.setItem('tdc.competition.as-player', '1'); return null;`) },
			{ name: 'reloaded with it set', goto: '/competition/?c=' + seed.full_tournament_id },
			{ name: 'the same page, no pill', eval: js(`
				if (!(await until(() => $('#mg-entities .mg-places')))) return 'the page did not come back';
				localStorage.removeItem('tdc.competition.as-player');
				return pill() ? 'a pill shows to the ${visitor}' : null;`) }
		])
	]
};

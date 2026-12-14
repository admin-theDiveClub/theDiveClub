// A team match made for itself (UV, 13 Dec; in no league or tournament): what
// whoever made it, and its captains, do to it besides scoring. The team
// scorecard (league-card.js) opens it:
//
//   TDCTeamMatch.more(m)      the More card: Discipline, Who plays, When, Delete
//   TDCTeamMatch.whoPlays(m)  who plays alone, from the card's own Add players
//
// m: { match (the row), teams { home, away: { name, players: [player…] } }, me,
//   maker (the reader made it), started (a frame is played), settled, mayDelete,
//   reread() (the card reads everything again) }
//
// The parts are the ones every match is changed with: TDCNewEvent.whoPlays,
// TDCRuleCards.discipline and .when, kept by tdc_set_match_sides,
// tdc_update_match_settings, tdc_set_match_time and tdc_delete_match.
const TDCTeamMatch = (() => {
	'use strict';
	const AREA = 'Team match';
	const line = () => TDCCard.els.status;
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
	const refused = (e) => { TDC.showSupabaseError(AREA, e, line()); return false; };

	// kept, then the card read again under the pop-up, and said there
	const keep = (m, call, said) => Promise.resolve(call).then(async () => {
		await m.reread();
		back(m);
		TDC.status(line(), said, 'success');
		return false;   // the card stays, back on More
	}, refused);
	let body = null;   // the More card's, for the match as it is now
	const back = (m) => TDCCard.turn('More', body(m), -1);

	function sides(m, onKept) {
		const who = TDCNewEvent.whoPlays({ type: 'team', home: m.teams.home.players, away: m.teams.away.players, mine: m.me, maker: m.maker,
			names: { home: m.teams.home.name, away: m.teams.away.name } });
		const page = node('div', 'ne-page');
		page.append(...who.parts);
		page.tdcSave = () => {
			const given = who.read();
			return given ? onKept(TDCCard.call('tdc_set_match_sides', Object.assign({ p_match_id: m.match.id }, given)).then(() => TDC.flushPushes())) : false;
		};
		return page;
	}

	body = (m) => {
		const page = node('div', 'mv-more-card is-team'), tiles = node('div', 'mg-rules');
		const disc = m.match.rules.discipline, words = TDCMatchDef.DISCIPLINE[disc] || 'TDC (Error)';
		TDCFields.tiles(tiles, [
			{ key: 'discipline', picture: TDCFields.rack(disc), words, said: 'Discipline: ' + words, open: m.settled ? null : () => {
				const c = TDCRuleCards.discipline(TDCRuleCards.settingsOf(m.match.rules));
				c.body.tdcBack = () => back(m);
				c.body.tdcSave = () => {
					const changes = c.read();
					return changes ? keep(m, TDCCard.call('tdc_update_match_settings', { p_match_id: m.match.id, p_rules: TDCRuleCards.rulesWith(m.match.rules, changes), p_first_break_side: null }), 'Saved.') : false;
				};
				TDCCard.turn('Discipline', c.body, 1);
			} },
			{ key: 'team', picture: TDCFields.typePicture('team'), words: 'Who plays', said: 'Who plays', open: m.settled || m.started ? null : () => {
				const p = sides(m, (call) => keep(m, call, 'Saved.'));
				p.tdcBack = () => back(m);
				TDCCard.turn('Who plays', p, 1);
			} }
		]);
		page.append(tiles);

		const when = node('button', 'mg-entry mg-entry-settings');
		when.type = 'button';
		when.dataset.noDots = '';
		const at = m.match.scheduled_at ? new Date(m.match.scheduled_at) : null;
		when.append(node('span', 'person-name', 'When'), node('span', 'person-sub', !at ? 'No time set'
			: at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
		if (m.settled) { when.setAttribute('aria-disabled', 'true'); when.tabIndex = -1; }
		else when.addEventListener('click', () => {
			const c = TDCRuleCards.whenAt(m.match.scheduled_at, AREA, line);
			c.body.tdcBack = () => back(m);
			c.body.tdcSave = () => {
				const iso = c.iso();
				return iso === false ? false : keep(m, TDCCard.call('tdc_set_match_time', { p_match_id: m.match.id, p_scheduled_at: iso })
					.then(() => { TDCNewEvent.tell(m.match.id, 'time_set'); }), iso ? 'Time saved. Everybody has been told.' : 'Time cleared.');
			};
			TDCCard.turn('When', c.body, 1);
		});
		page.append(when);

		if (m.mayDelete) {
			const del = node('button', 'btn btn-danger', 'Delete match');
			del.type = 'button';
			del.addEventListener('click', async () => {
				if (!confirm('Delete this match? Its frames go with it.')) return;
				try { await TDC.busy(del, TDCCard.call('tdc_delete_match', { p_match_id: m.match.id }), line()); } catch (e) { refused(e); return; }
				await TDCNewEvent.tell(m.match.id, 'deleted');   // awaited: the page is about to leave
				if (TDCDemo.on) TDCDemo.deleted(); else location.href = '/matches/';
			});
			page.append(del);
		}
		return page;
	};

	function more(m) {
		TDCCard.area = AREA;
		TDCCard.open('More', body(m), null);
	}
	function whoPlays(m) {
		TDCCard.area = AREA;
		const page = sides(m, (call) => Promise.resolve(call).then(async () => { await m.reread(); return true; }, refused));
		TDCCard.open('Who plays', page, page.tdcSave);
	}
	return { more, whoPlays };
})();

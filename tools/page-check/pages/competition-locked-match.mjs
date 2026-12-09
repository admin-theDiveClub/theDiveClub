// A match's card is one card for everybody (UV, 8 Dec: "Combine the directors
// controls and the match summary but keep the controls locked for
// non-directors and non-directors shouldn't see the arrows to change number
// either"; ui-list 183, 186). On the seed's first tournament (not public,
// sixteen confirmed, its draw made), as its director: the first match started
// if it is not yet, 2 typed for its first player, then See it as a player:
// the same score rows, lag and win condition, locked, no arrows on the
// numbers, a tap on a square landing on nothing, Open the match page yellow
// and live, none of the buttons that act. Then run again, and the match put
// back to not started, so the tournament is as the seed made it for the other
// checks: Clear result (which leaves it started at 0-0), a walkover (which
// takes the match off the draw), then the W/O card tapped again. The same is
// done first, in case a run before this one was stopped half way. The
// buttons are always on the card, greyed while they cannot act (ui-list 203).
import { H, js as base } from './competition-locked.mjs';
// The first match with both its players, wherever the draw shows it
const js = (body) => base("const SEL = '#mg-matches .mg-match.has-sides:not(.is-bye)'; " + body);
// The first match back to not started, by the card's own buttons
export const BACK = `
	for (let n = 0; n < 6; n++) {
		if (!card()) { $(SEL).click(); await until(card); await quiet(); }
		const live = (w) => { const b = actButton(w) || [...card().querySelectorAll('.mg-mc-hang button')].find((x) => x.textContent.trim().startsWith(w)); return b && !b.disabled ? b : null; };
		if (live('Start match')) { await close(); return null; }
		const b = card().querySelector('.mg-mc-hang button.is-on') || live('W/O to') || live('Clear result');
		if (!b) { const t = card().textContent; await close(); return 'nothing on the card to put the match back with: ' + t.slice(0, 160); }
		const was = [...card().querySelectorAll('button.mg-mc-act')].map((x) => x.dataset.key + (x.disabled ? '-' : '+') + (x.classList.contains('is-on') ? '*' : '')).join();
		b.click();
		const now = () => card() ? [...card().querySelectorAll('button.mg-mc-act')].map((x) => x.dataset.key + (x.disabled ? '-' : '+') + (x.classList.contains('is-on') ? '*' : '')).join() : was;
		if (!(await until(() => now() !== was, 15000))) { const t = b.textContent; await close(); return t + ' did nothing'; }
		await quiet();
	}
	await close();
	return 'the match is not back to not started';`;
export default {
	path: (seed) => '/competition/?c=' + seed.tournament_id,
	db: 'local',
	as: ['director'],
	dialogs: true,   // Clear result and Undo the walkover ask first; the check answers yes
	ready: '!!document.querySelector(".mg-sport.is-banner") && !!document.querySelector("#mg-matches .mg-match.has-sides")',
	steps: () => [
		{ name: 'run it (a switch left on by another check)', eval: js('return await seeAs(false);') },
		{ name: 'not started to begin with (a run stopped half way)', eval: js(BACK) },
		// A started match, as a player: the same rows, locked
		{ name: 'the director starts a match and types a score', eval: js(`$(SEL).click(); await until(card); await quiet();
			const start = actButton('Start match'); if (!start || start.disabled) { const t = card().textContent; await close(); return 'no Start match on the card: ' + t.slice(0, 120); }
			start.click();
			if (!(await until(() => card() && $('#mg-mc-home'), 12000))) return 'no score boxes after Start match';
			await quiet();
			const box = $('#mg-mc-home'); box.focus(); box.value = '2'; box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true }));
			await sleep(1100); await quiet();
			const ok = await until(() => { const sc = $(SEL + ' .mg-side-score'); return sc && sc.textContent.trim() === '2'; }, 8000);
			await close(); return ok ? null : 'the draw does not show the 2 typed';`), shot: true },
		{ name: 'seen as a player again', eval: js('return await seeAs(true);') },
		{ name: 'the started match, as a player: the same rows, locked', eval: js(`const bad = await opens(SEL, 'a started match', ['.mg-mc-card', '#mg-mc-home', '.mg-mc-lag', '.mg-mc-open.is-live'], ['.mg-run-actions', '.mg-mc-acts', '.mg-mc-hang']); if (bad) return bad;
			if ($('#mg-mc-home').value !== '2') { const v = $('#mg-mc-home').value; await close(); return 'the home box holds ' + JSON.stringify(v); }
			const go = card().querySelector('.mg-mc-open'); if (go.disabled) { await close(); return 'Open the match page is off'; }
			const probe = document.createElement('i'); probe.style.color = 'var(--color-warning)'; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
			const c = getComputedStyle(go).backgroundColor; if (c !== want) { await close(); return 'Open the match page is filled ' + c + ', not the yellow ' + want; }   // filled in its state's colour (ui-list 241)
			// A tap where a square is lands on the card's body, not on the row
			const sq = card().querySelector('.mg-sq-box'); if (!sq) { await close(); return 'no squares on the card'; }
			const at = sq.getBoundingClientRect(), hit = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);
			if (!hit || !hit.classList.contains('mg-card-body')) { await close(); return 'a tap on a square lands on ' + (hit ? hit.tagName.toLowerCase() + '.' + hit.className : 'nothing'); }
			return null;`), shot: true },
		{ name: 'the started match: closed', eval: js('await close(); return null;') },
		{ name: 'run again', eval: js('return await seeAs(false);') },
		{ name: 'the match put back to not started', eval: js(BACK) },
		{ name: 'and the draw shows no score', eval: js(`const sc = $(SEL + ' .mg-side-score'); return sc && sc.textContent.trim() ? 'the draw still shows ' + sc.textContent.trim() : null;`) }
	]
};

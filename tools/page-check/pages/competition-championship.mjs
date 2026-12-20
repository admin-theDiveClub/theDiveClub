// Add to Championship, at the foot of a tournament's Details (UV, 20 Dec;
// competition.js, championshipRow): greyed for a player, for the site owner
// (The Dive Club's owner) open. Its card lists every championship; the
// seed's, chosen already as the full tournament is in it, turns to the event
// and the season: the box and the championship's names under each, what the
// tournament is now chosen; Take it out at the foot; Back to the list. No
// writes: Save is never pressed.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
`;
const details = H + `
$('.mg-sport.is-banner').click();
if (!(await until(() => card() && card().querySelector('.mg-facts'), 3000))) return 'the Details card did not open';
`;
export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['player', 'venue-owner'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => visitor === 'player'
		? [
			{ name: 'greyed on Details', eval: `(async () => {${details}
				const row = await until(() => card().querySelector('.mg-champ-open'), 3000);
				if (!row) return 'no Add to Championship';
				await sleep(1200);
				return row.disabled ? null : 'a player can press it';
			})()`, shot: true }
		]
		: [
			{ name: 'open on Details, saying where it is', eval: `(async () => {${details}
				const row = await until(() => { const r = card().querySelector('.mg-champ-open'); return r && !r.disabled && r; }, 5000);
				if (!row) return 'the owner cannot press it';
				const sub = row.querySelector('.person-sub').textContent;
				return sub.startsWith('In Page check championship') ? null : 'its line says ' + JSON.stringify(sub);
			})()`, shot: true },
			{ name: 'every championship, its own chosen', eval: `(async () => {
				${H}
				card().querySelector('.mg-champ-open').click();
				const on = await until(() => card() && card().querySelector('h2').textContent === 'Add to Championship' && card().querySelector('.mg-choice-row .mg-size.is-on'), 3000);
				if (!on) return 'no championship chosen';
				return on.textContent.startsWith('Page check championship') ? null : 'chosen: ' + on.textContent;
			})()`, shot: true },
			{ name: 'the event and the season', eval: `(async () => {
				${H}
				card().querySelector('.mg-choice-row .mg-size.is-on').click();
				const page = await until(() => card().querySelector('h2').textContent.startsWith('Page check championship') && card().querySelector('.mg-card-body > div:last-child .field'), 3000);
				if (!page) return 'the second screen did not come';
				await sleep(500);
				const body = card().querySelector('.mg-card-body > div:last-child');
				const heads = [...body.querySelectorAll('.mg-add-head')].map((h) => h.textContent).join(', ');
				if (heads !== 'Event, Season') return 'its headings: ' + heads;
				const chosen = [...body.querySelectorAll('.mg-size.is-on')].map((b) => b.textContent);
				if (!chosen.some((t) => t.startsWith('Page check full'))) return 'the event is not chosen: ' + JSON.stringify(chosen);
				if (card().querySelector('.mg-card-save').hidden) return 'no Save';
				return body.querySelector('.mg-delete') ? null : 'no Take it out';
			})()`, shot: true },
			{ name: 'typing lets the choice go', eval: `(async () => {
				${H}
				const body = card().querySelector('.mg-card-body > div:last-child'), box = body.querySelector('.field input');
				box.value = 'Men’s Knockout';
				box.dispatchEvent(new Event('input', { bubbles: true }));
				const row = box.closest('.field').nextElementSibling;
				return row && row.querySelector('.is-on') ? 'an event is still chosen' : null;
			})()`, shot: true },
			{ name: 'Back to the championships', eval: `(async () => {
				${H}
				card().querySelector('.mg-card-back').click();
				return (await until(() => card().querySelector('h2').textContent === 'Add to Championship', 3000)) ? null : 'Back did not go back';
			})()` }
		]
};

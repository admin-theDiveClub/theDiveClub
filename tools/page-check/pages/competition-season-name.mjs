// A tournament's season name with Recurring off (UV, 8 Dec: "The season name
// on competitions never updates when I click save"; docs/ui-list.md item 181).
// The database kept the name (tdc_set_series_name) but the page drew a season
// name only while Recurring was on. As the director, on the local copy: a
// tournament made from the blank page, its season named with Recurring left
// off, the banner read after the Save and again after a reload; then the name
// emptied and the banner's part gone again. A new tournament each run (named
// "Check season …"). A league's season name is competition-league's.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = $(sel); if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const save = async () => { card().querySelector('.mg-card-save').click(); await quiet(); return (await until(() => !card(), 10000)) ? null : 'the card stayed open: ' + said(); };
const part = async (sel) => { const el = $('.mg-sport.is-banner ' + sel); if (!el) return 'no ' + sel + ' on the banner'; el.click(); return (await until(card, 3000)) ? null : 'no card opened for ' + sel; };
const banner = () => $('.mg-sport.is-banner .mg-details').textContent;
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const RUN = new Date().toISOString().slice(5, 19).replace('T', ' ');
const NAME = 'Check season ' + RUN, SEASON = 'Summer nights ' + RUN;

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: () => [
		step('create by naming it', `
			if (location.search.includes('c=')) return 'the blank page already had a tournament';
			const e = await part('.mg-event'); if (e) return e;
			set('#mg-name', ${JSON.stringify(NAME)});
			card().querySelector('.mg-card-save').click();
			return null;`, { wait: 2500 }),
		step('the page is the new tournament', `
			if (!(await until(() => location.search.includes('c=') && $('.mg-sport.is-banner .mg-event')))) return 'the page did not move to the new tournament: ' + location.search;
			await quiet();
			sessionStorage.setItem('pc.season.at', location.pathname + location.search);
			return banner().includes(${JSON.stringify(NAME)}) ? null : 'the banner says ' + banner();`),
		step('a season name, Recurring off, shows on Save', `
			let e = await part('.mg-series'); if (e) return e;
			if ($('#mg-recurring').checked) return 'Recurring is on for a new tournament';
			set('#mg-season', ${JSON.stringify(SEASON)});
			e = await save(); if (e) return e;
			return banner().includes(${JSON.stringify(SEASON)}) ? null : 'after Save the banner says ' + banner();`, { shot: true }),
		step('reload', `location.reload(); return null;`, { leaves: true }),
		step('it is still there after a reload, and on its card', `
			if (!(await until(() => $('.mg-sport.is-banner .mg-event')))) return 'the page did not come back';
			await quiet();
			if (!banner().includes(${JSON.stringify(SEASON)})) return 'after a reload the banner says ' + banner();
			const e = await part('.mg-series'); if (e) return e;
			if ($('#mg-season').value !== ${JSON.stringify(SEASON)}) return 'the card holds "' + $('#mg-season').value + '"';
			return $('#mg-recurring').checked ? 'Recurring turned itself on' : null;`),
		step('emptied, the season is gone again', `
			set('#mg-season', '');
			const e = await save(); if (e) return e;
			return banner().includes(${JSON.stringify(SEASON)}) ? 'the banner still says ' + banner() : null;`)
	]
};

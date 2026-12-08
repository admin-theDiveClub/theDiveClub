// A venue changed in place (docs/design/new-ui.md §6, P7), on the local copy:
//   director    an admin of The Dive Club (seed.mjs): the picture, the names,
//               About, a day of the week, the two notes and each icon open
//               their cards; Where and About kept on Save and read again; a
//               day's hours on the hour bar, a morning opening (10:00 to
//               02:00) kept and drawn at both ends of that day's bar; a table
//               added with the + and the last one taken off, each at once; a
//               phone number on its icon's card; Details from the banner's
//               empty space; no Settings tab.
//   player      Billiard Café (Randpark Ridge), which they do not manage: the
//               week strip (11:00 to 02:00 at both ends of a day's bar) and
//               the tables as outlines, nothing opening but Details; then the
//               Affiliate Clubs list as small banners.
//   signed out  the same as the player.
// What it leaves on The Dive Club: where it is, About, Monday's hours, two or
// more tables, a phone number. Re-run as often as wanted.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const save = async () => { card().querySelector('.mg-card-save').click(); await quiet(); return (await until(() => !card(), 8000)) ? null : 'the card stayed open: ' + said(); };
const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const opens = async (el, words) => { await close(); if (!el) return 'nothing to tap for ' + words; el.click(); if (!(await until(card, 3000))) return 'no card opened for ' + words; return title() === words ? null : 'the card is titled ' + title() + ', not ' + words; };
const read = async () => { const id = new URLSearchParams(location.search).get('v'); const { data, error } = await supabaseClient.rpc('tdc_venue', { p_venue_id: id }); if (error) throw new Error(error.message); return data; };
const tables = () => $$('#v-tables .mg-table-box:not(.venue-table-add)').length;
const nothing = async (sel, what) => { const el = $(sel); if (!el) return null; el.click(); await sleep(450); if (!card()) return null; const t = title(), details = !!card().querySelector('.mg-facts') && card().querySelector('.mg-card-save').hidden; await close(); return details ? null : 'a tap on ' + what + ' opened the ' + t + ' card'; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const manager = () => [
	{ name: 'the venue', expect: '#venue:not([hidden]) #v-hero', shot: 'full' },
	step('no Settings tab', `return $('#venue-nav, #venue-nav-admin, #settings') ? 'the Settings tab is still on the page' : null;`),
	step('seven icons, each a button', `const n = $$('#v-corner button.venue-icon').length; return n === 7 ? null : n + ' icon buttons';`),
	step('the week strip, each day a button', `const n = $$('#v-hours button.mg-week-day').length; return n === 7 ? null : n + ' day buttons on the strip';`),

	step('Where: opens from the names', `return await opens($('#v-names'), 'Where');`, { shot: true }),
	step('Where: kept and read again', `
		const boxes = card().querySelectorAll('input');
		if (boxes.length !== 4) return boxes.length + ' fields on Where';
		set(boxes[0], 'C5, The Gantry'); set(boxes[1], 'Lonehill, Fourways'); set(boxes[2], 'Johannesburg');
		const e = await save(); if (e) return e;
		const v = await read();
		if (v.address !== 'C5, The Gantry' || v.area !== 'Lonehill, Fourways' || v.city !== 'Johannesburg') return 'the database holds ' + JSON.stringify([v.address, v.area, v.city]);
		return $('#v-place').textContent === 'Lonehill, Fourways, Johannesburg' ? null : 'the banner says ' + $('#v-place').textContent;`),
	step('Where: a link that is not https is refused', `
		const e0 = await opens($('#v-names'), 'Where'); if (e0) return e0;
		set(card().querySelectorAll('input')[3], 'not a link');
		card().querySelector('.mg-card-save').click(); await sleep(600);
		if (!card()) return 'the card closed on a bad link';
		const words = said(); set(card().querySelectorAll('input')[3], ''); await close();
		return /not written as it should be/.test(words) ? null : 'the card said: ' + words;`),

	step('About: kept and read again', `
		const e0 = await opens($('#v-about-box'), 'About'); if (e0) return e0;
		set(card().querySelector('textarea'), 'A pool lounge in Lonehill. Page check.');
		const e = await save(); if (e) return e;
		return (await read()).description === 'A pool lounge in Lonehill. Page check.' && $('#v-about').textContent === 'A pool lounge in Lonehill. Page check.' ? null : 'About reads ' + $('#v-about').textContent;`),

	step('Picture: its card', `return await opens($('#v-pic'), 'Picture');`, { shot: true }),

	step('Monday: closed first', `
		const e0 = await opens($('#v-hours [data-day="0"]'), 'Monday'); if (e0) return e0;
		const shut = card().querySelector('.mg-hours-closed');
		if (shut.getAttribute('aria-pressed') !== 'true') { shut.click(); const e = await save(); if (e) return e; }
		else await close();
		return (await read()).hours.some((h) => h.day === 1) ? 'Monday still has hours' : null;`),
	step('Monday: opened, the opening dragged to the morning', `
		const e0 = await opens($('#v-hours [data-day="0"]'), 'Monday'); if (e0) return e0;
		card().querySelector('.mg-hours-closed').click();
		const from = () => card().querySelector('.mg-hours-handle.is-from');
		if (!from()) return 'no handle on an opened day';
		if (from().getAttribute('aria-valuetext') !== '14:00') return 'an opened day starts at ' + from().getAttribute('aria-valuetext');
		for (let i = 0; i < 8; i++) from().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
		const to = card().querySelector('.mg-hours-handle.is-to');
		if (from().getAttribute('aria-valuetext') !== '10:00' || to.getAttribute('aria-valuetext') !== '02:00') return 'the handles say ' + from().getAttribute('aria-valuetext') + ' to ' + to.getAttribute('aria-valuetext');
		const fills = card().querySelectorAll('.mg-hours-track .mg-hours-fill').length;
		return fills === 2 ? null : fills + ' fills for a morning opening (two: the bar\\'s start to 02:00, and 10:00 to its far end)';`, { shot: true }),
	step('Monday: kept and read again', `
		const e = await save(); if (e) return e;
		const mon = (await read()).hours.filter((h) => h.day === 1);
		if (mon.length !== 1 || mon[0].opens !== '10:00' || mon[0].closes !== '02:00') return 'the database holds ' + JSON.stringify(mon);
		const day = $('#v-hours [data-day="0"]');
		if (day.getAttribute('aria-label') !== 'Monday: 10:00 to 02:00') return 'the strip says ' + day.getAttribute('aria-label');
		return day.querySelectorAll('.mg-hours-fill').length === 2 ? null : 'Monday is not drawn at both ends of its bar';`, { shot: { of: '#v-hours-box' } }),
	step('the other days as they were', `
		const before = (await read()).hours.filter((h) => h.day !== 1).length;
		const e0 = await opens($('#v-hours [data-day="1"]'), 'Tuesday'); if (e0) return e0;
		await close();
		return (await read()).hours.filter((h) => h.day !== 1).length === before ? null : 'opening a day changed the week';`),

	step('Hours note: its card', `return await opens($('#v-hours-note'), 'Hours note');`),
	step('Tables note: its card', `return await opens($('#v-tables-note'), 'Tables note');`),
	step('a table added with the +', `
		await close();
		const n = tables();
		$('#v-tables [data-act=more]').click(); await quiet();
		if (!(await until(() => tables() === n + 1))) return 'the row holds ' + tables() + ' after the +, from ' + n;
		return (await read()).table_count === n + 1 ? null : 'the database holds ' + (await read()).table_count;`),
	step('another', `
		const n = tables();
		$('#v-tables [data-act=more]').click(); await quiet();
		return (await until(() => tables() === n + 1)) ? null : 'the row holds ' + tables();`, { shot: { of: '#v-tables-box' } }),
	step('the last one taken off', `
		const n = tables();
		$('#v-tables [data-act=less]').click(); await quiet();
		if (!(await until(() => tables() === n - 1))) return 'the row holds ' + tables() + ' after the tap, from ' + n;
		return (await read()).table_count === n - 1 ? null : 'the database holds ' + (await read()).table_count;`),

	step('Phone: its icon, its card, kept', `
		const e0 = await opens($('#v-corner [data-contact=phone]'), 'Phone'); if (e0) return e0;
		set(card().querySelector('input'), '+27 82 123 4567');
		const e = await save(); if (e) return e;
		if ((await read()).phone !== '+27 82 123 4567') return 'the database holds ' + (await read()).phone;
		return $('#v-corner [data-contact=phone]').classList.contains('is-unset') ? 'the phone icon is still faint' : null;`),
	step('Phone: the card offers the call', `
		const e0 = await opens($('#v-corner [data-contact=phone]'), 'Phone'); if (e0) return e0;
		const a = card().querySelector('.venue-card-open a');
		return a && a.getAttribute('href') === 'tel:+27821234567' ? null : 'no Call on the card';`, { shot: true }),
	step('an icon not set is faint', `await close(); return $('#v-corner [data-contact=facebook_url]').classList.contains('is-unset') ? null : 'Facebook is drawn as set';`, { shot: { of: '#v-hero' } }),

	step('Details: the banner\'s empty space', `
		await close();
		$('#v-hero').click();
		if (!(await until(() => card() && card().querySelector('.mg-facts'), 3000))) return 'Details did not open';
		if (!card().querySelector('.mg-card-save').hidden) return 'Details has a Save';
		const words = card().querySelector('.mg-facts').textContent;
		return /Mon 10:00 – 02:00/.test(words) && /\\+27 82 123 4567/.test(words) ? null : 'Details reads ' + words;`, { shot: true }),
	step('close', `await close(); return null;`),
	{ name: 'reload', eval: 'location.reload(), null', leaves: true },
	{ name: 'after a reload', expect: '#venue:not([hidden]) #v-hours [data-day="0"] .mg-hours-fill', shot: 'full' }
];

const plain = (seed) => [
	{ name: 'the venue', expect: '#venue:not([hidden]) #v-hero', shot: 'full' },
	step('the strip, no buttons', `
		if ($$('#v-hours .mg-week-day[data-day]').length !== 7) return 'no week strip';
		if ($('#v-hours button')) return 'a day is a button for somebody who does not manage the venue';
		const tue = $('#v-hours [data-day="1"]');
		if (tue.getAttribute('aria-label') !== 'Tuesday: 11:00 to 02:00') return 'Tuesday says ' + tue.getAttribute('aria-label');
		return tue.querySelectorAll('.mg-hours-fill').length === 2 ? null : 'a morning opening is not drawn at both ends of its day\\'s bar';`, { shot: { of: '#v-hours-box' } }),
	step('the tables, no buttons', `
		if (tables() !== 20) return tables() + ' table outlines for 20 tables';
		return $('#v-tables button') ? 'a table is a button for somebody who does not manage the venue' : null;`, { shot: { of: '#v-tables-box' } }),
	step('icons are links', `return $('#v-corner button') ? 'an icon is a button' : null;`),
	step('nothing of the manager\'s opens', `
		for (const [sel, what] of [['#v-pic', 'the picture'], ['#v-about-box', 'About'], ['#v-hours [data-day="0"]', 'Monday'], ['#v-hours-note', 'the hours note'], ['#v-tables-note', 'the tables note'], ['#v-tables .mg-table-box', 'a table']]) {
			const e = await nothing(sel, what); if (e) return e;
		}
		return null;`),
	step('the names open Details', `
		$('#v-names').click();
		if (!(await until(() => card() && card().querySelector('.mg-facts'), 3000))) return 'Details did not open from the names';
		const bad = card().querySelector('input, textarea') ? 'Details has a field' : null;
		return bad;`, { shot: true }),
	step('close', `await close(); return null;`),
	{ name: 'Affiliate Clubs', goto: '/venues/', expect: '#venue-list .mg-small.venue-card', wait: 300, shot: 'full' },
	step('a small banner each', `
		const n = $$('#venue-list .mg-small.venue-card').length;
		if (n < 4) return n + ' clubs listed';
		const dive = $$('#venue-list .mg-small.venue-card').find((a) => /The Dive Club/.test(a.textContent));
		return dive && dive.getAttribute('href').includes(${JSON.stringify(seed.venue_id)}) ? null : 'The Dive Club is not on the list';`),
	step('the search filters', `
		const box = $('#venue-search'); if (!box) return 'no search box';
		box.value = 'randpark'; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(200);
		return $$('#venue-list .mg-small.venue-card').length === 1 ? null : $$('#venue-list .mg-small.venue-card').length + ' clubs match randpark';`)
];

export default {
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	path: (seed, visitor) => '/venues/?v=' + (visitor === 'director' ? seed.venue_id : seed.venue_plain_id),
	ready: '!document.getElementById("venue").hidden',
	steps: (seed, visitor) => (visitor === 'director' ? manager() : plain(seed))
};

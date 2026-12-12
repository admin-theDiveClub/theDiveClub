// The site's pool table on every page that has one (UV, 8 Dec; docs/ui-list.md
// item 194; scripts/pool-table.js), on the local copy: the home page, a
// finished match, a team night's card, a venue, a tournament's poster, its TV
// page and the wallpaper's preview (/sandbox/wallpaper/edit/, the wallpaper's
// own drawing; the wallpaper itself needs a wallpaper's link), whose own colours,
// set round the table, reach the balls too (UV, 9 Dec: "All should be using one
// source"). On each: the table is the sport icon's (a .pt-table), sized, with
// its balls' canvas, its shadows as the tournament page's table casts them (UV, 9 Dec); nothing of the old tables is left (hero.js's canvas in the
// stage, banner-table.js); a stage has told the page where its cloth is; a
// banner's table keeps inside the banner, with no markings, and a banner at the
// very top of its card has the card's side padding above it.
// A picture of each is kept. It presses nothing and changes nothing in the
// database.
//
//   node tools/page-check/check.mjs pool-tables [--engine webkit]

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const old = () => typeof TDCBannerTable !== 'undefined' ? 'banner-table.js is still loaded'
	: typeof TDCHero !== 'undefined' || !!document.querySelector('script[src*="/hero.js"]') ? 'hero.js is still loaded'
	: !$$('.sport-icon .si-shade > .si-cast:first-child').some((p) => p.getAttribute('d')) ? 'the table casts no shadows (UV, 9 Dec: the table of the tournament page, shadows and all)'
	: $$('canvas').some((c) => !c.classList.contains('si-balls') && c.closest('#hero-stage, .banner-wrap')) ? 'an old table\\'s canvas is still on the page' : null;
const sized = (svg) => { const r = svg.getBoundingClientRect(); return r.width > 40 && r.height > 40; };
`;
// A stage's table (#hero-stage): drawn, and its cloth told to the page
const stage = `
	const el = await until(() => $('#hero-stage .sport-icon.pt-table'));
	if (!el) return 'no table in the stage';
	if (!(await until(() => sized(el) && $('#hero-stage').heroBed))) return 'the table has no size, or has not said where its cloth is';
	const bed = $('#hero-stage').heroBed, box = $('#hero-stage').getBoundingClientRect();
	if (!(bed.right - bed.left > 40 && bed.bottom - bed.top > 40 && bed.left >= 0 && bed.top >= 0 && bed.right <= box.width + 1 && bed.bottom <= box.height + 1)) return 'the cloth is not inside the stage: ' + JSON.stringify(bed);
	if (!$('.si-balls')) return 'no canvas for the balls';
	return old();
`;
// A banner's table ([data-banner-table]): drawn round it, inside its sides
const banner = `
	const el = await until(() => $('[data-banner-table]'));
	if (!el) return 'no banner marked data-banner-table';
	const wrap = el.closest('.banner-wrap');
	if (!wrap) return 'no wrapper round the banner';
	const svg = await until(() => { const s = wrap.querySelector('.sport-icon.pt-table'); return s && sized(s) ? s : null; });
	if (!svg) return 'no table round the banner';
	await sleep(600);
	// The pockets' holes are the table's outer edge: none past the banner's own
	const b = el.getBoundingClientRect();
	const out = $$('.banner-wrap .si-hole').map((h) => h.getBoundingClientRect()).filter((r) => r.width > 0 && (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1));
	if (out.length) return out.length + ' pocket(s) reach past the banner';
	if (!el.style.getPropertyValue('--banner-in-x')) return 'the banner was not told how far in its cushions are';
	// At the very top of its card, the gap above it is the card's side padding (UV, 24 Nov)
	const card = el.closest('.tdc-card');
	if (card) {
		const cs = getComputedStyle(card), padT = parseFloat(cs.paddingTop) || 0, padS = parseFloat(cs.paddingLeft) || 0;
		const gap = wrap.getBoundingClientRect().top - card.getBoundingClientRect().top - card.clientTop;
		if (gap < padT + 1 && Math.abs(gap - padS) > 1.5) return 'the gap above the banner is ' + gap.toFixed(1) + 'px, not the ' + padS + 'px at the sides of its card';
	}
	if (wrap.querySelector('.si-mark:not(.si-hole)') && getComputedStyle(wrap.querySelector('.si-mark:not(.si-hole)')).display !== 'none') return 'the markings show on the banner';
	return old();
`;
// The wallpaper's preview: its colours set round the table reach the balls (a red
// white ball's spots appear on the balls' canvas), then are put back
const wallpaper = stage.replace('\treturn old();\n', `
	const st = $('#hero-stage'), scope = st.parentElement, cv = $('.si-balls');
	const red = () => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 70 && d[i + 2] < 70 && d[i + 3] > 100) return true; return false; };
	if (red()) return 'the balls are red before any colour was set';
	scope.style.setProperty('--color-warning', 'rgb(255, 0, 0)');
	st.dispatchEvent(new Event('tdc-hero-colours'));
	const took = await until(red, 8000);
	scope.style.removeProperty('--color-warning');
	st.dispatchEvent(new Event('tdc-hero-colours'));
	if (!took) return 'the balls did not take the colour set round the table';
	return old();
`);
// One banner by its selector, where a page holds more than one (the match page: the team card's, hidden, and the stage's)
const bannerAt = (sel) => banner.replace("$('[data-banner-table]')", '$(' + JSON.stringify(sel) + ')');
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const at = (name, path, body, extra) => [{ name: 'open ' + name, goto: path, wait: 1800 }, step(name, body, Object.assign({ shot: true }, extra || {}))];

export default {
	db: 'local',
	as: ['player'],
	path: () => '/',
	ready: '!!document.querySelector(".sport-icon")',   // the home page, only to start from (no pool table on it since 12 Dec)
	steps: (seed) => [
		...at('a finished match', '/match/?m=' + seed.match_done_id, bannerAt('#mv-new-scores')),   // the new stage's table since 9 Dec (the post-match page)
		...at('a team night card', '/match/?m=' + seed.card_match_id, banner),
		...at('a venue', '/venues/?v=' + seed.venue_plain_id, banner, { shot: 'full' }),
		...at('a tournament poster', '/tournaments/poster/?t=' + seed.full_tournament_id, banner, { shot: 'full' }),
		...at('the TV page', '/competition/tv/?c=' + seed.full_tournament_id, stage),
		...at('the wallpaper preview', '/sandbox/wallpaper/edit/', wallpaper)
	]
};

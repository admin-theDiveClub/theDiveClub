// The home page (started again 12 Dec), on the local copy, signed out and as a
// player alike: the moving sport icons of /sandbox/manage/, all lying down at one
// height and one length, moving; a tap on one fills the screen with it (stood upright where the screen is
// taller than wide) and another, or Escape, puts it back; in rows across the page, split evenly, each sport's
// name on it, gone while it is open; on each sport with rules (pool, snooker, padel, soccer)
// the four event cards once it is full (their place measured on pool), none on racing; then the footer, and
// nothing of the old page (the pool table, the star, the affiliate banner, the
// pills on the cloth). The page scrolls and the bar hides and comes back with it.
// Nothing scrolls sideways. The pool table holds the event cards and the four far ones and
// nothing else: the clubs and the feed were taken off it on 18 Dec (home.js), and with them
// these steps (who you follow, the clubs, a club's pop-up and calendar; how the two shared
// the table is home-share's, retired). It changes nothing in the database.
// Both also read where a sign-in may send somebody afterwards (TDC.safeNext,
// ?next=; audit B3, 8 Dec): a page of this site, never another site, however
// the address is dressed (a backslash, a tab, two slashes).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
// The lines drawn reach the screen's edges less the room's margin, upright on a tall one; the rest is gone
const filled = (btn) => {
	const r = document.querySelector('#home-room').getBoundingClientRect();
	let l = 1e9, t = 1e9, rt = -1e9, b = -1e9;
	[btn, $('#home-over')].flatMap((e) => [...e.querySelectorAll('.si-edge, .si-cage')]).forEach((p) => { const q = p.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); rt = Math.max(rt, q.right); b = Math.max(b, q.bottom); });
	const off = [l - r.left, t - r.top, r.right - rt, r.bottom - b].map(Math.round);
	if (off.some((x) => Math.abs(x) > 3)) return 'it is off the edges by ' + off.join(', ');
	if (r.width < innerWidth - 30 || r.height < innerHeight - 30) return 'the room is ' + r.width + 'x' + r.height;
	const turn = btn.querySelector('.si-body').getAttribute('transform');
	if (!!turn !== r.width > r.height) return 'on ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' its turn is ' + turn;
	const seen = [...document.querySelectorAll('.site-nav, #home-sports .mg-sport:not(.is-full)')].filter((el) => getComputedStyle(el).opacity !== '0' || !el.inert);
	if (seen.length) return 'still on the screen: ' + seen.map((el) => el.className).join(', ');
	return document.documentElement.scrollWidth > innerWidth ? 'it scrolls sideways' : null;
};
// A pocket's width, or the track's, in px: the same in the row and filling the screen, and a
// pocket twice as wide as a ball (UV, 12 Dec)
const crossOf = (btn) => [...btn.querySelectorAll('.si-mark:not(.si-hole)')].slice(-2).map((m) => { const b = m.getBoundingClientRect(); return Math.max(b.width, b.height); });
const thin = (btn) => {
	const hole = btn.querySelector('.si-hole'), start = btn.querySelector('[data-sport=racing] .si-mark');
	if (hole) return Math.round(hole.getBoundingClientRect().width * 2) / 2;
	if (!start) return null;
	const b = start.getBoundingClientRect();
	return Math.round(Math.max(b.width, b.height));
};
// The event cards: in the baulk, upright a row and lying down a column
const cardsOff = () => {
	const at = [...document.querySelectorAll('#home-cards > .mg-rule')].map((c) => c.getBoundingClientRect()), r = document.querySelector('#home-room').getBoundingClientRect();
	const marks = [...document.querySelectorAll('.mg-sport.is-full .si-mark:not(.si-hole)')].map((m) => { const b = m.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
	if (document.querySelector('#home-cards :is(h1, h2, h3)')) return 'there is a heading';
	const arm = Math.max(...crossOf(document.querySelector('.mg-sport.is-full'))) / 2;
	const up = r.height > r.width, line = marks[0], cross = marks[marks.length - 1];
	const near = (x, y, by) => Math.abs(x - y - by) < 1.5;
	const far = [...document.querySelectorAll('.home-far .mg-rule')].map((c) => c.getBoundingClientRect());
	if (far.length !== 4 || new Set(far.map((c) => Math.round(up ? c.top : c.left))).size !== 1) return 'the far cards are not four in a line';
	if (up ? !near(cross[1], far[0].bottom, 8) || far[0].top < r.top + 10 || far[0].top > r.top + 24 : !near(far[0].left, cross[0], 8) || far[0].right > r.right - 10 || far[0].right < r.right - 20) return 'the far cards do not fill the space past the cross';
	if (r.height > r.width) {
		if (new Set(at.map((c) => Math.round(c.top))).size !== 1) return 'the cards are not in a row';
		return !near(at[0].top, line[1], 8) || at[0].bottom > r.bottom - 10 || at[0].bottom < r.bottom - 20 ? 'the cards do not fill the baulk' : null;
	}
	if (new Set(at.map((c) => Math.round(c.left))).size !== 1) return 'the cards are not in a column';
	if (at[0].right > marks[0][0] || at[0].right < marks[0][0] - 12) return 'the cards do not fill the baulk';
	return at[3].bottom > r.bottom - 10 ? 'the cards run over the cushion' : null;
};
// A finger at a place, as a phone sends it: an Event with touches (WebKit on a laptop has no Touch to make)
const finger = (el, type, y) => { const e = new Event(type, { bubbles: true, cancelable: true }); e.touches = type === 'touchend' ? [] : [{ clientX: 100, clientY: y }]; el.dispatchEvent(e); return e; };
const shown = (el) => !!el && !el.hidden && el.getBoundingClientRect().width > 0;
`;
const H2 = H;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H2 + body + ' })()' }, extra || {});

export default {
	db: 'local',
	as: ['signed-out', 'player'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: (seed, visitor) => [
		{ name: 'the first screen', wait: 1500, shot: true },
		step('the icons, one size, and nothing of the old page', `
			const svgs = [...document.querySelectorAll('#home-sports .sport-icon:not(.si-top)')];
			if (svgs.length !== TDCSportIcons.keys.length) return svgs.length + ' icons, not ' + TDCSportIcons.keys.length;
			const size = svgs.map((s) => { const b = s.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height); });
			if (new Set(size).size !== 1) return 'the icons are not one size: ' + size.join(', ');
			const old = ['#hero-stage', '.home-scroll', '#hc-star', '.site-partners', '#home-install', '#home-live', '#home-qr'].filter((s) => $(s));
			if (old.length) return 'still on the page: ' + old.join(', ');
			return document.querySelector('.site-footer') ? 'a footer is on the page' : null;`),
		step('in rows split evenly, each with its name in grey, all starting at the middle line, the same gap from it as from the line under it', `
			const btns = [...document.querySelectorAll('#home-sports .mg-sport')], at = btns.map((b) => b.getBoundingClientRect());
			const tops = at.map((r) => Math.round(r.top)), rows = [...new Set(tops)].map((t) => tops.filter((x) => x === t).length).join('+');
			if (!['5', '3+2', '2+2+1', '1+1+1+1+1'].includes(rows)) return 'the rows are ' + rows;
			const last = at[parseInt(rows, 10) - 1];
			if (at[0].left > 24 || document.documentElement.clientWidth - last.right > 24) return 'the first row does not fill the page';
			await document.fonts.ready;
			const bottom = (b, s, i) => [...b.querySelectorAll(s)][i].getBoundingClientRect().bottom, under = [
				// A table's marks reach its cushion, where a pocket stands out past it
				(b) => bottom(b, '.si-mark:not(.si-hole)', 3), (b) => bottom(b, '.si-mark:not(.si-hole)', 0), (b) => bottom(b, '.si-top .si-edge', 0), (b) => bottom(b, '.si-top .si-edge', 0), (b) => bottom(b, '.si-top .si-edge', 1)];
			const off = btns.map((b, i) => {
				const n = b.querySelector('.home-name'), r = n.getBoundingClientRect(), s = getComputedStyle(n), size = parseFloat(s.fontSize);
				const gaps = [r.left - at[i].left - at[i].width / 2, under[i](b) - r.bottom];
				if (gaps.some((g) => Math.abs(g - size) > 1.5)) return n.textContent + ' is ' + gaps.map((g) => g.toFixed(1)).join(' and ') + ' off its lines, not ' + size;
				return s.color === getComputedStyle(b.querySelector('.si-mark')).stroke && s.opacity === '1' ? '' : n.textContent + ' is not in the grey of the markings';
			}).filter(Boolean);
			return off.join(', ') || null;`),
		step('the icons move', `
			const dots = () => [...document.querySelectorAll('#home-sports .mg-frame')].map((f) => f.querySelectorAll('.si-live').length + '|' + [...f.querySelectorAll('.si-live')].map((e) => e.outerHTML).join(''));
			const a = dots(); await sleep(1500); const b = dots();
			const still = a.filter((x, i) => x === b[i]).length;
			return still ? still + ' icons did not move' : null;`),
		...['cue_sports', 'snooker', 'padel', 'soccer', 'racing'].flatMap((key, i) => [
			step(key + ': a tap fills the screen', `
				const btn = document.querySelectorAll('#home-sports .mg-sport')[${i}];
				btn.scrollIntoView({ block: 'center' }); await sleep(100);
				window.homeWas = { y: scrollY, at: [...document.querySelectorAll('#home-sports .mg-sport')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join(); }).join(' '), wide: document.documentElement.clientWidth };
				const was = thin(btn), cross = crossOf(btn); btn.click(); await sleep(1100);
				if (${i} === 0 && crossOf(btn).some((c, n) => Math.abs(c - cross[n]) > 1.5)) return 'the cross was ' + cross + ' and is ' + crossOf(btn);
				const off = filled(btn); if (off) return off;
				if (getComputedStyle(btn.querySelector('.home-name')).opacity !== '0') return 'its name is still there';
				const now = thin(btn);
				if (${i} < 2 && Math.abs(now - 2 * TDCSportIcons.ball) > 0.5) return 'a pocket is ' + now + 'px, its balls ' + TDCSportIcons.ball;
				return Math.abs(now - was) <= 1 ? null : 'its pockets or its track were ' + was + 'px and are ' + now;`),
			step(key + ': its event cards', `
				const box = $('#home-cards'); await sleep(500);
				if (${i} > 3) return getComputedStyle(box).visibility === 'hidden' ? null : 'it shows cards on a sport with no rules';
				const words = [...box.querySelectorAll('.mg-rule-name')].map((n) => n.textContent).join();
				if (words !== 'New 1 : 1 Match,New Team Match,Run a Tournament,Run a League,Players,Tournaments,Leagues,Coaching and Officials') return 'the cards are ' + words;
				if (getComputedStyle(box).opacity !== '1') return 'the cards did not fade in';
				const z = (el) => Number(getComputedStyle(el).zIndex);
				if (!$('#home-over .si-top') || z($('#home-over')) <= z(box)) return 'the balls are not over the cards';
				const off = ${i} ? null : cardsOff(); if (off) return off;   // the other sports' cards lie in their own corners (home.js, 17 Dec)
				const cut = [...box.querySelectorAll('.mg-rule:not(.is-cut, .is-cut2)')].filter((c) => c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1);
				return cut.length ? cut.length + ' cards are too narrow for their words' : null;`),
			{ name: key + ' full', shot: true },
			...(i ? [] : [
				{ name: 'turned on its side', window: [900, 420], wait: 700 },
				step('turned: it fills that too', 'return filled($("#home-sports .mg-sport")) || cardsOff();'),
				{ name: 'pool full, turned', shot: true },
				{ name: 'turned back', window: 'back', wait: 700 },
				step('turned back: filled again', 'return filled($("#home-sports .mg-sport")) || cardsOff();'),
				step('a finger pulling down: the table, the balls and the cards come with it', `
					const el = $('#home-cards > .mg-rule'), all = () => [$('.mg-sport.is-full .si-edge, #home-over .si-edge'), $('#home-over .si-top'), el, $('.home-far')].map((p) => p.getBoundingClientRect().top), was = all();
					finger(el, 'touchstart', 200); finger(el, 'touchmove', 210);
					if (!finger(el, 'touchmove', 310).defaultPrevented) return 'the page may scroll under the finger';
					const by = all().map((t, i) => Math.round(t - was[i]));
					return by.some((d) => d !== 100) ? 'pulled 100px they moved ' + by.join(', ') : null;`),
				{ name: 'pool pulled down', shot: true },
				step('let go early it springs back', `
					finger($('#home-cards > .mg-rule'), 'touchend'); await sleep(400);
					return filled($('#home-sports .mg-sport')) || cardsOff();`),
				step('pulled further it closes, and a tap opens it again', `
					const btn = $('#home-sports .mg-sport');
					finger(btn, 'touchstart', 100); finger(btn, 'touchmove', 110); finger(btn, 'touchmove', 260); finger(btn, 'touchend'); await sleep(1100);
					if (btn.classList.contains('is-full')) return 'it is still open';
					if ([btn.querySelector('.mg-frame'), $('#home-over'), $('#home-cards')].some((p) => p.style.translate) || document.body.dataset.pull) return 'something of the pull is left';
					const at = [...document.querySelectorAll('#home-sports .mg-sport')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join(); }).join(' ');
					if (at !== homeWas.at) return 'the row was ' + homeWas.at + ' and is ' + at;
					btn.click(); await sleep(1600); return filled(btn) || cardsOff();`)
			]),
			step(key + ': ' + (i % 2 ? 'Escape' : 'another tap') + ' puts it back where it was', `
				const btn = document.querySelectorAll('#home-sports .mg-sport')[${i}];
				if (${i % 2}) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); else if (${i === 0}) $('#home-cards').click(); else btn.click();   // the pool table: the room between its cards is the table's
				await sleep(1100);
				if (btn.classList.contains('is-full') || btn.getAttribute('aria-expanded') !== 'false') return 'it is still open';
				if (getComputedStyle($('#home-cards')).visibility !== 'hidden') return 'the cards are still there';
				if ($('#home-over').children.length || !btn.querySelector('.si-top')) return 'its balls are not back in its button';
				const at = [...document.querySelectorAll('#home-sports .mg-sport')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join(); }).join(' ');
				if (at !== homeWas.at) return 'the row was ' + homeWas.at + ' and is ' + at;
				const r = btn.getBoundingClientRect(), low = r.top + r.height / 2 - innerHeight / 2, most = document.documentElement.scrollHeight - innerHeight;
				if (Math.abs(low) > 2 && !(low < 0 && scrollY < 1) && !(low > 0 && scrollY > most - 2)) return 'the page did not go with it: ' + Math.round(low) + 'px off the middle, scrolled ' + scrollY;
				if (document.activeElement !== btn) return 'the focus is not on it';
				if (!(await until(() => getComputedStyle(btn.querySelector('.home-name')).opacity === '1', 1000))) return 'its name did not come back';
				const size = [...document.querySelectorAll('#home-sports .sport-icon')].map((s) => { const b = s.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height); });
				if (new Set(size).size !== 1) return 'the icons are not one size: ' + size.join(', ');
				if (document.querySelector('[inert]') && [...document.querySelectorAll('.site-nav[inert], .mg-sport[inert]')].length) return 'the page is still shut off';
				if (getComputedStyle($('.site-nav')).opacity !== '1' || document.documentElement.style.overflow) return 'the page did not come back';
				scrollTo(0, 0);`)
		]),
		step('the bar hides on a scroll down and comes back on a scroll up', `
			const bar = $('.site-nav'), hidden = () => bar.classList.contains('is-hidden');
			if (document.documentElement.scrollHeight - innerHeight < 420) return null;   // too short a page to hide it
			const go = async (by) => { for (let i = 0; i < 10; i++) { scrollBy(0, by / 10); await sleep(40); } };
			await go(400); if (!hidden()) return 'the bar is still there after a long scroll down';
			await go(-300); if (hidden()) return 'the bar did not come back on a long scroll up';
			scrollTo(0, 0);`),
		step('nothing scrolls sideways', `
			const w = document.documentElement;
			return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;`),
		step('after a sign-in: a page of this site only', `
			const was = location.pathname + location.search + location.hash;
			const to = (next) => { history.replaceState(null, '', '/?next=' + encodeURIComponent(next)); return TDC.safeNext('/'); };
			const kept = [['/match/?id=1&frame=2#card', '/match/?id=1&frame=2#card'], ['/competition/?c=abc&k=league', '/competition/?c=abc&k=league'], ['/', '/']];
			const sent = ['https://evil.example/', '//evil.example', '/\\\\evil.example', '/\\\\/evil.example', '\\\\\\\\evil.example', '/\\t/evil.example', '/\\n/evil.example', 'javascript:alert(1)', 'match/?id=1'];
			const wrong = [];
			for (const [next, want] of kept) { const got = to(next); if (got !== want) wrong.push(JSON.stringify(next) + ' gave ' + got); }
			for (const next of sent) { const got = to(next); if (got !== '/') wrong.push(JSON.stringify(next) + ' gave ' + got); }
			history.replaceState(null, '', '/?next=');
			if (TDC.safeNext('/matches/') !== '/matches/') wrong.push('no next did not give the fallback');
			history.replaceState(null, '', was);
			return wrong.length ? wrong.join('; ') : null;`),
		{ name: 'the whole page', shot: 'full' },
		// Personal details from the menu, on a page that has none of the card's parts (12 Dec)
		...(visitor === 'signed-out' ? [] : [
			step('the menu\'s banner opens the Account card, its first row Personal details', `
				$('#nav-profile').click(); await sleep(700);
				$('#nav-account-open').click();
				const row = await until(() => $('dialog.mg-card[open] .mg-person-row[data-act=details]'));
				if (!row) return 'no Personal details on the Account card';
				row.click();
				const input = await until(() => $('dialog.mg-card[open] .mg-add-box input[type=search]'));
				if (!input) return 'no nationality on Personal details';
				input.value = 'south'; input.dispatchEvent(new Event('input', { bubbles: true }));
				return await until(() => $('dialog.mg-card[open] .pick-result')) ? null : 'the country search found nothing';`),
			{ name: 'Personal details', wait: 600, shot: true },
			step('kept, and the menu says so without a reload', `
				const card = $('dialog.mg-card[open]'), box = card.querySelector('input[type=text]'), was = box.value;
				const save = async (name) => { const c = $('dialog.mg-card[open]'); c.querySelector('input[type=text]').value = name; c.querySelector('.mg-card-save').click(); return until(() => !$('dialog.mg-card[open]') && $('#nav-account-display').textContent === name); };
				if (!await save('Menu check')) return 'the menu says ' + $('#nav-account-display').textContent;
				await TDCAccount.open('details'); await until(() => $('dialog.mg-card[open] input[type=text]'));
				return await save(was) ? null : 'the name was not put back';`)
		])
	]
};

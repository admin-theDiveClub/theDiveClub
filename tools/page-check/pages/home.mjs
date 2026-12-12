// The home page (started again 12 Dec), on the local copy, signed out and as a
// player alike: the moving sport icons of /sandbox/manage/, all lying down at one
// height and one length, moving, nothing happening on a tap; under them the world map,
// grey and flat, its countries green and a yellow dot a club; then the footer, and
// nothing of the old page (the pool table, the star, the affiliate banner, the
// pills on the cloth). The page scrolls and the bar hides and comes back with it.
// Nothing scrolls sideways. It changes nothing in the database.
// Both also read where a sign-in may send somebody afterwards (TDC.safeNext,
// ?next=; audit B3, 8 Dec): a page of this site, never another site, however
// the address is dressed (a backslash, a tab, two slashes).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const shown = (el) => !!el && !el.hidden && el.getBoundingClientRect().width > 0;
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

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
			return document.querySelectorAll('footer.site-footer').length === 1 ? null : 'not one footer';`),
		step('the icons move', `
			const dots = () => [...document.querySelectorAll('#home-sports .mg-frame')].map((f) => f.querySelectorAll('.si-live').length + '|' + [...f.querySelectorAll('.si-live')].map((e) => e.outerHTML).join(''));
			const a = dots(); await sleep(1500); const b = dots();
			const still = a.filter((x, i) => x === b[i]).length;
			return still ? still + ' icons did not move' : null;`),
		step('a tap on an icon does nothing', `
			const was = $('#home-sports').getBoundingClientRect().height;
			$('#home-sports .mg-frame').click(); await sleep(400);
			return $('#home-sports').getBoundingClientRect().height === was && location.pathname === '/' ? null : 'the tap changed the page';`),
		step('the line between day and night, across the map and where the sun has it', `
			const line = $('#home-map .home-map-day');
			if (!line) return 'no line';
			const box = line.getBBox();
			if (box.x > 1 || box.width < 1998) return 'it runs from ' + box.x + ' for ' + box.width;
			// The sun is over the meridian at noon UTC, give or take the 16 minutes it runs early or late in
			// a year: there it is lowest (our summer) or highest
			const hours = (Date.now() / 3600000) % 24, at = 1000 + ((((12 - hours) * 15 - 11 + 540) % 360) - 180) * 2000 / 360;
			const summer = [8, 9, 10, 11, 0, 1].includes(new Date().getUTCMonth());
			let best = null;
			for (let i = 0, n = line.getTotalLength(); i <= 2000; i++) { const p = line.getPointAtLength(n * i / 2000); if (!best || (summer ? p.y < best.y : p.y > best.y)) best = p; }
			const off = Math.abs(((best.x - at + 3000) % 2000) - 1000);
			return off < 35 ? null : 'the sun is at ' + Math.round(at) + ' and the line turns at ' + Math.round(best.x);`),
		step('the world map, under the icons, its countries green and its clubs yellow', `
			const map = $('#home-map'), land = map && map.querySelector('use');
			if (!map || !await until(() => land.getBBox().width > 1900)) return 'no map';
			map.scrollIntoView({ block: 'center' });   // the borders are asked for as the map nears the screen
			const b = map.getBoundingClientRect(), icons = $('#home-sports').getBoundingClientRect();
			if (b.top < icons.bottom) return 'the map is not under the icons';
			if (Math.abs(b.width / b.height - 2) > 0.05) return 'the map is ' + Math.round(b.width) + 'x' + Math.round(b.height);
			const grey = document.createElement('i'); grey.style.color = 'var(--text-muted)'; map.append(grey);
			const want = getComputedStyle(grey).color; grey.remove();
			const is = getComputedStyle(land).color;   // the land is drawn in currentColor
			if (is !== want) return 'the land is ' + is + ', not ' + want;
			const { data, error } = await supabaseClient.rpc('tdc_world_map');
			if (error) return error.message;
			const drawn = await until(() => { const d = [...map.querySelectorAll('.home-map-here path')]; return d.length === data.countries.length && d; });
			// South Africa's drawing is held, the rest fetched from online (world-map.js, ATLAS)
			if (!drawn || drawn.map((d) => d.dataset.country).sort().join() !== data.countries.join()) return 'drawn: ' + [...map.querySelectorAll('.home-map-here path')].map((d) => d.dataset.country).join() + ', of ' + data.countries.join();
			const colour = (v) => { const i = document.createElement('i'); i.style.color = 'var(' + v + ')'; map.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
			if (drawn.some((d) => getComputedStyle(d).fill !== colour('--color-primary'))) return 'a country is not green';
			const dots = [...map.querySelectorAll('.home-map-club')];
			if (dots.length !== data.clubs.length) return dots.length + ' dots for ' + data.clubs.length + ' clubs';
			if (dots.some((d) => getComputedStyle(d).backgroundColor !== colour('--color-warning'))) return 'a dot is not yellow';
			// The Johannesburg clubs' dots lie on South Africa
			const za = drawn.find((d) => d.dataset.country === 'ZA').getBoundingClientRect(), at = dots[0].getBoundingClientRect();
			const gb = drawn.find((d) => d.dataset.country === 'GB');
			if (gb) { const g = gb.getBoundingClientRect(); if (g.bottom > za.top || g.right > za.left || g.width > b.width / 20) return 'the United Kingdom is out of place'; }
			const x = at.x + at.width / 2, y = at.y + at.height / 2;
			scrollTo(0, 0);
			return x > za.left && x < za.right && y > za.top && y < za.bottom ? null : 'the dot is not on South Africa';`),
		{ name: 'the map', shot: { of: '#home-map' } },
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

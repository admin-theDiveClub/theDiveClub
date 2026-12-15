// The home page (started again 12 Dec), on the local copy, signed out and as a
// player alike: the moving sport icons of /sandbox/manage/, all lying down at one
// height and one length, moving; a tap on one fills the screen with it (stood upright where the screen is
// taller than wide) and another, or Escape, puts it back; in rows across the page, split evenly, each sport's
// name on it, gone while it is open; on the pool
// table the four event cards once it is full, none on the others; then the footer, and
// nothing of the old page (the pool table, the star, the affiliate banner, the
// pills on the cloth). The page scrolls and the bar hides and comes back with it.
// Nothing scrolls sideways. The table's lower half: the message to somebody following nobody,
// a card for each player followed (two, followed for this and let go after). Otherwise it
// changes nothing in the database.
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
	const seen = [...document.querySelectorAll('.site-nav, .site-footer, #home-sports .mg-sport:not(.is-full)')].filter((el) => getComputedStyle(el).opacity !== '0' || !el.inert);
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
	const [a, b] = [...document.querySelectorAll('#home-cards .home-half')].map((c) => c.getBoundingClientRect()), up = r.height > r.width, line = marks[0], cross = marks[marks.length - 1], mid = r.top + r.height / 2;
	const near = (x, y, by) => Math.abs(x - y - by) < 1.5;
	if (!near(b.top, a.bottom, 8) || !near(mid, a.bottom, 4)) return 'the cards in the two halves do not meet at the halfway line';
	if (up ? !near(a.top, cross[1] + arm, 8) || !near(line[1], b.bottom, 8) : !near(a.left, line[0], 8) || !near(cross[0], a.right, 8)) return 'the cards in the two halves are not between the cross and the line';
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
const H2 = H + `
const inOrder = async () => {
	const { data } = await supabaseClient.rpc('tdc_venues'), { data: { session } } = await supabaseClient.auth.getSession(), ties = session ? (await supabaseClient.rpc('tdc_my_clubs')).data : [];
	const at = ['playing', 'owner', 'plays', undefined];
	return data.map((v) => Object.assign({ tie: (ties.find((t) => t.venue_id === v.id) || {}).tie }, v)).sort((a, b) => at.indexOf(a.tie) - at.indexOf(b.tie));
};
`;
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
			return document.querySelectorAll('footer.site-footer').length === 1 ? null : 'not one footer';`),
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
		...(visitor === 'signed-out' ? [] : [step('follows two players', `
			const { data: me } = await supabaseClient.auth.getUser(); window.homeFollows = ${JSON.stringify(seed.players.slice(0, 4))}.filter((p) => p.user_id !== me.user.id).slice(0, 2);
			for (const p of homeFollows) { const { error } = await supabaseClient.rpc('tdc_set_follow', { p_player_id: p.player_id, p_follow: true }); if (error) return error.message; }`)]),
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
				if (${i}) return getComputedStyle(box).visibility === 'hidden' ? null : 'it shows the pool table\\'s cards';
				const words = [...box.querySelectorAll('.mg-rule-name')].map((n) => n.textContent).join();
				if (words !== 'New 1 : 1 Match,New Team Match,Run a Tournament,Run a League,Players,Tournaments,Leagues,Coaching and Officials') return 'the cards are ' + words;
				if (getComputedStyle(box).opacity !== '1') return 'the cards did not fade in';
				const z = (el) => Number(getComputedStyle(el).zIndex);
				if (!$('#home-over .si-top') || z($('#home-over')) <= z(box)) return 'the balls are not over the cards';
				const off = cardsOff(); if (off) return off;
				for (let n = 0; n < 40 && !$('.home-clubs .mg-small'); n++) await sleep(100);
				const data = await inOrder(), list = $('.home-clubs'), clubs = [...list.querySelectorAll('button.mg-small')];
				if (clubs.map((c) => c.querySelector('.mg-small-name').textContent).join() !== data.map((v) => v.name).join()) return 'the clubs are ' + clubs.map((c) => c.textContent).join();
				const part = (c, s) => c.querySelector(s).getBoundingClientRect(), rows = [...list.querySelectorAll('.home-club-row')], wide = new Set(clubs.map((c) => c.offsetWidth));
				const spill = clubs.filter((c) => c.scrollHeight > c.clientHeight || part(c, '.mg-small-pic').bottom > part(c, '.mg-small-name').top || part(c, '.venue-mark > *').height > part(c, '.mg-small-pic').height + 1);
				if (rows.length !== new Set(data.map((v) => !!v.tie)).size || rows.some((r) => new Set([...r.children].map((c) => !!data[clubs.indexOf(c)].tie)).size !== 1)) return 'yours and the others are not a group each';
				if (rows[1] && rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom < 12) return 'the two groups are not apart';
				const loose = clubs.filter((c) => { const b = c.getBoundingClientRect(), p = part(c, '.mg-small-pic'), w = part(c, '.mg-small-words'); return Math.abs(p.top - b.top - (b.bottom - w.bottom)) > 1.5 || Math.abs(p.left - b.left - (b.right - p.right)) > 1.5; });
				if (loose.length) return 'not in the middle of its card: ' + loose.map((c) => c.textContent).join();
				if (wide.size > 1 || list.scrollWidth > list.clientWidth || spill.length) return 'the clubs are not one width, picture over name: ' + [...wide].join(' ') + ', ' + spill.length;
				const hue = (v) => { const p = document.createElement('i'); p.style.color = 'var(' + v + ')'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
				const wrong = clubs.filter((c, n) => { const t = data[n].tie, s = getComputedStyle(c), y = hue('--color-primary');
					return t === 'plays' ? s.borderColor !== y || s.backgroundColor !== 'rgba(0, 0, 0, 0)' : s.backgroundColor !== (t ? y : 'rgba(0, 0, 0, 0)') || (!t && s.borderColor !== hue('--text-muted')); });
				if (wrong.length) return 'not in their colour: ' + wrong.map((c) => c.textContent).join();
				const tops = (own) => clubs.filter((c, n) => !!data[n].tie === own).map((c) => c.getBoundingClientRect().top);
				if (tops(true).length && Math.max(...tops(true)) >= Math.min(...tops(false), 1e9)) return 'yours are not above the others';
				const askew = rows.filter((r) => { const b = r.getBoundingClientRect(), a = r.firstElementChild.getBoundingClientRect(), last = [...r.children].filter((c) => c.getBoundingClientRect().top === a.top).pop().getBoundingClientRect(); return Math.abs(a.left - b.left - (b.right - last.right)) > 1.5; });
				if (askew.length) return 'a row of clubs is not centred';
				const cut = [...box.querySelectorAll('.mg-rule')].filter((c) => c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1);
				return cut.length ? cut.length + ' cards are too narrow for their words' : null;`),
			...(i ? [] : [step('a club opens its pop-up, its name under its picture, all centred, the icons its owner filled in, and a button to its page', `
				const data = await inOrder(), n = data.findIndex((v) => v.hours.length), v = data[n];
				document.querySelectorAll('.home-clubs button.mg-small')[n].click();
				const card = await until(() => $('dialog.mg-card[open] .venue-pop')); if (!card) return 'no pop-up'; await sleep(600);
				if ([...document.querySelectorAll('.home-clubs button.mg-small')].some((c, k) => (c.dataset.lit === 'fill') !== (k === n))) return 'its card is not the one filled yellow';
				const dlg = $('dialog.mg-card[open]'), mid = dlg.getBoundingClientRect().left + dlg.clientWidth / 2, said = dlg.textContent;
				const gone = [v.name, v.area, v.address, v.phone].filter((x) => x && !said.includes(x)); if (gone.length) return 'it does not say ' + gone.join(', ');
				if (!/Open now|Closed/.test(said)) return 'it does not say whether it is open';
				const off = [...card.children].filter((c) => { const r = c.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - mid) > 1.5 || getComputedStyle(c).textAlign !== 'center'; });
				if (off.length) return off.length + ' parts are not centred';
				const pic = card.querySelector('.venue-pop-pic').getBoundingClientRect(), name = card.querySelector('.venue-pop-name'); if (name.textContent !== v.name || name.getBoundingClientRect().top < pic.bottom) return 'its name is not under its picture';
				if (dlg.querySelector('.cc-head').offsetHeight > 2) return 'the card still has its title at the top';
				const { data: full } = await supabaseClient.rpc('tdc_venue', { p_venue_id: v.id }), due = [['maps_url', 'Open in Maps'], ['phone', 'Call'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['website_url', 'Website'], ['instagram_url', 'Instagram'], ['facebook_url', 'Facebook']].filter(([k]) => full[k] && (k !== 'whatsapp' || full[k][0] === '+')).map((x) => x[1]).join();
				const icons = () => [...card.querySelectorAll('.venue-pop-icons a.lj-icon')].map((a) => a.title).join(); await until(() => icons()); await sleep(500);
				if (!due || icons() !== due) return 'its icons are ' + icons() + ', not ' + due;
				const words = document.createRange(); words.selectNodeContents(card.querySelector('a.btn')); const w = words.getBoundingClientRect(), g = card.querySelector('a.btn').getBoundingClientRect();
				if (Math.abs((w.top + w.bottom) / 2 - (g.top + g.bottom) / 2) > 1) return 'the words on its button are not in the middle';
				return card.querySelector('a.btn').getAttribute('href') === '/venues/?v=' + v.id ? null : 'its button goes to ' + card.querySelector('a.btn').href;`, { shot: true }),
			...(i ? [] : [step('its calendar marks every day its events are played there, by state, month by month', `
				$('dialog.mg-card[open] .cc-icon[aria-label=Close]').click(); await sleep(600);
				const data = await inOrder(), all = await Promise.all(data.map((v) => supabaseClient.rpc('tdc_venue_calendar', { p_venue_id: v.id }))), failed = all.find((r) => r.error); if (failed) return failed.error.message;
				const size = (c) => ['upcoming', 'running', 'finished', 'other', 'plans'].reduce((sum, k) => sum + c[k].length, 0), n = all.reduce((best, r, k) => (size(r.data) > size(all[best].data) ? k : best), 0), want = all[n].data;
				if (!size(want)) return 'no club has an event with a date (seed.mjs)';
				for (const p of want.plans) want[p.state].push(...(p.last && p.weekday != null ? TDCTime.nightsOf(p).filter((x) => !x.skipped).map((x) => x.day) : [p.first]));
				document.querySelectorAll('.home-clubs button.mg-small')[n].click();
				const cal = await until(() => $('dialog.mg-card[open] .venue-pop > a.btn + .mg-cal')); if (!cal) return 'no calendar under its button'; await until(() => $('.venue-pop-icons a.lj-icon')); await sleep(700);
				const back = cal.querySelector('[data-step="-1"]'), on = cal.querySelector('[data-step="1"]'), tall = cal.offsetHeight, seen = { running: new Set(), finished: new Set(), upcoming: new Set(), other: new Set() };
				for (let k = 0; k < 12; k++) back.click();
				for (let k = 0; k < 25; k++) {
					for (const [s, c] of [['running', 'live'], ['finished', 'in'], ['upcoming', 'coming'], ['other', 'off']]) cal.querySelectorAll('.mg-sq-box.is-' + c).forEach((d) => seen[s].add(d.closest('td').dataset.day));
					if (Math.abs(cal.offsetHeight - tall) > 1) return 'it is ' + cal.offsetHeight + 'px tall in ' + cal.querySelector('.cal-month-name').textContent + ', not ' + tall;
					on.click();
				}
				for (let k = 0; k < 13; k++) back.click();
				const had = new Set(); for (const s of Object.keys(seen)) { want[s] = want[s].filter((d) => !had.has(d)); want[s].forEach((d) => had.add(d)); }   // one dot a day, the first of these it has
				for (const s of Object.keys(seen)) if ([...seen[s]].sort().join() !== [...new Set(want[s])].sort().join()) return s + ' is ' + [...seen[s]].sort().join() + ', not ' + want[s].join();
				const sheet = $('dialog.mg-card[open]'); sheet.scrollTop = sheet.scrollHeight;
				return sheet.scrollWidth > sheet.clientWidth ? 'the card scrolls sideways' : null;`, { shot: true })]),
			step('closed, the table still there', `$('dialog.mg-card[open] .cc-icon[aria-label=Close]').click(); await sleep(600); return $('.mg-sport.is-full') && !$('dialog.mg-card[open]') && await until(() => !$('[data-lit]'), 2000) !== null ? null : 'the table went with it';`),
			step('whom you follow', `
				const list = $('.home-feed'); await until(() => list.children.length);
				const news = [...list.querySelectorAll('.home-news')];
				if (${visitor === 'signed-out'}) return list.textContent === 'Click on the + icon to follow events or players and get updates here.' ? null : 'it says ' + list.textContent;
				if (news.map((n) => n.querySelector('.home-news-name').textContent).sort().join() !== homeFollows.map((p) => p.display_name).join()) return 'the cards are ' + news.map((n) => n.textContent).join();
				if (news.some((n) => !homeFollows.some((p) => n.dataset.player === p.player_id && n.querySelector('.home-news-name').textContent === p.display_name))) return 'a card does not open its player';
				if (Math.abs(list.getBoundingClientRect().bottom - news[news.length - 1].getBoundingClientRect().bottom) > 1.5) return 'the feed does not stand on its foot';
				for (const n of news) {
					const a = n.getBoundingClientRect(), b = n.querySelector('.home-news-foot').getBoundingClientRect();
					if (a.height > 45 || a.right - b.right > 2 || a.height - b.height > 3) return 'a card is not one line with its footer down its right side: ' + a.height + ', ' + b.height;
				}
				const { data } = await supabaseClient.rpc('tdc_my_feed', { p_limit: 200 }), with_ = homeFollows.filter((p) => data.rows.some((m) => m.players.includes(p.display_name))).length;
				for (const p of homeFollows) await supabaseClient.rpc('tdc_set_follow', { p_player_id: p.player_id, p_follow: false });
				return news.filter((n) => /\\d : \\d/.test(n.textContent)).length === with_ ? null : 'not a score on each card with news';`)]),
			{ name: key + ' full', shot: true },
			...(i ? [] : [
				{ name: 'turned on its side', window: [900, 420], wait: 700 },
				step('turned: it fills that too', 'return filled($("#home-sports .mg-sport")) || cardsOff();'),
				step('turned: the clubs scroll in their card', `
					const list = $('.home-clubs'); list.scrollTop = 999;
					const last = list.lastElementChild.getBoundingClientRect(), at = list.getBoundingClientRect(), moved = list.scrollTop; list.scrollTop = 0;
					return list.scrollHeight > list.clientHeight && !moved ? 'the list does not scroll' : last.bottom > at.bottom + 1 ? 'the last club cannot be reached' : null;`),
				{ name: 'pool full, turned', shot: true },
				{ name: 'turned back', window: 'back', wait: 700 },
				step('turned back: filled again', 'return filled($("#home-sports .mg-sport")) || cardsOff();'),
				step('a finger pulling down: the table, the balls and the cards come with it', `
					const el = $('#home-cards > .mg-rule'), all = () => [$('.mg-sport.is-full .si-edge, #home-over .si-edge'), $('#home-over .si-top'), el, $('.home-clubs'), $('.home-far')].map((p) => p.getBoundingClientRect().top), was = all();
					finger(el, 'touchstart', 200); finger(el, 'touchmove', 210);
					if (!finger(el, 'touchmove', 310).defaultPrevented) return 'the page may scroll under the finger';
					const by = all().map((t, i) => Math.round(t - was[i]));
					return by.some((d) => d !== 100) ? 'pulled 100px they moved ' + by.join(', ') : null;`),
				{ name: 'pool pulled down', shot: true },
				step('let go early it springs back; a list scrolled down scrolls first', `
					finger($('#home-cards > .mg-rule'), 'touchend'); await sleep(400);
					const off = filled($('#home-sports .mg-sport')) || cardsOff(); if (off) return off;
					const list = $('.home-clubs'); list.style.maxHeight = '40px'; list.scrollTop = 20; if (!list.scrollTop) return 'the list could not be scrolled for this';
					finger(list, 'touchstart', 100); finger(list, 'touchmove', 160); const moved = $('#home-cards').style.translate; list.scrollTop = 0;
					finger(list, 'touchmove', 170); finger(list, 'touchmove', 190); const then = $('#home-cards').style.translate; finger(list, 'touchend'); list.style.maxHeight = ''; await sleep(400);
					return moved ? 'the table moved while the list could scroll' : then ? null : 'the table did not follow once the list was at its top';`),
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
				if (${i % 2}) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); else if (${i === 0}) $('.home-feed').click(); else btn.click();   // the pool table: the empty room in a list of its own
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
				if (document.querySelector('[inert]') && [...document.querySelectorAll('.site-footer[inert], .site-nav[inert], .mg-sport[inert]')].length) return 'the page is still shut off';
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

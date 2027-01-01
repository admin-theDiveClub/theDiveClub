// Where a pop-up card sits (UV, 8 Dec; docs/ui-list.md items 179, 180, 182;
// credits-card.css .cc, tdc.js cardGrab). On the tournament page's cards, the
// shared card every page opens, as the director on the local copy's full
// tournament. No writes.
//   - a card's top edge is never above the nav bar's bottom edge, the bar
//     slid away or not, however tall the card (a tall one is made by
//     stretching the open card's own content)
//   - the bar at its top stays in sight while the card scrolls, on a strip
//     the content goes under
//   - on a phone the card reaches the screen's foot and content shows down to
//     it while scrolling, but scrolled to its end the last thing stops the
//     home bar's room above the foot; at a computer's width the card is
//     centred under the nav bar with no such gap
//   - a screen sliding across (Co-ordinators > Scores and approval > Back)
//     and a card resizing leave the bar where it was and nothing inline
//   - what opened a card is highlighted in its own colour until it closes
//     (UV, 14 Dec; tdc.js, cardLit), drawn again meanwhile or not
//   - a finger pulling down on a card at its top takes the card with it: far
//     enough closes it, short of that it springs back; a card scrolled down
//     scrolls first. A finger is played by touch events sent to the page.
// Run it at the widths UV named: --widths 390,420,1440.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const card = () => $('dialog.mg-card[open]');
const body = () => card().querySelector('.mg-card-body');
const grab = () => card().querySelector('.cc-grab');
const nav = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-height')) + (parseFloat(getComputedStyle($('.site-nav')).paddingTop) || 0);
const phone = () => innerWidth < 640;
// The screen's foot as a fixed box finds it (WebKit's window here is 6px taller than the room it lays a fixed box out in),
// less what the site keeps a card off the foot for: that same 6px reads to it as covered (tdc.js, keepCardsInSight: innerHeight less the
// visual viewport), so --vv-bottom is 6px and the card is lifted by it. A keyboard's room, on a phone, is the same rule
const foot = () => { const p = document.createElement('div'); p.style.cssText = 'position: fixed; bottom: 0; left: 0; width: 1px; height: 1px;'; document.documentElement.append(p); const b = p.getBoundingClientRect().bottom; p.remove(); return b - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vv-bottom')) || 0); };
// Whether this engine lets a finger be played (WebKit on a computer does not)
const canTouch = () => { try { new Touch({ identifier: 1, target: document.body, clientX: 0, clientY: 0 }); return typeof TouchEvent !== 'undefined'; } catch (e) { return false; } };
const box = (el) => el.getBoundingClientRect();
const settle = () => sleep(900);   // the rise, a slide or a resize, and the page's own scroll under the card
const open = async (sel) => { const el = $(sel); if (!el) return 'nothing matches ' + sel; el.click(); if (!(await until(card, 3000))) return 'no card opened for ' + sel; await settle(); return null; };
const shut = async () => { if (card()) card().querySelector('.cc-head .cc-icon[aria-label=Close]').click(); await until(() => !card(), 3000); await sleep(200); };
// The open card made taller than any screen, and put back
const stretch = () => { const d = document.createElement('div'); d.id = 'pc-tall'; d.style.cssText = 'height: 2400px; background: linear-gradient(#333, #777);'; d.textContent = 'tall'; body().append(d); };
const unstretch = () => { const d = $('#pc-tall'); if (d) d.remove(); };
const barInSight = () => { const g = box(grab()), c = box(card()); return g.top >= c.top - 0.5 && g.bottom <= c.top + 30 && g.height > 0 ? null : 'the bar is at ' + Math.round(g.top) + ' with the card at ' + Math.round(c.top); };
// A finger: touch events on the element under the point
const touch = (type, el, x, y) => { const t = new Touch({ identifier: 3, target: el, clientX: x, clientY: y, pageX: x, pageY: y + scrollY }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
const pullDown = async (by) => {
	const c = box(card()), x = c.left + c.width / 2, y0 = c.top + 60, el = document.elementFromPoint(x, y0);
	touch('touchstart', el, x, y0);
	for (let d = 10; d <= by; d += 10) { touch('touchmove', el, x, y0 + d); await sleep(8); }
	const moved = new DOMMatrix(getComputedStyle(card()).transform).m42;
	touch('touchend', el, x, y0 + by);
	return moved;
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director'],
	ready: '!!document.querySelector(".mg-sport.is-banner") && document.querySelectorAll("#mg-rules .mg-rule").length === 4',
	steps: () => [
		step('a short card: under the nav bar, at the foot on a phone, the bar at its top', `
			let e = await open('.mg-sport.is-banner .mg-event'); if (e) return e;
			const c = box(card());
			if (c.top < nav() - 0.5) return 'its top is at ' + c.top + ', above the nav bar\\'s ' + nav();
			if (phone() && Math.abs(c.bottom - foot()) > 1) return 'on a phone its foot is at ' + c.bottom + ' of ' + foot();
			if (!phone() && (c.top < nav() + 1 || c.bottom > foot() - 1)) return 'at a computer\\'s width it runs ' + c.top + ' to ' + c.bottom + ' of ' + foot();
			return barInSight();`, { shot: true }),
		step('a card taller than the screen stops at the bottom edge of the nav bar', `
			stretch(); await sleep(100);
			const c = box(card());
			if (c.top < nav() - 0.5) return 'its top is at ' + c.top + ', above the nav bar\\'s ' + nav();
			if (phone() && Math.abs(c.top - nav()) > 1) return 'a phone\\'s tallest card starts at ' + c.top + ', not at the nav bar\\'s ' + nav();
			if (card().scrollHeight <= card().clientHeight) return 'the tall card does not scroll';
			return null;`, { shot: true }),
		step('the same with the nav bar slid away', `
			$('.site-nav').classList.add('is-hidden'); await sleep(700);
			const c = box(card());
			$('.site-nav').classList.remove('is-hidden'); await sleep(100);
			return c.top < nav() - 0.5 ? 'with the bar slid away its top is at ' + c.top : null;`),
		step('scrolled part-way: the bar in sight, content under its strip and down to the foot', `
			card().scrollTop = 600; await sleep(150);
			let e = barInSight(); if (e) return e;
			const c = box(card()), x = c.left + c.width / 2;
			const under = document.elementFromPoint(x - 120, c.top + 6);
			if (under !== card()) return 'beside the bar is ' + (under && (under.id || under.className || under.tagName)) + ', not the card\\'s own strip';
			const g = box(grab());
			if (document.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2) !== grab()) return 'the bar is covered';
			const low = document.elementFromPoint(x, c.bottom - 4);
			return low && low.id === 'pc-tall' ? null : 'at the card\\'s foot is ' + (low && (low.id || low.className || low.tagName)) + ', not its content';`, { shot: true }),
		step('scrolled to its end: the last thing stops above the room kept for the home bar on a phone', `
			card().scrollTop = card().scrollHeight; await sleep(150);
			let e = barInSight(); if (e) return e;
			const last = box([...card().children].filter((n) => n.getClientRects().length && !n.classList.contains('cc-grab')).pop());
			const c = box(card()), gap = c.bottom - last.bottom;
			const want = phone() ? 24 + 34 : 24;
			return Math.abs(gap - want) <= 1.5 ? null : 'the last thing stops ' + gap.toFixed(1) + 'px above the card\\'s foot, not ' + want;`, { shot: true }),
		step('put back, closed', `unstretch(); await shut(); return card() ? 'the card did not close' : null;`),
		step('a screen slides across and back; the bar stays, nothing left inline', `
			let e = await open('.mg-sport.is-banner .mg-directors'); if (e) return e;
			const row = await until(() => [...card().querySelectorAll('button')].find((b) => /Scores and approval/.test(b.textContent))); if (!row) return 'no Scores and approval row';
			row.click(); await settle();
			if (card().querySelector('#mg-card-title').textContent !== 'Scores and approval') return 'the card is titled ' + card().querySelector('#mg-card-title').textContent;
			e = barInSight(); if (e) return 'after sliding on: ' + e;
			if (card().firstElementChild !== grab()) return 'the bar is no longer first in the card';
			card().scrollTop = card().scrollHeight; await sleep(120);
			e = barInSight(); if (e) return 'scrolled on the second screen: ' + e;
			card().querySelector('.mg-card-back').click(); await settle();
			e = barInSight(); if (e) return 'after Back: ' + e;
			if (card().style.overflow || card().style.height || card().style.boxSizing) return 'left on the card: ' + card().getAttribute('style');
			if (box(card()).top < nav() - 0.5) return 'after Back its top is at ' + box(card()).top;
			return null;`, { shot: true }),
		step('closed again', `await shut(); return card() ? 'the card did not close' : null;`),
		step('a short pull springs back', `
			if (!canTouch()) return null;   // this engine has no finger to play
			let e = await open('#mg-rules .mg-rule[data-rule=win]'); if (e) return e;
			const moved = await pullDown(40);
			if (moved < 20) return 'the card moved ' + moved + 'px under a 40px pull';
			await sleep(500);
			if (!card()) return 'a short pull closed the card';
			return card().style.transform ? 'left on the card: ' + card().style.transform : null;`),
		step('scrolled down, a pull scrolls and does not move the card', `
			if (!canTouch()) return null;
			stretch(); await sleep(100);
			card().scrollTop = 300;
			const moved = await pullDown(200);
			await sleep(400);
			if (!card()) return 'a pull on a card scrolled down closed it';
			card().scrollTop = 0;
			unstretch();
			return moved ? 'the card moved ' + moved + 'px while it was scrolled down' : null;`),
		step('a long pull at its top closes it', `
			if (!canTouch()) return null;
			await sleep(200);
			const moved = await pullDown(220);
			if (moved < 150) return 'the card moved ' + moved + 'px under a 220px pull';
			return (await until(() => !card(), 3000)) ? null : 'a long pull did not close the card';`),
		step('what opened a card is filled with its own colour until it closes', `
			const tile = $('#mg-rules .mg-rule'), edge = getComputedStyle(tile).borderTopColor;
			let e = await open('#mg-rules .mg-rule'); if (e) return e;
			const lit = [...document.querySelectorAll('[data-lit]')], s = getComputedStyle(tile);
			if (lit.length !== 1 || lit[0] !== tile || tile.dataset.lit !== 'fill') return 'lit: ' + lit.map((l) => l.className + ' ' + l.dataset.lit).join(', ');
			if (s.backgroundColor !== edge || s.color === edge) return 'it is ' + s.backgroundColor + ' with words in ' + s.color + ', its edge was ' + edge;
			const copy = tile.cloneNode(true); copy.removeAttribute('data-lit'); copy.removeAttribute('style'); tile.replaceWith(copy); await sleep(100);
			if (!copy.dataset.lit) return 'drawn again, it is not lit';
			copy.replaceWith(tile); await sleep(100);
			return null;`, { shot: true }),
		step('closed, nothing is lit', `await shut(); return !(await until(() => !$('[data-lit]'), 2000)) || $('#mg-rules .mg-rule').getAttribute('style') ? 'something is still lit' : null;`)
	]
};

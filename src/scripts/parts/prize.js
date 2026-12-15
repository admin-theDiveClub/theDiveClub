// A tournament's entry fee in words, and its prize money: the sums, the cards that set them and
// what everybody is told (docs/design/payments.md §6; UV, 15 Dec).
//
// Entries × entry fee = entry fund. Entry fund × a percentage = prize money, never less than the
// guaranteed amount. Prize money + a subsidy = what is won, shared over the places that win. The
// database keeps what was set (tdc_set_prize), never what it comes to; that is worked out here,
// alone, from the fee and the count of who has paid. Whole units of the currency throughout.
//
//   TDCPrize.money(n, currency)      'R1,680', or 'USD 1,680'
//   TDCPrize.feeWords(fee)           'R100', '30 credits', '' when it is free
//   TDCPrize.sums(ev)                { floor, full, paid }: what is won at least, with a full house
//                                    (null with no maximum), and with what has come in so far
//   TDCPrize.line(ev)                'R1,400 guaranteed, up to R1,680'; '' when not set
//   TDCPrize.winnings(ev)            [{ name, share, each }] a place: each null with no maximum
//   TDCPrize.allowed(format)         the numbers of places that may win in this format
//   TDCPrize.fits(prize, format)     whether the places set still suit the format
//   TDCPrize.part(ev, opts)          the four cards, to stand in a rule tree (below)
//
// ev: { fee: { in: 'cash' | 'credits', amount, currency }, credit_price: { cents, currency } | null,
//       max (null: no limit), prize (as kept, or null), count: { paid, in } | null,
//       format: { format, third_place, knockout_format, knockout_top, groups, through } }
// A fee in credits is worked out at the club's price for a credit.
//
// Needs: tdc.js, parts/common.js, parts/squares.js, parts/split-bar.js (the cards alone), parts/rule-tree.js, parts.css, credits-card.css.
const TDCPrize = (() => {
	'use strict';
	const AREA = 'Prize money';
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	const commas = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
	const money = (n, currency) => (n < 0 ? '−' : '') + (!currency || currency === 'ZAR' ? 'R' : currency + ' ') + commas(Math.abs(n));
	const credits = (n) => commas(n) + (n === 1 ? ' credit' : ' credits');
	const feeWords = (fee) => (!fee || !(fee.amount > 0) ? '' : fee.in === 'cash' ? money(fee.amount, fee.currency) : credits(fee.amount));
	const pct = (x) => String(Math.round(x * 100) / 100) + '%';

	/* ---------- The places ---------- */
	const MOST = 16;
	// Players the draw ranks equal stand together (both losing semi-finalists with no third-place
	// match): the sizes of those groups from the winner down, for this format
	function ranks(f) {
		const ko = f.format === 'single_elimination' || f.format === 'double_elimination' ? f.format
			: f.format === 'groups_knockout' || Number(f.knockout_top) > 1 ? (f.knockout_format || 'single_elimination') : null;
		if (!ko) return Array(MOST).fill(1);
		if (ko === 'double_elimination') return [1, 1, 1, 1, 2, 2, 4, 4];
		return f.third_place ? [1, 1, 1, 1, 4, 8] : [1, 1, 2, 4, 8];
	}
	// The most who can be placed: no more than may enter, nor than reach the knockout
	function most(f, max) {
		const into = f.format === 'groups_knockout' ? (Number(f.groups) > 0 ? f.groups * (Number(f.through) || 2) : MOST)
			: f.format !== 'single_elimination' && f.format !== 'double_elimination' && Number(f.knockout_top) > 1 ? Number(f.knockout_top) : MOST;
		return Math.max(1, Math.min(MOST, into, max || MOST));
	}
	function allowed(f, max) {
		const top = most(f, max), out = [];
		let at = 0;
		for (const k of ranks(f)) { at += k; if (at <= top) out.push(at); }
		return out;
	}
	function groupsFor(n, f) {
		const out = [];
		let left = n;
		for (const k of ranks(f)) { if (left <= 0) break; out.push(k); left -= k; }
		return out;
	}
	const placesOf = (split) => split.reduce((t, s) => t + s.places, 0);
	const sameGroups = (split, groups) => split.length === groups.length && split.every((s, i) => s.places === groups[i]);
	const fits = (prize, f, max) => !prize || (allowed(f, max).includes(placesOf(prize.split)) && sameGroups(prize.split, groupsFor(placesOf(prize.split), f)));

	// Where the shares start, a place each: UV's on the pictures (1, 2, 4 and 16), the rest in their manner
	const START = { 1: [100], 2: [70, 30], 3: [60, 30, 10], 4: [60, 20, 10, 10], 8: [50, 20, 8, 8, 3.5, 3.5, 3.5, 3.5],
		16: [40, 20, 8, 8, 3, 3, 3, 3, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5] };
	const stepOf = (places) => (places > 1 ? places * 0.5 : 1);   // 1% for a place alone, 0.5% each where players share it
	function startSplit(n, f) {
		const groups = groupsFor(n, f);
		const table = START[n] && groups.length < n || n < 5 ? START[n] : null;
		// No table (a round robin's 7 places): each place about two thirds of the one above, 1% at the least
		const each = table || (() => {
			const w = Array.from({ length: n }, (_, i) => 0.66 ** i), sum = w.reduce((a, b) => a + b, 0);
			return w.map((x) => 1 + (100 - n) * x / sum);
		})();
		let at = 0;
		const split = groups.map((places) => {
			const share = each.slice(at, at + places).reduce((a, b) => a + b, 0);
			at += places;
			return { places, share: Math.max(stepOf(places), Math.round(share / stepOf(places)) * stepOf(places)) };
		});
		split[0].share += 100 - split.reduce((t, s) => t + s.share, 0);
		return split;
	}

	/* ---------- The sums ---------- */
	const set = (p) => !!p && (p.percent > 0 || p.guaranteed > 0 || p.subsidy > 0);
	// What one entry brings in money; null when it is in credits and the club has no price for one
	function unit(ev) {
		if (!(ev.fee.amount > 0)) return 0;
		if (ev.fee.in === 'cash') return ev.fee.amount;
		return ev.credit_price ? ev.fee.amount * ev.credit_price.cents / 100 : null;
	}
	const currencyOf = (ev) => (ev.fee.in === 'credits' && ev.credit_price ? ev.credit_price.currency : ev.fee.currency) || 'ZAR';
	function from(ev, fund) {
		const p = ev.prize || { percent: 0, guaranteed: 0, subsidy: 0, split: [] };
		const whole = Math.round(fund), share = Math.round(fund * p.percent / 100), prize = Math.max(share, p.guaranteed), total = prize + p.subsidy;
		// Each place's whole amount, the odd rand to the winner
		const each = p.split.map((s) => Math.floor(total * s.share / 100 / s.places + 1e-9));
		if (each.length) each[0] += total - each.reduce((t, e, i) => t + e * p.split[i].places, 0);
		return { fund: whole, share, prize, total, club: whole - total, each };
	}
	function sums(ev) {
		const u = unit(ev);
		const came = ev.count ? (ev.fee.in === 'credits' ? (u === null ? 0 : ev.count.in * u / (ev.fee.amount || 1)) : ev.count.in) : 0;
		return { floor: from(ev, 0), full: ev.max && u !== null ? from(ev, ev.max * u) : null, paid: from(ev, came) };
	}
	function line(ev) {
		if (!set(ev.prize)) return '';
		const s = sums(ev), cur = currencyOf(ev), least = s.floor.total, up = s.full ? s.full.total : null;
		if (up === null) return least > 0 ? money(least, cur) + ' guaranteed' : pct(ev.prize.percent) + ' of the entry fees';
		if (!least) return up > 0 ? 'Up to ' + money(up, cur) : '';
		return money(least, cur) + ' guaranteed' + (up > least ? ', up to ' + money(up, cur) : '');
	}
	const ORD = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
	const COUNT = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight' };
	function names(split, team) {
		let at = 1;
		return split.map((s) => {
			const name = at === 1 ? 'Winner' : ORD(at) + (s.places > 1 ? ', ' + (COUNT[s.places] || s.places) + ' ' + (team || 'player') + 's' : '');
			at += s.places;
			return name;
		});
	}
	function winnings(ev) {
		if (!set(ev.prize) || !fits(ev.prize, ev.format, ev.max)) return [];
		const s = sums(ev), cur = currencyOf(ev);
		return names(ev.prize.split, ev.team).map((name, i) => {
			const g = ev.prize.split[i];
			return { name, share: pct(g.share / g.places), each: s.full ? money(s.full.each[i], cur) + (g.places > 1 ? ' each' : '') : null };
		});
	}

	/* ---------- The cards (the entry settings; UV's pictures 1 and 5 to 8) ----------
	   part(read, opts): read() is ev as the card above has it now (the fee as it is typed), its
	   prize left out; opts: { prize (as kept, or null), resize(change), onChange(), say(why) }.
	   Returns { cards: [prize money, subsidy, places, summary], refresh() after the fee changed,
	   isOn(key), wrong(), value() as kept, changed() } */
	const card = (key, name) => {
		const c = node('div', 'mg-break mg-break-wide pz');
		c.dataset.key = key;
		c.append(node('span', 'mg-break-num-name', name));
		return c;
	};
	const sumRow = () => {
		const row = node('div', 'pz-eq'), how = node('span'), what = node('strong');
		row.append(how, what);
		return { row, put: (a, b) => { how.textContent = a; what.textContent = b; } };
	};
	const numberIn = (text) => { const t = String(text).replace(/[\s,]/g, ''); return t === '' ? 0 : /^\d{1,9}$/.test(t) ? Number(t) : NaN; };
	function amountRow(id, label, value, onInput) {
		const row = node('div', 'pz-in'), words = node('label', '', label), box = node('span'), sign = node('b'), input = node('input');
		words.htmlFor = id;
		input.type = 'text';
		input.id = id;
		input.inputMode = 'numeric';
		input.autocomplete = 'off';
		input.maxLength = 11;
		input.value = commas(value);
		input.addEventListener('focus', () => input.select());
		input.addEventListener('input', onInput);
		input.addEventListener('change', () => { const n = numberIn(input.value); if (!isNaN(n)) input.value = commas(n); });
		box.append(sign, input);
		row.append(words, box);
		return { row, input, sign, value: () => numberIn(input.value) };
	}
	// The entries as squares, the last of a colour filled as far as it goes; past 64, one bar
	function squares(u, share, kept, adds) {
		const all = share + kept + adds;
		if (!(u > 0) || !(all > 0)) return node('div');
		if (all / u > TDCSquares.MOST) {
			const bar = node('div', 'pz-bar');
			[[share, 'is-prize'], [kept, 'is-club'], [adds, 'is-adds']].forEach(([n, cls]) => { if (n > 0) { const i = node('i', cls); i.style.flexGrow = String(n); bar.append(i); } });
			return bar;
		}
		const root = node('div', 'mg-sq mg-sq-meter'), row = node('span', 'mg-sq-row'), list = [];
		const put = (cls, f) => { const i = node('i', 'mg-sq-box ' + cls); if (f !== undefined) i.style.setProperty('--f', Math.round(f * 100) + '%'); list.push(i); };
		const whole = Math.floor(share / u + 1e-9), part = share / u - whole;
		for (let i = 0; i < whole; i++) put('is-in');
		if (part > 0.01) put('pz-part' + (adds > 0 ? ' is-added' : ''), part);
		const rest = Math.round((kept + adds) / u - (part > 0.01 ? 1 - part : 0));
		for (let i = 0; i < rest; i++) put(adds > 0 ? 'pz-adds' : 'pz-club');
		root.classList.add(list.length <= 32 ? 'is-mid' : 'is-small');   // smaller than the Entries bar, so 16 stand in one row
		row.append(...list);
		root.append(row);
		return root;
	}

	function part(read, opts) {
		const kept = set(opts.prize) ? JSON.parse(JSON.stringify(opts.prize)) : null;
		const st = kept || { percent: 0, guaranteed: 0, subsidy: 0, split: [{ places: 1, share: 100 }] };
		const asKept = (p) => (set(p) ? { percent: p.percent, guaranteed: p.guaranteed, subsidy: p.subsidy, split: p.split.map((s) => ({ places: s.places, share: s.share })) } : null);
		const was = JSON.stringify(asKept(opts.prize));
		const resize = opts.resize || ((change) => change());
		const now = () => Object.assign({}, read(), { prize: st });
		let misfit = false;   // the number of places no longer suits the format or the maximum: to be set again
		let tooMany = false;   // and it is the maximum they are past

		// Prize money
		const prize = card('prize', 'Prize money'), fund = node('div', 'pz-fund'), bar = node('div', 'pz-squares'), key = node('div', 'pz-key');
		fund.innerHTML = '<span>Maximum entrants<b></b></span><i class="pz-sum">×</i><span class="pz-sum">Entry fee<b></b></span><i class="pz-sum">=</i><span class="pz-sum">Entry fund<b></b></span>';
		const slide = node('div', 'cc-slider'), range = node('input', 'cc-range'), ticks = node('div', 'cc-ticks');
		range.type = 'range';
		range.id = 'mg-set-prize';
		range.min = '0';
		range.max = '100';
		range.step = '5';
		range.setAttribute('aria-label', 'Prize money, as a share of the entry fund');
		ticks.append(...[0, 25, 50, 75, 100].map((x) => { const t = node('span', 'cc-tick', x + '%'); t.style.left = x + '%'; return t; }));
		slide.append(range, ticks);
		range.value = String(st.percent);
		const least = amountRow('mg-set-guaranteed', 'Guaranteed, at least', st.guaranteed, () => resize(refresh));
		const covers = node('p', 'hint mg-set-said'), prizeSum = sumRow();
		prize.append(fund, bar, key, slide, least.row, covers, prizeSum.row);
		// Subsidy
		const subsidy = card('subsidy', 'Subsidy'), adds = amountRow('mg-set-subsidy', 'The club adds', st.subsidy, () => resize(refresh)), subsidySum = sumRow();
		subsidy.append(adds.row, subsidySum.row);
		// Places that win
		const places = card('places', 'Places that win'), many = node('div', 'pz-n'), rows = node('div', 'pz-places'), said = node('p', 'hint mg-set-said'), placesSum = sumRow();
		// A square an entrant, green for each place that wins; those past the most that can win are
		// faded. With no maximum, as many squares as can win
		const stops = () => { const ev = now(); return allowed(ev.format, ev.max); };
		const entrants = () => now().max || stops().pop();
		const count = TDCSquares.picker({ label: 'Places that win', min: 1, max: entrants, most: () => Math.min(128, entrants()), reach: () => stops().pop(), stops,
			value: placesOf(st.split), id: 'mg-set-places', say: opts.say, onChange: (n) => setPlaces(n) });
		many.append(count.el);
		// Where one place's share ends and the next begins, all on the one bar (UV, 15 Dec)
		const bars = TDCSplitBar.make({
			read: () => { const called = names(st.split, read().team); return st.split.map((g, i) => ({ name: called[i], share: g.share, step: stepOf(g.places), words: called[i].split(',')[0] + ' ' + pct(g.share / g.places) + (g.places > 1 ? ' each' : '') })); },
			onMove: (i, share, next) => { st.split[i].share = share; st.split[i + 1].share = next; refresh(); }
		});
		places.append(many, said, bars.el, rows, placesSum.row);
		// Summary
		const summary = card('summary', 'Summary'), table = node('div', 'pz-table');
		summary.append(table);

		let lines = [];   // what each place's share comes to
		function drawPlaces() {
			const called = names(st.split, read().team);
			lines = st.split.map((g, i) => {
				const row = node('div', 'pz-place-top'), share = node('strong');
				row.append(node('span', '', called[i]), share);
				return { row, share };
			});
			rows.replaceChildren(...lines.map((l) => l.row));
		}

		function say(s, ev, u) {
			const cur = currencyOf(ev), p = st, max = ev.max;
			if (!(p.guaranteed > 0)) return 'Nothing is guaranteed. The prize follows the entries.';
			const each = u * p.percent / 100;
			if (!(each > 0)) return 'Nothing from the entries goes to the prize, so the club adds it all.';
			const n = Math.ceil(p.guaranteed / each - 1e-9);
			if (max && n > max) return 'Entries bring ' + money(s.full.share, cur) + ' at most, so the club adds the rest.';
			return (n === 1 ? '1 entry covers' : n + ' entries cover') + ' the guarantee. With fewer, the club adds the rest.';
		}

		function refresh() {
			const ev = now(), u = unit(ev), cur = currencyOf(ev);
			st.percent = Number(range.value) || 0;
			const g = least.value(), a = adds.value();
			st.guaranteed = isNaN(g) ? 0 : g;
			st.subsidy = isNaN(a) ? 0 : a;
			const on = set(st), s = sums(ev), full = s.full;
			misfit = !fits(st, ev.format, ev.max);   // read again each time: the maximum is set on the same card
			tooMany = !!ev.max && placesOf(st.split) > ev.max;
			// The full house, greyed: worked out from the cards over it
			const b = fund.querySelectorAll('b');
			b[0].textContent = ev.max ? String(ev.max) : 'No limit';
			fund.classList.toggle('is-alone', !ev.max);
			b[1].textContent = ev.fee.in === 'credits' ? commas(ev.fee.amount || 0) : money(ev.fee.amount || 0, ev.fee.currency);
			b[2].textContent = ev.max ? (ev.fee.in === 'credits' ? commas(ev.max * (ev.fee.amount || 0)) : money(ev.max * (ev.fee.amount || 0), ev.fee.currency)) : '';
			if (ev.fee.in === 'credits') b[2].append(node('small', '', ' credits'));
			// A square an entry, and what its colours are
			const clubAdds = full ? Math.max(0, full.prize - full.fund) : 0, keeps = full ? Math.max(0, full.fund - full.prize) : 0, entries = full ? full.prize - clubAdds : 0;
			bar.replaceChildren(full && u > 0 ? squares(u, entries, keeps, clubAdds) : node('div'));
			const mark = (cls, words) => { const x = node('span'); x.append(node('i', 'mg-sq-box ' + cls), document.createTextNode(' ' + words)); return x; };
			key.replaceChildren(...(!full || !full.fund ? []
				: [mark('is-in', (clubAdds ? 'From entries ' : 'Prize ') + money(entries, cur)),
					clubAdds ? mark('pz-adds', 'Club adds ' + money(clubAdds, cur)) : keeps ? mark('pz-club', 'Club keeps ' + money(keeps, cur)) : node('span', 'muted', 'Every rand to the prize')]));
			[...ticks.children].forEach((t, i) => t.classList.toggle('is-passed', st.percent >= i * 25));
			range.setAttribute('aria-valuetext', st.percent + '%');
			least.sign.textContent = adds.sign.textContent = cur === 'ZAR' ? 'R' : cur;
			covers.textContent = u === null ? 'The club has no price for a credit on the site, so the entries cannot be worked out in money.' : say(s, ev, u);
			const base = full || s.floor;
			prizeSum.put(!on ? 'Prize money' : !full ? (st.guaranteed ? 'The guarantee' : 'The entry fund') : st.guaranteed > full.share ? 'The guarantee' : money(full.fund, cur) + ' × ' + st.percent + '%',
				!on ? 'Not set' : !full && !st.guaranteed ? st.percent + '%' : money(base.prize, cur));
			subsidySum.put(on ? money(base.prize, cur) + ' + ' + money(st.subsidy, cur) : '', on ? money(base.total, cur) : '');
			subsidySum.row.hidden = !on || !(st.subsidy > 0);
			// The places
			const won = misfit ? 0 : placesOf(st.split);   // to be set again: no square is filled
			if (count.value !== won) count.set(won); else count.redraw();
			const oneRow = entrants() <= 16;   // one row, its squares as large as fit
			many.classList.toggle('is-row', oneRow);
			if (oneRow) many.style.setProperty('--n', String(entrants()));
			if (!on) {
				// Nothing set: no place wins anything yet
				many.hidden = bars.el.hidden = rows.hidden = placesSum.row.hidden = true;
				said.hidden = false;
				said.textContent = 'Not set. Set the prize money first.';
			} else {
				many.hidden = false;
				bars.el.hidden = rows.hidden = placesSum.row.hidden = misfit;
				said.hidden = !misfit;
				said.textContent = misfit && tooMany ? 'More places win than the maximum entrants. Set how many places win again.' : misfit ? 'The format has changed, and ' + (placesOf(st.split) === 1 ? '1 place no longer fits' : placesOf(st.split) + ' places no longer fit') + ' it. Set how many places win again.' : '';
				const shown = full || s.floor;
				st.split.forEach((g2, i) => {
					lines[i].share.textContent = pct(g2.share / g2.places) + (full || st.guaranteed ? ' = ' + money(shown.each[i], cur) + (g2.places > 1 ? ' each' : '') : g2.places > 1 ? ' each' : '');
				});
				bars.draw();
				placesSum.put(full || st.guaranteed || st.subsidy ? 'Shared out' : '', full || st.guaranteed || st.subsidy ? money(shown.total, cur) : '');
			}
			drawSummary(ev, s, on, cur);
			if (opts.onChange) opts.onChange();
		}

		function drawSummary(ev, s, on, cur) {
			const full = s.full, out = [];
			const row = (cls, a, paid, house) => {
				const r = node('div', 'pz-row' + (cls ? ' ' + cls : ''));
				r.append(node('span', '', a), node('em', '', paid), ...(full ? [node('b', '', house)] : []));
				out.push(r);
			};
			const club = (n) => (n < 0 ? 'puts in ' : 'keeps ') + money(Math.abs(n), cur);
			const m = (k) => [money(s.paid[k], cur), full ? money(full[k], cur) : ''];
			row('is-head', '', 'Paid', 'Full house');
			row('', 'Entries', String(ev.count ? ev.count.paid : 0), String(ev.max || ''));
			row('', 'Entry fund', ...m('fund'));
			if (!on) row('is-sum is-line', 'Prize money', 'Not set', 'Not set');
			else {
				row('', st.percent + '% of the fund', ...m('share'));
				row('', 'Guaranteed', money(st.guaranteed, cur), money(st.guaranteed, cur));
				row('', 'Subsidy', money(st.subsidy, cur), money(st.subsidy, cur));
				row('is-sum is-line', 'Prize money', ...m('total'));
				row('', 'The club', club(s.paid.club), full ? club(full.club) : '');
				if (!misfit) names(st.split, ev.team).forEach((name, i) => row(i ? '' : 'is-line', name, money(s.paid.each[i], cur), full ? money(full.each[i], cur) : ''));
			}
			table.classList.toggle('is-one', !full);
			table.replaceChildren(...out);
		}

		// It stops only where equal players stay together: 4, then 8. A finger going across the squares
		// passes other numbers, so the shares set for each are kept, and are there when it comes back
		const splits = {};
		let at = placesOf(st.split);
		const setPlaces = (n) => resize(() => {
			const groups = groupsFor(n, now().format);
			splits[at] = st.split;
			st.split = splits[n] && sameGroups(splits[n], groups) ? splits[n] : startSplit(n, now().format);
			at = n;
			drawPlaces();
			refresh();
		});
		range.addEventListener('input', () => resize(refresh));

		drawPlaces();
		refresh();
		return {
			cards: [prize, subsidy, places, summary],
			refresh: () => { refresh(); },
			isOn: (k) => (k === 'prize' ? st.percent > 0 || st.guaranteed > 0 : k === 'subsidy' ? st.subsidy > 0 : set(st)),
			wrong: () => {
				if (isNaN(least.value())) return 'The guaranteed amount is a whole number, 0 or more.';
				if (isNaN(adds.value())) return 'The subsidy is a whole number, 0 or more.';
				return set(st) && misfit ? 'Set how many places win again: ' + (tooMany ? 'there are more than the maximum entrants.' : 'the format has changed.') : '';
			},
			value: () => asKept(st),
			changed: () => JSON.stringify(asKept(st)) !== was
		};
	}

	return { AREA, money, commas, feeWords, set, unit, sums, line, winnings, allowed, fits, startSplit, part };
})();

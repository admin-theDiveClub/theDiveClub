// Demo mode (UV, 13 Dec; docs/design/home-cue-sports.md §5): "all the
// functionality but without the network functionality", "click on anything safely
// to see what it will do". While it is on, nothing a page does is kept: not on
// the event it was turned on for, nor on a scorecard opened from it. A reload
// ends it.
//
// How: the acts of the demo are kept in this tab, in order. Every call a page
// makes goes to one database function instead (tdc_demo), with those acts: it
// runs them through the site's own functions, answers, and undoes all of it. So
// a page works as it always does, and its answers and refusals are the real ones.
// What the pages ask at one moment goes together, one request after the other,
// so each act is seen by what is asked after it.
//
//   TDCDemo.on                 whether this page is in a demo
//   TDCDemo.start()            on from here
//   TDCDemo.end()              off: the page is read again as it really is
//   TDCDemo.guide = fn         a guide to what the demo is of: the pill's Guide runs it
//   TDCDemo.note               { … } anything a page keeps with the demo (set:
//                              TDCDemo.note = {…}), gone with it
//
// The pages of a demo are the event's and the scorecard (PAGES). On any other the
// demo waits, and what is done there is real. The browser's Back goes on with it;
// a link from such a page ends it, so nobody scores a real match in a demo they
// had forgotten.
//
// Off in a demo, as none of it could be undone: pictures added or removed,
// payments, messages to anybody else's phone, and live updates from other
// devices. What the database refuses in one is private.tdc_demo_off.
//
// Needs: supabaseClient.js, straight before it; parts/common.js for its pill.
const TDCDemo = (() => {
	'use strict';
	const AREA = 'Demo', STORE = 'tdc.demo', KEEP = 'tdc.demo.keep';
	const PAGES = /^\/(competition\/(my-match\/)?|match\/)(index\.html)?$/;
	const here = PAGES.test(location.pathname);
	const REAL = new Set(['tdc_record_device', 'tdc_link_my_league_records']);   // the site's own on every page, not the demo's: kept as ever
	const read = () => { try { return JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch (e) { console.error('[' + AREA + '] the demo could not be read.', e); return null; } };
	const write = () => { try { sessionStorage.setItem(STORE, JSON.stringify(held)); } catch (e) { console.error('[' + AREA + '] the demo could not be kept for the next page.', e); } };
	const clear = () => {
		try {
			sessionStorage.removeItem(STORE);
			sessionStorage.removeItem(KEEP);
			// What a scorecard kept to send once back online (match.js, queueKey)
			Object.keys(localStorage).filter((k) => k.startsWith('tdc.match.') && k.endsWith('.demo.queue')).forEach((k) => localStorage.removeItem(k));
		} catch (e) { /* no storage: nothing kept, nothing to clear */ }
	};

	// A reload ends it (UV), but not the one below, after the back button; so does
	// coming in from a page that is not a demo's
	const from = (() => { try { const u = new URL(document.referrer); return u.origin === location.origin && PAGES.test(u.pathname); } catch (e) { return false; } })();   // none: opened from nowhere
	const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
	let kept = false;
	try { kept = sessionStorage.getItem(KEEP) === '1'; sessionStorage.removeItem(KEEP); } catch (e) { /* no storage, no demo */ }
	if (here && nav && !kept && (nav.type === 'reload' || (nav.type === 'navigate' && !from))) clear();
	let held = here ? read() : null;   // { n: the last number given, calls: [{ n, fn, args }], note }

	// Back to a page the browser had kept whole: the demo has moved on since
	window.addEventListener('pageshow', (e) => {
		if (!e.persisted || !here || !(held || read())) return;
		try { sessionStorage.setItem(KEEP, '1'); } catch (err) { /* it reloads out of the demo */ }
		location.reload();
	});

	// ─── Asking ───
	const real = { rpc: supabaseClient.rpc, from: supabaseClient.from, channel: supabaseClient.channel.bind(supabaseClient), functions: supabaseClient.functions, storage: supabaseClient.storage };
	let waiting = [], out = false;
	const ask = (what) => new Promise((done) => { waiting.push({ what, done }); send(); });
	async function send() {
		if (out) return;
		out = true;
		await null;   // everything asked in the same breath goes together
		while (waiting.length) {
			const batch = waiting;
			waiting = [];
			const asks = batch.map(({ what }) => Object.assign({ n: ++held.n }, what));
			write();   // a number given is never given again, whatever comes of it
			const { data, error } = await real.rpc('tdc_demo', { p_calls: held.calls, p_asks: asks });
			if (error) { batch.forEach((b) => b.done({ data: null, error })); continue; }
			if (data.lost.length) console.error('[' + AREA + '] something real has changed since: part of the demo no longer goes through.', data.lost);
			data.answers.forEach((a, i) => { if (a.wrote && !a.error) held.calls.push(asks[i]); });
			write();
			batch.forEach((b, i) => { const a = data.answers[i]; b.done(a.error ? { data: null, error: a.error } : { data: a.data, error: null }); });
		}
		out = false;
	}

	// "id, name, tbl_venues(name)" → { cols, with }: what tdc_demo reads
	const BY = { tbl_tournaments: 'tournament_id', tbl_league_seasons: 'league_season_id', tbl_leagues: 'league_id', tbl_venues: 'venue_id', tbl_players: 'player_id' };
	const OF = { tbl_frame_participants: 'frame_id' };   // a list of the rows that point here
	function columns(words) {
		const spec = { cols: [], with: [] }, parts = [];
		let depth = 0, part = '';
		for (const c of words) {
			if (c === ',' && !depth) { parts.push(part); part = ''; continue; }
			if (c === '(') depth++;
			if (c === ')') depth--;
			part += c;
		}
		for (const p of parts.concat(part).map((x) => x.trim()).filter(Boolean)) {
			const inner = p.match(/^(\w+)\s*\((.*)\)$/s);
			if (!inner) { if (p !== '*') spec.cols.push(p); continue; }
			if (!BY[inner[1]] && !OF[inner[1]]) throw new Error('a demo cannot read ' + inner[1] + ' inside another table.');
			spec.with.push(Object.assign({ table: inner[1] }, OF[inner[1]] ? { of: OF[inner[1]] } : { by: BY[inner[1]] }, columns(inner[2])));
		}
		return spec;
	}
	// What a page builds its call with, as the client's: filters, then awaited.
	// Sent once, when first awaited
	function builder(start) {
		let one = null, sent = null;
		const read = start.read, filter = (f) => { if (!read) throw new Error('a demo cannot filter a function’s answer.'); read.where.push(f); return self; };
		const self = {
			select(words) { if (read && words) Object.assign(read, columns(words)); return self; },
			eq: (col, v) => filter({ col, eq: v }), in: (col, v) => filter({ col, in: v }), is: (col, v) => filter({ col, is: v }),
			order(col, o) { read.order.push({ col, down: !!(o && o.ascending === false) }); return self; },
			limit(n) { read.limit = n; return self; },
			single() { one = 'single'; return self; }, maybeSingle() { one = 'maybe'; return self; },
			then(yes, no) { return (sent = sent || go()).then(yes, no); },
			catch(no) { return self.then(undefined, no); },
			finally(f) { return self.then((v) => { f(); return v; }, (e) => { f(); throw e; }); }
		};
		const off = () => { sent = Promise.resolve({ data: null, error: { message: 'That is off in a demo: nothing here is real.' } }); return self; };
		if (read) for (const k of ['insert', 'update', 'upsert', 'delete']) self[k] = off;
		async function go() {
			const got = await ask(start);
			if (got.error || !one) return got;
			const rows = [].concat(got.data == null ? [] : got.data);
			if (rows.length > 1 || (one === 'single' && !rows.length)) return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
			return { data: rows[0] === undefined ? null : rows[0], error: null };
		}
		return self;
	}

	const silent = { on: () => silent, subscribe: () => silent, unsubscribe: () => Promise.resolve('ok'), send: () => Promise.resolve('ok'), presenceState: () => ({}) };
	const refused = (words) => Promise.resolve({ data: null, error: { message: words } });
	supabaseClient.rpc = (fn, args, o) => {
		if (!held || REAL.has(fn)) return real.rpc(fn, args, o);
		TDCNet.asked();
		return builder({ fn, args: args || {} });
	};
	supabaseClient.from = (table) => {
		if (!held) return real.from(table);
		TDCNet.asked();
		return builder({ read: { table, cols: [], with: [], where: [], order: [] } });
	};
	supabaseClient.channel = (...a) => (held ? silent : real.channel(...a));
	const removeChannel = supabaseClient.removeChannel.bind(supabaseClient);
	supabaseClient.removeChannel = (c) => (c === silent ? Promise.resolve('ok') : removeChannel(c));
	Object.defineProperty(supabaseClient, 'functions', { configurable: true, get: () => (!held ? real.functions : {
		invoke: (name) => (/^(notify|send)-/.test(name) ? Promise.resolve({ data: { sent: 0, note: 'a demo' }, error: null }) : refused('Payments are off in a demo.'))
	}) });
	Object.defineProperty(supabaseClient, 'storage', { configurable: true, get: () => (!held ? real.storage : {
		from: (bucket) => ({ getPublicUrl: (...a) => real.storage.from(bucket).getPublicUrl(...a), upload: () => refused('Pictures are off in a demo.'), remove: () => refused('Pictures are off in a demo.') })
	}) });

	// ─── The pill ───
	let guide = null;
	// The message pill (parts/common.js) at the top of the page, with the way out
	function pill() {
		const main = document.querySelector('main');
		let el = document.getElementById('tdc-demo');
		if (!held || !main || typeof TDCParts === 'undefined') { if (el) el.remove(); return; }
		if (!el) {
			el = document.createElement('div');
			el.id = 'tdc-demo';
			el.className = 'mg-seen-as tdc-demo';
			main.prepend(el);
		}
		const button = (words, on) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'btn btn-secondary btn-sm';
			b.textContent = words;
			b.addEventListener('click', on);
			return b;
		};
		TDCParts.message(el, 'Demo: nothing is saved', { hint: 'Try anything. Reloading the page ends it.', buttons: [...(guide ? [button('Guide', guide)] : []), button('End the demo', end)] });
	}
	function start() {
		held = { n: 0, calls: [], note: null };
		write();
		pill();
	}
	function end() {
		clear();
		location.reload();
	}
	if (here) {
		if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pill); else pill();
	}

	return { start, end, pill, set guide(fn) { guide = fn; pill(); }, get on() { return !!held; }, get note() { return held ? held.note : null; }, set note(v) { if (held) { held.note = v; write(); } },
		// A demo made on another page (parts/new-event.js): ready, its first acts, then
		// its page opened; or drop, and that page is back to real
		ready() { held = { n: 0, calls: [], note: null }; },
		leave(url) { write(); try { sessionStorage.setItem(KEEP, '1'); } catch (e) { /* write has said so */ } location.href = url; },
		drop() { held = null; clear(); } };
})();

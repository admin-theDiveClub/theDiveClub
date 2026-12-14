// Demo mode (UV, 13 Dec; docs/design/home-cue-sports.md §5): "all the
// functionality but without the network functionality", "click on anything safely
// to see what it will do". While it is on, nothing a page does is kept: not on
// the event it was turned on for, nor on a scorecard opened from it. A reload
// ends it.
//
// It runs in this browser, on a database of its own (demo-db.js; UV, 14 Dec;
// docs/design/demo-in-the-phone.md), with the site's own tables and functions in it,
// so a page works as it always does and its answers and refusals are the real ones.
// What is done is kept in this tab, in order, and done again when the next page
// opens. Nothing of it leaves the phone. It is of one of two things:
//   something made up, from a New pop-up, or an AI's link (ai-link.js) (ready); nobody need
//     be signed in (GUEST)
//   a real event, by the switch on its Status card (start): its rows, read once from
//     the site (tdc_demo_copy) and kept in this browser beside the pictures
// The site is still asked, in either: its venues, as a demo is made; who is found by a
// search (SEARCHES), of whom only somebody chosen comes into the demo; and, on a real
// event, what is about more than the event (BEYOND): a real player's profile, a
// club, the nights before. What cannot be real is pretended: a picture or a document
// stays in this browser (files), and Pay marks an entry paid (tools/demo-db/demo.sql).
//
//   TDCDemo.on                 whether this page is in a demo
//   TDCDemo.start(id)          on from here, of this real event; throws what went wrong
//   TDCDemo.end()              off: the real event as it really is, or the home page,
//                              if it was made up
//   TDCDemo.deleted()          what the page shows was deleted in it: the real event,
//                              still in the demo, or the end of it
//   TDCDemo.guide = fn         a guide to what the demo is of: the pill's Guide runs it
//   TDCDemo.link(url)          the address a code or Share gives: the home page, in a
//                              demo, as nobody else can open what it shows (UV, 14
//                              Dec); else url
//   TDCDemo.note               { … } anything a page keeps with the demo (set:
//                              TDCDemo.note = {…}), gone with it
//
// The pages of a demo are the event's, its TV page, the scorecard (PAGES) and the
// profile of somebody made up for it (demoPage). On any other the demo waits, and what
// is done there is real. The browser's Back goes on with it; a link from such a page
// ends it, and so does opening another real event or match from the demo (outside,
// said on the pill), so nobody scores a real match in a demo they had forgotten.
//
// Off in every demo: messages to anybody else's phone, and live updates from other
// devices. What the database refuses in one is private.tdc_demo_off.
//
// Needs: supabaseClient.js, straight before it; parts/common.js for its pill;
// demo-db.js, which it fetches itself.
const TDCDemo = (() => {
	'use strict';
	const AREA = 'Demo', STORE = 'tdc.demo', KEEP = 'tdc.demo.keep';
	const PAGES = /^\/(competition\/(my-match\/|tv\/)?|match\/)(index\.html)?$/, PROFILE = /^\/players\/(index\.html)?$/;
	const MADE = /^de3[0-9a-f]{5}-[0-9a-f]{4}-[0-9a-f]{4}-8000-/;   // an id made in a demo (private.tdc_new_id)
	const demoPage = (u) => PAGES.test(u.pathname) || (PROFILE.test(u.pathname) && MADE.test(u.searchParams.get('p') || ''));
	const here = demoPage(new URL(location.href));
	const REAL = new Set(['tdc_record_device', 'tdc_link_my_league_records']);   // the site's own on every page, not the demo's: kept as ever
	// Who a demo belongs to when nobody is signed in: a player of their own in it
	const GUEST = { id: 'de300000-0000-0000-8000-000000000001', user_id: 'de300000-0000-0000-8000-000000000002', display_name: 'You', first_name: 'You', last_name: null, avatar_path: null };
	const VERSION = (() => { try { return new URL(document.currentScript.src).search; } catch (e) { return ''; } })();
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
	const from = (() => { try { const u = new URL(document.referrer); return u.origin === location.origin && demoPage(u); } catch (e) { return false; } })();   // none: opened from nowhere
	const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
	let kept = false, last = here ? read() : null;   // last: the demo that was on, whatever becomes of it
	try { kept = sessionStorage.getItem(KEEP) === '1'; sessionStorage.removeItem(KEEP); } catch (e) { /* no storage, no demo */ }
	if (here && nav && !kept && (nav.type === 'reload' || (nav.type === 'navigate' && !from))) clear();
	// { n: the last number given, calls: [{ n, fn, args }], note, me, people, guest, tag,
	// venues }; of a real event also { event: its id, has: the ids of it and its matches }
	let held = here ? read() : null;
	const shown = ['c', 'm', 'p'].map((k) => new URLSearchParams(location.search).get(k)).filter(Boolean);
	// Another real event or match, opened from the demo: not in it, so it is over
	const outside = !!held && shown.some((id) => !MADE.test(id) && !(held.has || []).includes(id));
	if (outside) { last = held; held = null; clear(); }

	// A match, an event or a player made in a demo is nowhere once the demo has gone:
	// the real event it was of, or home, where demos are made (UV, 14 Dec)
	let gone = false;
	function away() {
		gone = true;   // nothing more is asked: the page is on its way out
		location.replace(last && last.event ? '/competition/?c=' + last.event : '/');
	}
	if (here && !held && shown.some((id) => MADE.test(id))) away();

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
			const { data, error } = await TDCNet.during(inside(asks));
			if (error) { batch.forEach((b) => b.done({ data: null, error })); continue; }
			if (data.lost.length) console.error('[' + AREA + '] something real has changed since: part of the demo no longer goes through.', data.lost);
			data.answers.forEach((a, i) => { if (a.wrote && !a.error) held.calls.push(asks[i]); });
			write();
			batch.forEach((b, i) => { const a = data.answers[i]; b.done(a.error ? { data: null, error: a.error } : { data: a.data, error: null }); });
		}
		out = false;
	}

	// ─── Its database ───
	let bare = null, copy = null;   // one with nobody in it yet; this demo's, its acts run
	const empty = () => (bare = bare || import('/scripts/demo-db.js' + VERSION).then((m) => m.open()).catch((e) => { bare = null; throw e; }));
	// The site's venues, read as the demo is made and kept with it
	let places = null;
	const venues = () => (places = places || Promise.resolve(real.rpc('tdc_venues')).then(({ data, error }) => {
		if (!error) return data.map((v) => ({ id: v.id, name: v.name, slug: v.slug, area: v.area, city: v.city, address: v.address, picture_path: v.picture_path, table_count: v.table_count, phone: v.phone, timezone: v.timezone }));
		console.error('[' + AREA + '] the site\'s venues could not be read, so there is none to choose in this demo.', error);
		places = null;
		return [];
	}));
	function begun() {
		if (copy) return copy;
		copy = (async () => {
			const [db, at, event] = await Promise.all([empty(), held.event ? null : held.venues || venues(), held.event ? files.event(held.tag) : null, files.load(held.tag)]);
			held.venues = at;
			await db.begin(held.me, held.people, at, event);
			const lost = [];
			for (const act of held.calls) { const a = await db.ask(act); if (a.error) lost.push({ n: act.n, fn: act.fn, message: a.error.message }); }
			return { db, lost };
		})().catch((e) => { copy = bare = null; throw e; });
		return copy;
	}
	// The asks answered one after another
	async function inside(asks) {
		try {
			const { db, lost } = await begun(), answers = [];
			for (const what of asks) {
				for (const id of JSON.stringify(what.args || '').match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g) || []) {
					if (!found.has(id)) continue;
					const p = person(found.get(id));
					found.delete(id);
					held.people.push(p);
					await db.add(p);
				}
				answers.push(await db.ask(what));
			}
			return { data: { answers, lost: lost.splice(0) }, error: null };
		} catch (e) {
			console.error('[' + AREA + '] the demo\'s own database failed.', e);
			return { data: null, error: { message: 'TDC (Error): the demo could not run in this browser: ' + (e && e.message || e) } };
		}
	}
	// A player's row, as a search or the sign-in gives it, for the demo's database
	const person = (p) => ({ id: p.id, user_id: p.user_id || null, display_name: p.display_name, avatar_path: p.avatar_path || null,
		first_name: p.first_name !== undefined ? p.first_name : (p.full_name && p.surname ? p.full_name.slice(0, -p.surname.length).trim() || null : p.full_name || null),
		last_name: p.last_name !== undefined ? p.last_name : p.surname || null });
	// The demo's people and, with a connection and a sign-in, everybody on the site
	// (UV, 14 Dec). Found is not in it yet: whoever an act then names is
	const SEARCHES = new Set(['tdc_search_referees', 'tdc_search_opponents', 'tdc_search_league_players']), found = new Map();
	async function search(what) {
		const [mine, site] = await Promise.all([ask(what), held.guest || !navigator.onLine ? { data: [] } : real.rpc('tdc_search_referees', { p_query: what.args.p_query, p_limit: what.args.p_limit || 20 })]);
		if (mine.error) return mine;
		if (site.error) console.error('[' + AREA + '] the site could not be searched: only the demo\'s own people are shown.', site.error);
		const known = new Set(mine.data.map((p) => p.id));
		const more = (site.data || []).filter((p) => !known.has(p.id));
		more.forEach((p) => found.set(p.id, p));
		return { data: mine.data.concat(more), error: null };
	}
	// What is about more than the event, of which the copy knows the event alone: the
	// site's own answer. The nights before it are the copy's, then the site's
	const BEYOND = new Set(['tdc_player_profile', 'tdc_venue', 'tdc_venue_calendar']);
	const beyond = (what) => held.event && navigator.onLine && BEYOND.has(what.fn) && !Object.values(what.args).some((id) => MADE.test(id));
	async function nights(what) {
		const [mine, site] = await Promise.all([ask(what), real.rpc(what.fn, { p_tournament_id: held.event })]);
		if (mine.error || site.error) return mine.error ? mine : site;
		const known = new Set(mine.data.map((x) => x.tournament_id).concat(what.args.p_tournament_id));
		return { data: mine.data.concat(site.data.filter((x) => !known.has(x.tournament_id))), error: null };
	}
	// Nobody signed in: the pages are told it is the guest
	if (held && held.guest) {
		const session = { access_token: 'demo', user: { id: GUEST.user_id, email: null, user_metadata: {} } };
		Object.assign(supabaseClient.auth, {
			getSession: () => Promise.resolve({ data: { session }, error: null }),
			getUser: () => Promise.resolve({ data: { user: session.user }, error: null }),
			onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
			signOut: () => Promise.resolve({ error: null })
		});
	}
	// "id, name, tbl_venues(name)" → { cols, with }: what private.tdc_demo_read takes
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
			const got = await (SEARCHES.has(start.fn) ? search(start) : beyond(start) ? real.rpc(start.fn, start.args) : held.event && start.fn === 'tdc_tournament_history' && navigator.onLine ? nights(start) : ask(start));
			if (got.error || !one) return got;
			const rows = [].concat(got.data == null ? [] : got.data);
			if (rows.length > 1 || (one === 'single' && !rows.length)) return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
			return { data: rows[0] === undefined ? null : rows[0], error: null };
		}
		return self;
	}

	// ─── Pictures and documents, in this browser ───
	// Kept in its own store (IndexedDB), as a page goes before they are done with,
	// and held here by 'bucket/path', each with an address only this browser can
	// open. The demo's database notes each too (tdc_demo_file): what checks a file
	// there checks that. A real event's rows are kept here too, by 'event:tag', as a
	// league's are more than sessionStorage takes. Gone with the demo; what a closed
	// tab left, after a day
	const files = (() => {
		const kept = new Map();   // 'bucket/path' → its address
		let store = null;
		const done = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
		const opened = () => (store = store || new Promise((yes, no) => {
			const r = indexedDB.open('tdc-demo', 1);
			r.onupgradeneeded = () => r.result.createObjectStore('files');
			r.onsuccess = () => yes(r.result);
			r.onerror = () => no(r.error);
		}).catch((e) => { store = null; throw e; }));
		const table = async (mode) => (await opened()).transaction('files', mode).objectStore('files');
		const all = (tag) => IDBKeyRange.bound(tag + '/', tag + '/\uffff');
		const have = (name, blob) => kept.set(name, URL.createObjectURL(blob));
		return {
			url: (name) => kept.get(name) || null,
			names: () => [...kept.keys()],
			async load(tag) {
				try {
					const t = await table('readonly'), [keys, rows] = await Promise.all([done(t.getAllKeys(all(tag))), done(t.getAll(all(tag)))]);
					keys.forEach((k, i) => { const name = k.slice(tag.length + 1); if (!kept.has(name)) have(name, new Blob([rows[i].bytes], { type: rows[i].type })); });
				} catch (e) { console.error('[' + AREA + '] the demo\'s pictures could not be read, so they are missing on this page.', e); }
			},
			// Its bytes, as WebKit keeps no Blob in a private window
			async keep(name, blob) { const bytes = await blob.arrayBuffer(); await done((await table('readwrite')).put({ bytes, type: blob.type, at: Date.now() }, held.tag + '/' + name)); have(name, blob); },
			async keepEvent(tag, event) { await done((await table('readwrite')).put({ event, at: Date.now() }, 'event:' + tag)); },
			async event(tag) {
				const row = await done((await table('readonly')).get('event:' + tag));
				if (!row) throw new Error('its copy of the event is no longer in this browser.');
				return row.event;
			},
			async drop(name) { kept.delete(name); await done((await table('readwrite')).delete(held.tag + '/' + name)); },
			// tag: a demo that has ended; none: every one older than a day
			async sweep(tag) {
				const t = await table('readwrite');
				if (tag) { t.delete(all(tag)); t.delete('event:' + tag); return; }
				const [keys, rows] = await Promise.all([done(t.getAllKeys()), done(t.getAll())]);
				keys.forEach((k, i) => { if (rows[i].at < Date.now() - 864e5) t.delete(k); });
			}
		};
	})();
	const swept = (tag) => files.sweep(tag).catch((e) => console.error('[' + AREA + '] a demo\'s pictures could not be cleared from this browser.', e));
	// A bucket as a page uses one (supabase-js), of those files
	function bucket(name) {
		const box = real.storage.from(name), at = (path) => name + '/' + path;
		const fails = (e) => { console.error('[' + AREA + '] a file could not be kept for the demo.', e); return { data: null, error: { message: 'TDC (Error): this browser could not keep the file for the demo: ' + (e && e.message || e) } }; };
		const self = {
			getPublicUrl: (path, ...o) => { const url = files.url(at(path)); return url ? { data: { publicUrl: url } } : box.getPublicUrl(path, ...o); },
			async upload(path, blob, o) {
				try { await files.keep(at(path), blob); } catch (e) { return fails(e); }
				const { error } = await ask({ fn: 'tdc_demo_file', args: { p_bucket: name, p_path: path, p_type: (o && o.contentType) || blob.type, p_size: blob.size } });
				return error ? { data: null, error } : { data: { path }, error: null };
			},
			async remove(paths) { try { for (const p of paths) await files.drop(at(p)); } catch (e) { return fails(e); } return { data: [], error: null }; },
			list: (folder) => Promise.resolve({ data: files.names().filter((n) => n.startsWith(at(folder) + '/')).map((n) => ({ name: n.slice(at(folder).length + 1) })), error: null }),
			async copy(one, other) { try { const r = await fetch(self.getPublicUrl(one).data.publicUrl); if (!r.ok) throw new Error('it answered ' + r.status + '.'); return self.upload(other, await r.blob()); } catch (e) { return fails(e); } },
			createSignedUrl: (path, ...o) => { const url = files.url(at(path)); return url ? Promise.resolve({ data: { signedUrl: url }, error: null }) : held.event ? box.createSignedUrl(path, ...o) : refused('That document is not in this demo.'); }
		};
		return self;
	}
	// Those pages name a new file by crypto.randomUUID, which a browser keeps from an
	// address without https: the laptop's own, where UV tries a demo on his phone
	if (here && !crypto.randomUUID) {
		crypto.randomUUID = () => { const h = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); return [h.slice(0, 8), h.slice(8, 12), '4' + h.slice(13, 16), '8' + h.slice(17, 20), h.slice(20)].join('-'); };
	}

	if (held) begun().catch(() => {});   // started before the page asks, which then says what is wrong
	else if (last) swept(last.tag);

	const silent = { on: () => silent, subscribe: () => silent, unsubscribe: () => Promise.resolve('ok'), send: () => Promise.resolve('ok'), presenceState: () => ({}) };
	const refused = (words) => Promise.resolve({ data: null, error: { message: words } });
	supabaseClient.rpc = (fn, args, o) => {
		if (gone) return new Promise(() => {});
		if (held && held.guest && REAL.has(fn)) return Promise.resolve({ data: null, error: null });   // nobody's device, nobody's records
		if (!held || REAL.has(fn)) return real.rpc(fn, args, o);
		TDCNet.asked();
		return builder({ fn, args: args || {} });
	};
	supabaseClient.from = (table) => {
		if (gone) { const never = new Proxy(() => {}, { get: (t, k) => (k === 'then' ? () => {} : never), apply: () => never }); return never; }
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
		from: bucket
	}) });

	// ─── The pill ───
	let guide = null;
	// The message pill (parts/common.js) at the top of the page, with the way out
	function pill() {
		const main = document.querySelector('main');
		let el = document.getElementById('tdc-demo');
		// None on the TV page: nothing is tapped there, and the box of its code says it is a demo
		if (!(held || outside) || !main || typeof TDCParts === 'undefined' || document.documentElement.classList.contains('tv-on')) { if (el) el.remove(); return; }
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
		if (!held) { TDCParts.message(el, 'The demo has ended: this is real', { hint: 'What you do here is saved.', buttons: [button('OK', () => el.remove())] }); return; }
		TDCParts.message(el, 'Demo: nothing is saved', { hint: 'Try anything. Reloading the page ends it.', buttons: [...(guide ? [button('Guide', guide)] : []), button('End the demo', end)] });
	}
	const fresh = (me, people) => ({ n: 0, calls: [], note: null, me: person(me), people: people.map(person), tag: Date.now().toString(36) + Math.random().toString(36).slice(2) });
	async function start(id) {
		const { data, error } = await real.rpc('tdc_demo_copy', { p_competition_id: id });
		if (error) throw error;
		const one = Object.assign(fresh(data.me, []), { event: id, has: [id].concat((data.tables.tbl_matches || []).map((m) => m.id)) });
		await files.keepEvent(one.tag, data);
		held = one;
		try { await begun(); } catch (e) { held = null; swept(one.tag); throw e; }
		write();
		pill();
		swept();
	}
	function end() {
		last = held;
		clear();
		const isReal = last.event && !shown.some((id) => MADE.test(id));
		swept(last.tag).then(isReal ? () => location.reload() : away);
	}
	function deleted() { if (held.event) leave('/competition/?c=' + held.event); else end(); }
	// instead: in place of this page, which the browser's Back would otherwise open again
	function leave(url, instead) { write(); try { sessionStorage.setItem(KEEP, '1'); } catch (e) { /* write has said so */ } if (instead) location.replace(url); else location.href = url; }
	if (here) {
		if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pill); else pill();
	}

	return { start, end, deleted, pill, leave, set guide(fn) { guide = fn; pill(); }, get on() { return !!held; }, link: (url) => (held ? location.origin + '/' : url), GUEST, get note() { return held ? held.note : null; }, set note(v) { if (held) { held.note = v; write(); } },
		// A demo made on another page (parts/new-event.js, ai-link.js): warm once one is likely, as
		// its database takes a moment; ready, its first acts, then its page opened; or
		// drop, and that page is back to real. me: their player row with its user_id,
		// or GUEST; people: whoever else real is in it
		warm() { venues(); empty().catch((e) => console.error('[' + AREA + '] the demo\'s database could not be made ready; it is tried again at Create.', e)); },
		ready(me, people) { held = Object.assign(fresh(me, people), { guest: me === GUEST }); swept(); },
		drop() { held = null; copy = bare = null; clear(); } };
})();

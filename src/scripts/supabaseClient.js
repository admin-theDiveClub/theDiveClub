// Supabase client for The Dive Club
// Requires the Supabase JS library <script> tag to be loaded before this file.

// The local copy of the database (docs/systems/tests.md, "A page against the
// local copy"; UV, 4 Dec): on this laptop only, ?db=local points the site at the
// local Supabase (npx supabase start) until ?db=live, so a page can be tried on
// a migration before it is pushed. Anywhere but localhost it cannot turn on.
// The local key is the CLI's fixed publishable key, not a secret. A banner says
// so on every page while it is on (below, once the page has loaded).
// A payments test session (10 Dec; tools/pay-tunnel/) serves this laptop's site
// and its local Supabase through one temporary https address, *.trycloudflare.com:
// there it is always the local copy, reached through that same address, as PayFast's
// pop-up needs https. Never thediveclub.org.
const TDC_TUNNEL = location.hostname.endsWith('.trycloudflare.com');
const TDC_LOCAL_DB = (() => {
	if (TDC_TUNNEL) return true;
	if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return false;
	const asked = new URLSearchParams(location.search).get('db');
	try {
		if (asked === 'local') localStorage.setItem('tdc.db', 'local');
		if (asked === 'live') localStorage.removeItem('tdc.db');
		return localStorage.getItem('tdc.db') === 'local';
	} catch (e) {
		return asked === 'local';
	}
})();
const SUPABASE_URL = TDC_TUNNEL ? location.origin : TDC_LOCAL_DB ? 'http://127.0.0.1:54321' : 'https://db.thediveclub.org';
const SUPABASE_PUBLISHABLE_KEY = TDC_LOCAL_DB ? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH' : 'sb_publishable_-G3BZ_64HC-gGrn1SOMXFQ_CE4WjO-8';
if (TDC_LOCAL_DB) {
	document.addEventListener('DOMContentLoaded', () => {
		const flag = document.createElement('div');
		flag.className = 'tdc-local-db';
		flag.setAttribute('role', 'note');
		flag.textContent = 'Local database';
		flag.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;padding:2px 8px;border-radius:4px;' +
			'background:#c0392b;color:#fff;font:600 12px/1.6 system-ui,sans-serif;pointer-events:none';
		document.body.appendChild(flag);
	});
}

// Every call the client makes goes through this fetch, which counts what is in
// flight. A checkbox that saves as it changes (tdc-controls.js) keeps its ring
// loading until the network has gone quiet: its load time is the site's own
// call, not a number (UV, 24 Oct). Counting only; nothing is changed.
const TDCNet = (() => {
	let started = 0;
	let inflight = 0;
	let waiters = [];
	let calm = null;
	const askers = [];   // onAsk: told each time a page asks (the new match page shows every call on its ring)

	// Quiet means nothing in flight for a moment, so a page's re-read straight
	// after its write is waited for too. That gap is a few promise steps and
	// the sign-in token, so the moment is short: the ring draws as soon as the
	// network really is done.
	const QUIET_MS = 50;
	function settle() {
		clearTimeout(calm);
		if (inflight) return;
		calm = setTimeout(() => {
			if (inflight) return;
			const ready = waiters;
			waiters = [];
			ready.forEach((fn) => fn());
		}, QUIET_MS);
	}

	async function counted(...args) {
		started++;
		inflight++;
		clearTimeout(calm);
		try { return await fetch(...args); }
		finally { inflight--; settle(); }
	}

	return {
		fetch: counted,
		// Work that is not the network's but is waited for as if it were: a demo's
		// own database in this browser (demo.js)
		async during(work) {
			inflight++;
			clearTimeout(calm);
			try { return await work; }
			finally { inflight--; settle(); }
		},
		// A page asking (rpc, from) counts at once: the fetch itself starts a
		// moment later, once the client has its sign-in token, and quiet must
		// not be declared in that gap.
		asked() {
			started++;
			settle();
			for (const fn of askers) {
				try { fn(); } catch (err) { console.error('[Net] a page\'s onAsk listener failed:', err); }
			}
		},
		// A page that wants to know whenever a call is asked for (match-v2.js,
		// 30 Oct). Told synchronously, before the call's fetch has started.
		onAsk(fn) { askers.push(fn); },
		get started() { return started; },
		quiet() {
			return new Promise((resolve) => { waiters.push(resolve); settle(); });
		}
	};
})();

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
	global: { fetch: TDCNet.fetch }
});
for (const name of ['rpc', 'from']) {
	const ask = supabaseClient[name].bind(supabaseClient);
	supabaseClient[name] = (...args) => { TDCNet.asked(); return ask(...args); };
}

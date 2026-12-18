// pro-feed: keeps the pro events up to date (docs/design/pro-events.md; feed.ts says how).
//
// Deploy from the repo root:  npx supabase functions deploy pro-feed --use-api
// Secrets live in Supabase (Edge Functions → Secrets), never in the repo:
//   SNOOKER_API_KEY   SnookerAPI's key (snookerapi.net)
//
// Set off every hour by the database (private.tdc_pro_tick, pg_cron), with no login: it needs
// none, because it is told nothing. Whoever calls it, it asks the database what is due, and the
// database answers once an hour at most, so a call from anybody else changes nothing.

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { run, LOG } from './feed.ts';

const env = {
	SUPABASE_URL:              Deno.env.get('SUPABASE_URL'),
	SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
};
const missingSettings = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
if (missingSettings.length) console.error(LOG, 'Missing settings:', missingSettings.join(', '));

const reply = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
	if (req.method !== 'POST') return reply(405, { error: 'TDC (Error): use POST.' });
	if (missingSettings.length) return reply(500, { error: 'TDC (Error): server is missing settings: ' + missingSettings.join(', ') });
	try {
		const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!);
		const out = await run({
			rpc: (fn, args) => admin.rpc(fn, args) as never,
			fetch,
			keys: { snooker: Deno.env.get('SNOOKER_API_KEY') },
			today: () => new Date().toISOString().slice(0, 10),
			log: (...a) => console.error(...a),
		});
		return reply(200, out);
	} catch (e) {
		console.error(LOG, 'The run failed:', e);
		return reply(500, { error: 'TDC (Error): ' + (e instanceof Error ? e.message : String(e)) });
	}
});

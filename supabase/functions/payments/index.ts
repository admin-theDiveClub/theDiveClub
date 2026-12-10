// payments
// Online payments (Payments Stage 1; docs/systems/payments.md). One function, its routes:
//   POST /payments/start    a signed-in player starts paying, or tries again (core.ts, start)
// PayFast's notice (/payments/notice) arrives in step 2's second part; Check in step 3.
//
// Deploy from the repo root:  npx supabase functions deploy payments --no-verify-jwt --use-api
// Deployed without Supabase's login check (config.toml, verify_jwt = false) because PayFast's
// notice comes with no login: each route checks what it needs itself. Start needs a signed-in
// player, checked here with auth.getUser.
//
// Settings (Supabase's own, plus two that only the local copy sets, in the gitignored
// supabase/functions/.env; tools/pay-tunnel/README.md):
//   PAYMENTS_ALLOW_SANDBOX=1   PayFast's test system may be used. Never set on production, where a
//                              sandbox account is refused (UV, 10 Dec)
//   PAYMENTS_PUBLIC_URL        the address PayFast can reach this function at (the tunnel's, in a
//                              test session). Unset on production: SUPABASE_URL

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { start } from './core.ts';

const LOG = '[payments]';

const env = {
	SUPABASE_URL:              Deno.env.get('SUPABASE_URL'),
	SUPABASE_ANON_KEY:         Deno.env.get('SUPABASE_ANON_KEY'),
	SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
};
const missingSettings = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
if (missingSettings.length) console.error(LOG, 'Missing settings:', missingSettings.join(', '));

const ALLOW_SANDBOX = Deno.env.get('PAYMENTS_ALLOW_SANDBOX') === '1';
const PUBLIC_URL = (Deno.env.get('PAYMENTS_PUBLIC_URL') || env.SUPABASE_URL || '').replace(/\/+$/, '');

// The site's own pages. In a test session (the local copy only) also the tunnel's address.
const ALLOWED_ORIGINS = ['https://thediveclub.org', 'http://localhost:8080'];
function allowedOrigin(origin: string): boolean {
	return ALLOWED_ORIGINS.includes(origin) || (ALLOW_SANDBOX && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin));
}

function corsHeaders(req: Request): Record<string, string> {
	const origin = req.headers.get('Origin') ?? '';
	return {
		'Access-Control-Allow-Origin': allowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0],
		'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
		'Access-Control-Allow-Methods': 'POST, OPTIONS',
		'Vary': 'Origin',
	};
}

function reply(req: Request, status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
	});
}

const admin = createClient(env.SUPABASE_URL ?? '', env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
	auth: { persistSession: false, autoRefreshToken: false },
});

// The part of the path after the function's name: /payments/start → /start
function routeOf(req: Request): string {
	const path = new URL(req.url).pathname;
	const at = path.indexOf('/payments');
	return (at < 0 ? path : path.slice(at + '/payments'.length)) || '/';
}

async function startRoute(req: Request): Promise<Response> {
	const origin = req.headers.get('Origin') ?? '';
	if (!allowedOrigin(origin)) return reply(req, 403, { error: 'TDC (Error): payments start only from the site\'s own pages.' });
	const authHeader = req.headers.get('Authorization') ?? '';
	if (!authHeader.startsWith('Bearer ')) return reply(req, 401, { error: 'Please sign in to pay.' });

	const asUser = createClient(env.SUPABASE_URL ?? '', env.SUPABASE_ANON_KEY ?? '', {
		global: { headers: { Authorization: authHeader } },
		auth: { persistSession: false, autoRefreshToken: false },
	});
	const { data: { user }, error: userError } = await asUser.auth.getUser(authHeader.slice('Bearer '.length));
	if (userError || !user) return reply(req, 401, { error: 'Please sign in to pay.' });

	let input: Record<string, unknown>;
	try {
		input = await req.json();
	} catch {
		return reply(req, 400, { error: 'TDC (Error): the request was not readable.' });
	}

	const result = await start({
		asUser,
		admin,
		fetch,
		allowSandbox: ALLOW_SANDBOX,
		notifyUrl: PUBLIC_URL + '/functions/v1/payments/notice',
		log: (message, detail) => console.error(LOG, message, detail ?? ''),
	}, input ?? {}, { origin, email: user.email ?? null });
	return reply(req, result.status, result.body);
}

Deno.serve(async (req) => {
	if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
	if (missingSettings.length) return reply(req, 500, { error: 'TDC (Error): the payments function is missing its settings.' });
	const route = routeOf(req);
	try {
		if (route === '/start' && req.method === 'POST') return await startRoute(req);
		return reply(req, 404, { error: 'TDC (Error): no such payments route: ' + req.method + ' ' + route });
	} catch (err) {
		console.error(LOG, 'unexpected problem on ' + route, err);
		return reply(req, 500, { error: 'TDC (Error): unexpected problem in payments.' });
	}
});

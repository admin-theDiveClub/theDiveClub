// payments
// Online payments (Payments Stage 1; docs/systems/payments.md). One function, its routes:
//   POST /payments/start    a signed-in player starts paying, or tries again (core.ts, start)
//   POST /payments/notice   PayFast's notice that a payment happened (core.ts, notice): saved,
//                           checked, decided; no login (PayFast's server sends it)
//   POST /payments/check    the site owner checks an account's details with PayFast's API
//                           (core.ts, check): a signed ping; accepted, checked_at is set
//   POST /payments/history  the late check (core.ts, history): PayFast's transaction history read
//                           for the accounts the database says are due; set off by any signed-in
//                           page load (tdc.js, flushPaymentHistory), which can only ask for it
//
// Deploy from the repo root:  npx supabase functions deploy payments --no-verify-jwt --use-api
// Deployed without Supabase's login check (config.toml, verify_jwt = false) because PayFast's
// notice comes with no login: each route checks what it needs itself. Start, Check and the late
// check need a signed-in caller from the site's own pages, checked here (signedIn) with auth.getUser.
//
// Settings (Supabase's own, plus two that only the local copy sets, in the gitignored
// supabase/functions/.env; tools/pay-tunnel/README.md):
//   PAYMENTS_ALLOW_SANDBOX=1   PayFast's test system may be used. Never set on production, where a
//                              sandbox account is refused (UV, 10 Dec)
//   PAYMENTS_PUBLIC_URL        the address PayFast can reach this function at (the tunnel's, in a
//                              test session). Unset on production: SUPABASE_URL

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { start, check, history, notice, SOURCE_HEADERS } from './core.ts';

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

// The site's own pages. On the local copy (its settings allow the sandbox) also the tunnel's address
// in a test session, and this laptop on any port (the page checks serve the site on their own).
const ALLOWED_ORIGINS = ['https://thediveclub.org', 'http://localhost:8080'];
function allowedOrigin(origin: string): boolean {
	return ALLOWED_ORIGINS.includes(origin)
		|| (ALLOW_SANDBOX && (/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin) || /^http:\/\/localhost:\d{2,5}$/.test(origin)));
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

// A signed-in caller from the site's own pages, with a database client as them and what they sent;
// or the answer that refuses them
async function signedIn(req: Request, what: string, signIn: string) {
	const origin = req.headers.get('Origin') ?? '';
	if (!allowedOrigin(origin)) return { refused: reply(req, 403, { error: 'TDC (Error): ' + what + ' only from the site\'s own pages.' }) };
	const authHeader = req.headers.get('Authorization') ?? '';
	if (!authHeader.startsWith('Bearer ')) return { refused: reply(req, 401, { error: signIn }) };

	const asUser = createClient(env.SUPABASE_URL ?? '', env.SUPABASE_ANON_KEY ?? '', {
		global: { headers: { Authorization: authHeader } },
		auth: { persistSession: false, autoRefreshToken: false },
	});
	const { data: { user }, error: userError } = await asUser.auth.getUser(authHeader.slice('Bearer '.length));
	if (userError || !user) return { refused: reply(req, 401, { error: signIn }) };

	let input: Record<string, unknown>;
	try {
		input = (await req.json()) ?? {};
	} catch {
		return { refused: reply(req, 400, { error: 'TDC (Error): the request was not readable.' }) };
	}
	return { origin, asUser, user, input };
}

async function startRoute(req: Request): Promise<Response> {
	const caller = await signedIn(req, 'payments start', 'Please sign in to pay.');
	if ('refused' in caller) return caller.refused!;
	const { origin, asUser, user, input } = caller;

	const result = await start({
		asUser,
		admin,
		fetch,
		allowSandbox: ALLOW_SANDBOX,
		notifyUrl: PUBLIC_URL + '/functions/v1/payments/notice',
		log: (message, detail) => console.error(LOG, message, detail ?? ''),
	}, input, { origin, email: user.email ?? null });
	return reply(req, result.status, result.body);
}

async function checkRoute(req: Request): Promise<Response> {
	const caller = await signedIn(req, 'Check runs', 'Please sign in to check a payment account.');
	if ('refused' in caller) return caller.refused!;
	const result = await check({
		asUser: caller.asUser,
		admin,
		fetch,
		allowSandbox: ALLOW_SANDBOX,
		now: () => new Date(),
		log: (message, detail) => console.error(LOG, message, detail ?? ''),
	}, caller.input);
	return reply(req, result.status, result.body);
}

// The site owner's push for a notice that went wrong: the database has written the notification
// rows; notify-push sends whatever is waiting (it takes the service key as well as a login).
async function pushWaiting(): Promise<void> {
	const res = await fetch((env.SUPABASE_URL ?? '') + '/functions/v1/notify-push', {
		method: 'POST',
		headers: { Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, apikey: env.SUPABASE_SERVICE_ROLE_KEY ?? '' },
		signal: AbortSignal.timeout(10000),
	});
	if (!res.ok) throw new Error('notify-push answered ' + res.status + ': ' + (await res.text()).slice(0, 200));
}

// The late check: anybody signed in may set it going, as a page sets the push sweep going; what it
// reads, and when, the database decides
async function historyRoute(req: Request): Promise<Response> {
	const caller = await signedIn(req, 'the late check runs', 'Please sign in.');
	if ('refused' in caller) return caller.refused!;
	const result = await history({
		admin,
		fetch,
		allowSandbox: ALLOW_SANDBOX,
		now: () => new Date(),
		push: pushWaiting,
		log: (message, detail) => console.error(LOG, message, detail ?? ''),
	});
	return reply(req, result.status, result.body);
}

// A notice is a few hundred bytes; anything far bigger is not PayFast's
const NOTICE_MAX = 16384;

async function noticeRoute(req: Request): Promise<Response> {
	const answer = (status: number, body: unknown) =>
		new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
	if (Number(req.headers.get('Content-Length') || 0) > NOTICE_MAX) return answer(413, { error: 'TDC (Error): that is too big for a notice.' });
	const body = await req.text();
	if (body.length > NOTICE_MAX) return answer(413, { error: 'TDC (Error): that is too big for a notice.' });
	// Where it came from, as the headers say, kept with it (the source check reads the first)
	const source: Record<string, string> = {};
	for (const name of SOURCE_HEADERS) {
		const value = req.headers.get(name);
		if (value) source[name] = value.slice(0, 200);
	}
	const result = await notice({
		admin,
		fetch,
		allowSandbox: ALLOW_SANDBOX,
		push: pushWaiting,
		log: (message, detail) => console.error(LOG, message, detail ?? ''),
	}, body, source);
	return answer(result.status, result.body);
}

Deno.serve(async (req) => {
	if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
	if (missingSettings.length) return reply(req, 500, { error: 'TDC (Error): the payments function is missing its settings.' });
	const route = routeOf(req);
	try {
		if (route === '/start' && req.method === 'POST') return await startRoute(req);
		if (route === '/notice' && req.method === 'POST') return await noticeRoute(req);
		if (route === '/check' && req.method === 'POST') return await checkRoute(req);
		if (route === '/history' && req.method === 'POST') return await historyRoute(req);
		return reply(req, 404, { error: 'TDC (Error): no such payments route: ' + req.method + ' ' + route });
	} catch (err) {
		console.error(LOG, 'unexpected problem on ' + route, err);
		return reply(req, 500, { error: 'TDC (Error): unexpected problem in payments.' });
	}
});

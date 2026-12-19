// cuescore-import (docs/design/cuescore.md): /staff/import/ brings a CueScore event in.
//
// POST { link, choices?, answers?, save? } with the owner's login. The function fetches the event from
// CueScore's public API (never the browser), reads it as ours (cuescore.ts), and hands it to
// the database, which builds it as the owner: a preview builds it and rolls it back, Save
// keeps it with CueScore's raw answers. Only the site owner gets past the first check.
//
// It talks to the database directly (SUPABASE_DB_URL, which Supabase provides), not through
// the API: the API stops every statement at 8 seconds, and a league with its frames takes
// longer. The database function it calls can be called by nothing else.
//
// Deploy from the repo root:  npx supabase functions deploy cuescore-import --use-api
// Supabase provides SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_DB_URL. No secrets of ours.

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import postgres from 'npm:postgres@3.4.5';
import { idOf, normalize, urls, type Answers, type Event } from './cuescore.ts';

const LOG = '[cuescore-import]';
const STEP = 'Step: ';

// Browsers may only call this from our own site. Not the security check (the owner check is)
const ALLOWED_ORIGINS = ['https://thediveclub.org', 'http://localhost:8080'];

function corsHeaders(req: Request): Record<string, string> {
	const origin = req.headers.get('Origin') ?? '';
	return {
		'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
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

const env = {
	SUPABASE_URL:      Deno.env.get('SUPABASE_URL'),
	SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
	SUPABASE_DB_URL:   Deno.env.get('SUPABASE_DB_URL'),
};
const missingSettings = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
if (missingSettings.length) console.error(LOG, 'Missing settings:', missingSettings.join(', '));

// One of CueScore's answers, as JSON, or a clear failure
async function fetchJson(url: string, what: string): Promise<unknown> {
	let res: Response;
	try {
		res = await fetch(url, { signal: AbortSignal.timeout(90_000), headers: { Accept: 'application/json' } });
	} catch (e) {
		throw new Error('CueScore did not answer for the ' + what + ' (' + (e as Error).message + ').');
	}
	if (!res.ok) throw new Error('CueScore answered ' + res.status + ' for the ' + what + '.');
	const text = await res.text();
	try {
		return JSON.parse(text);
	} catch {
		throw new Error('CueScore\'s ' + what + ' was not JSON (' + text.slice(0, 80).replace(/\s+/g, ' ') + ').');
	}
}

async function gzip(text: string): Promise<Uint8Array> {
	const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

// The owner's choices: CueScore id → one of our players' ids, or null for a new walk-in. An id
// with - is a second person the owner made of one who played for two teams (cuescore.ts)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function choicesOf(value: unknown): Record<string, string | null> | null {
	if (value == null) return null;
	if (typeof value !== 'object' || Array.isArray(value)) throw new Error('the players chosen are not a list.');
	const out: Record<string, string | null> = {};
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		if (!/^-?\d{1,14}$/.test(k) || (v !== null && (typeof v !== 'string' || !UUID.test(v)))) {
			throw new Error('a player chosen is not one of ours (' + k + ').');
		}
		out[k] = v as string | null;
	}
	return out;
}

// The owner's answers to the log's questions (cuescore.ts, Question): its key → the answer
const ANSWERS: [RegExp, string[]][] = [[/^teams:\d{1,12}$/, ['moved', 'two']], [/^one:\d{1,12}(\+\d{1,12}){1,9}$/, ['same', 'two']],
	[/^frames:empty$/, ['drop', 'skip']], [/^frames:(missing|nil)$/, ['unplayed', 'skip']], [/^frames:lineup$/, ['played', 'skip']]];
function answersOf(value: unknown): Answers {
	if (value == null) return {};
	if (typeof value !== 'object' || Array.isArray(value)) throw new Error('the answers are not a list.');
	const out: Answers = {};
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		const rule = ANSWERS.find(([re]) => re.test(k));
		if (!rule || typeof v !== 'string' || !rule[1].includes(v)) throw new Error('an answer is not one the import asked for (' + k + ').');
		out[k] = v;
	}
	return out;
}

// What the page draws: the event without each night's frames, which only the database needs
function forPage(e: Event) {
	const bare = (list: Event['matches']) => list.map(({ frames, setup, ...m }) => ({ ...m, frames: frames ? frames.length : 0 }));
	return { ...e, matches: bare(e.matches), inner: e.inner ? { ...e.inner, matches: bare(e.inner.matches) } : null };
}

Deno.serve(async (req) => {
	if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
	if (req.method !== 'POST') return reply(req, 405, { error: 'TDC (Error): use POST.' });
	if (missingSettings.length) {
		return reply(req, 500, { error: 'TDC (Error): the server is missing settings: ' + missingSettings.join(', ') + '.' });
	}

	const authHeader = req.headers.get('Authorization');
	if (!authHeader) return reply(req, 401, { error: 'TDC (Error): no login token was sent.' });
	const authClient = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { global: { headers: { Authorization: authHeader } } });
	const { data: { user }, error: userError } = await authClient.auth.getUser();
	if (userError || !user) {
		return reply(req, 401, { error: 'TDC (Error): the login token was refused — ' + (userError?.message ?? 'no user on it') + '.' });
	}

	let body: Record<string, unknown>;
	try {
		body = await req.json();
	} catch {
		return reply(req, 400, { error: 'TDC (Error): the request was not JSON.' });
	}
	const id = idOf(String(body.link ?? ''));
	if (!id) {
		return reply(req, 400, { error: 'That is not a CueScore event link. Paste the address of the event\'s page, or its number.' });
	}
	let choices: Record<string, string | null> | null;
	let answers: Answers;
	try {
		choices = choicesOf(body.choices);
		answers = answersOf(body.answers);
	} catch (e) {
		return reply(req, 400, { error: 'TDC (Error): ' + (e as Error).message });
	}
	const save = body.save === true;
	// The page asks for the build's steps as they happen (UV, 19 Dec: "you should show a progress
	// log so I know what's happening"): a streamed answer, a line a step, then the result
	const stream = body.stream === true;

	// The database says each step as a notice, "Step: …" (private.tdc_cuescore_*); every other
	// notice is only logged
	let say: (line: string) => void = () => {};
	const sql = postgres(env.SUPABASE_DB_URL!, {
		max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15,
		onnotice: (n) => {
			const m = String(n.message ?? '');
			if (m.startsWith(STEP)) say(m.slice(STEP.length));
			else console.log(LOG, 'Notice:', m);
		},
	});
	try {
		// The owner, before CueScore is asked anything
		const [{ owner }] = await sql.begin(async (tx) => {
			await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user.id, role: 'authenticated' })}, true)`;
			return await tx`select private.tdc_is_site_owner() as owner`;
		});
		if (!owner) {
			await sql.end({ timeout: 5 });
			return reply(req, 403, { error: 'Only the site owner can bring events in from CueScore.' });
		}
	} catch (e) {
		await sql.end({ timeout: 5 });
		return reply(req, 400, { error: 'TDC (Error): ' + ((e as Error).message || String(e)) });
	}

	const run = async () => {
		const started = Date.now();
		const event = await fetchJson(urls(id).event, 'event') as Record<string, unknown>;
		if (!event || typeof event !== 'object' || !('tournamentId' in event)) {
			throw new Error('CueScore has no event ' + id + '.');
		}
		say('From CueScore: ' + String(event.name ?? id));
		const participants = await fetchJson(urls(id).participants, 'players');
		// A team event's frames are its sub-matches, all in one answer (7 MB for a 12-team league)
		const subs = Number(event.type) === 1 ? await fetchJson(urls(id).subs, 'frames') : null;
		const read = normalize({
			event,
			participants: Array.isArray(participants) ? participants : (participants as { participants?: unknown[] })?.participants as unknown[] ?? null,
			subs: Array.isArray(subs) ? subs : null,
		}, answers);
		const c = read.counts;
		say('Read as ours: ' + [read.format_label, c.teams ? c.teams + ' teams' : null, c.players + ' players',
			c.played + ' matches played', c.frames + ' frames'].filter(Boolean).join(', '));
		// Each question the owner has answered, with the answer; one still open is asked at the end
		for (const q of read.questions) if (q.answer) say(q.line + ' ' + (q.choices.find((x) => x.answer === q.answer)?.label ?? q.answer) + '.');
		const raw = save ? await gzip(JSON.stringify({ fetched_at: new Date().toISOString(), event, participants, subs })) : null;

		const building = Date.now();
		const [{ x }] = await sql.begin(async (tx) => {
			await tx`set local statement_timeout = '300s'`;
			// One import at a time. Each build makes an event as its owner, so a second one waited
			// on the first's lock, unseen, for as long as the first took (18 Dec, live: 132 s)
			const [{ free }] = await tx`select pg_try_advisory_xact_lock(hashtextextended('tdc_cuescore_import', 0)) as free`;
			if (!free) throw new Error('TDC (Error): Another CueScore import is still running. Wait for it to finish, then try again.');
			return await tx`select public.tdc_cuescore_import(${user.id}::uuid, ${tx.json(read as never)}::jsonb,
				${choices ? tx.json(choices) : null}::jsonb, ${save}, ${raw}::bytea) as x`;
		});
		console.log(LOG, (save ? 'Saved' : 'Previewed'), id, 'in', Date.now() - building, 'ms');
		if (!(x.questions || []).length) say('Done in ' + Math.round((Date.now() - started) / 100) / 10 + ' s');
		return { event: forPage(read), ...x };
	};
	const failed = (e: unknown) => {
		const message = (e as Error).message || String(e);
		console.error(LOG, 'Failed for', id, message);
		return message.startsWith('TDC (Error)') ? message : 'TDC (Error): ' + message;
	};

	if (!stream) {
		try {
			return reply(req, 200, await run());
		} catch (e) {
			return reply(req, 400, { error: failed(e) });
		} finally {
			await sql.end({ timeout: 5 });
		}
	}

	// Streamed: each step as it happens, then { result } or { error }, as server-sent events
	const encoder = new TextEncoder();
	const body$ = new ReadableStream({
		async start(controller) {
			const send = (o: unknown) => controller.enqueue(encoder.encode('data: ' + JSON.stringify(o) + '\n\n'));
			say = (line) => send({ step: line });
			try {
				send({ result: await run() });
			} catch (e) {
				send({ error: failed(e) });
			} finally {
				say = () => {};
				await sql.end({ timeout: 5 });
				controller.close();
			}
		},
	});
	return new Response(body$, {
		status: 200,
		headers: { ...corsHeaders(req), 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
	});
});

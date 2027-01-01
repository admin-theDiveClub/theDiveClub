// notify-card
// Tells the people in a match that something happened to it: they were put in one, its
// time moved, or something happened to its scorecard. What is said and to whom is
// core.ts; this reads the match and writes the notices.
//
// Deploy from the repo root, after its migration:  npx supabase functions deploy notify-card --use-api
//
// The page sends two things: which match, and what happened. It does not send the
// message, and it does not say who to tell. Both are worked out here from the match
// itself, otherwise anyone signed in could push any text to anyone, which is a spam
// machine rather than a notification.
//
// 1. The database is asked, as the caller, whether it happened and whether they may tell
//    anybody (public.tdc_card_notice_check): the card's own event pressed by them, the
//    match they made, the match they deleted, or the rule a time change keeps. Whoever
//    the database let do it may tell about it: a director or venue staff not playing too.
// 2. The notices are rows (public.tdc_card_notices, the service key): under the bell, the
//    Matches switch mutes their push, a repeat of the same event is written once.
//    A league's or a tournament's team match: the other team's active captains hear of a
//    signature or a dispute, and nothing else is sent about it from here.
// 3. notify-push sends what is waiting, as it does for every other notice.

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { isKind, isSavedTeamMatch, playersOf, describeMatch, whenText, plan, type Gate, type Side, type Seat, type Team, type TeamMember } from './core.ts';

const LOG = '[notify-card]';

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
	SUPABASE_URL:              Deno.env.get('SUPABASE_URL'),
	SUPABASE_ANON_KEY:         Deno.env.get('SUPABASE_ANON_KEY'),
	SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
};
const missingSettings = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
if (missingSettings.length) console.error(LOG, 'Missing settings:', missingSettings.join(', '));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// notify-push sends whatever is waiting; it takes the service key as well as a login, as
// the payments function calls it. A failure costs the push only: the rows are written,
// and the next page's sweep sends them within the hour.
async function pushWaiting(): Promise<void> {
	const res = await fetch(env.SUPABASE_URL + '/functions/v1/notify-push', {
		method: 'POST',
		headers: { Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, apikey: env.SUPABASE_SERVICE_ROLE_KEY ?? '' },
		signal: AbortSignal.timeout(10000),
	});
	if (!res.ok) throw new Error('notify-push answered ' + res.status + ': ' + (await res.text()).slice(0, 200));
}

Deno.serve(async (req) => {
	if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
	if (req.method !== 'POST') return reply(req, 405, { error: 'TDC (Error): use POST.' });
	if (missingSettings.length) {
		return reply(req, 500, { error: 'TDC (Error): server is missing settings: ' + missingSettings.join(', ') });
	}

	try {
		// Two different faults, two different messages. One says no token arrived,
		// the other says the auth server refused the one that did, and carries its
		// reason: "expired" and "bad signature" need different fixes.
		const authHeader = req.headers.get('Authorization');
		if (!authHeader) return reply(req, 401, { error: 'TDC (Error): no login token was sent.' });

		const asUser = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, {
			global: { headers: { Authorization: authHeader } },
		});
		const { data: { user }, error: userError } = await asUser.auth.getUser();
		if (userError || !user) {
			console.error(LOG, 'Auth failed:', userError);
			return reply(req, 401, {
				error: 'TDC (Error): the login token was refused — ' + (userError?.message ?? 'no user on it') + '.',
			});
		}

		let body: Record<string, unknown> = {};
		try {
			const parsed = await req.json();
			if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
		} catch {
			return reply(req, 400, { error: 'TDC (Error): no match or kind sent.' });
		}

		const matchId = typeof body.match_id === 'string' ? body.match_id : '';
		const kind = body.kind;
		if (!UUID.test(matchId)) return reply(req, 400, { error: 'TDC (Error): that is not a match id.' });
		if (!isKind(kind)) return reply(req, 400, { error: 'TDC (Error): unknown kind "' + String(kind ?? '') + '".' });

		// 1. Did it happen, and may they tell anybody? Asked as them.
		const { data: gateData, error: gateError } = await asUser.rpc('tdc_card_notice_check', { p_match_id: matchId, p_kind: kind });
		if (gateError) {
			console.error(LOG, 'The check failed:', gateError);
			return reply(req, 500, { error: 'TDC (Error): ' + gateError.message });
		}
		const gate = (gateData ?? { ok: false }) as Gate;
		if (!gate.ok) return reply(req, 403, { error: gate.reason || 'TDC (Error): you cannot tell anybody about that match.' });

		const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!);

		// Who is on this match. For a deleted match the match itself is gone, so the
		// note left behind is read instead (its player columns and seats are still written).
		let homeIds: string[] = [];
		let awayIds: string[] = [];
		let summary = '';
		let shape = '';
		let when = '';
		let teams = '';   // a team match made for two teams (20261213130000): their names
		let team: Team | undefined;   // a league's or a tournament's: its captains are told

		if (kind === 'deleted') {
			const { data: gone, error: goneError } = await admin
				.from('tbl_deleted_matches')
				.select('home_player_id, away_player_id, home_players, away_players, summary')
				.eq('match_id', matchId).maybeSingle();
			if (goneError) {
				console.error(LOG, 'Could not read the deleted match:', goneError);
				return reply(req, 500, { error: 'TDC (Error): ' + goneError.message });
			}
			if (!gone) return reply(req, 404, { error: 'TDC (Error): no record of that match being deleted.' });
			homeIds = gone.home_players ?? (gone.home_player_id ? [gone.home_player_id] : []);
			awayIds = gone.away_players ?? (gone.away_player_id ? [gone.away_player_id] : []);
			summary = gone.summary ?? '';
		} else {
			const { data: match, error: matchError } = await admin
				.from('tbl_matches')
				.select('home_entity_id, away_entity_id, rules, scheduled_at')
				.eq('id', matchId).maybeSingle();
			if (matchError) {
				console.error(LOG, 'Could not read the match:', matchError);
				return reply(req, 500, { error: 'TDC (Error): ' + matchError.message });
			}
			if (!match) return reply(req, 404, { error: 'TDC (Error): match not found.' });
			const { data: sides, error: sidesError } = await admin
				.from('tbl_entities').select('id, kind, saved, solo_player_id, name')
				.in('id', [match.home_entity_id, match.away_entity_id].filter(Boolean));
			if (sidesError) {
				console.error(LOG, 'Could not read the sides:', sidesError);
				return reply(req, 500, { error: 'TDC (Error): ' + sidesError.message });
			}
			const home = (sides ?? []).find((e) => e.id === match.home_entity_id) as Side | undefined;
			const away = (sides ?? []).find((e) => e.id === match.away_entity_id) as Side | undefined;
			if (!home || !away) {
				console.error(LOG, 'A side of match', matchId, 'is not recorded:', match);
				return reply(req, 500, { error: 'TDC (Error): this match has a side missing.' });
			}
			if (isSavedTeamMatch(home, away)) {
				// Both teams' members: who is whose, and who captains (BACKLOG §3 row 6)
				const { data, error: membersError } = await admin
					.from('tbl_members').select('entity_id, player_id, is_captain, status')
					.in('entity_id', [home.id, away.id]);
				if (membersError) {
					console.error(LOG, 'Could not read the teams:', membersError);
					return reply(req, 500, { error: 'TDC (Error): ' + membersError.message });
				}
				team = { home: home.id, away: away.id, members: (data ?? []) as TeamMember[] };
			} else if (home.kind === 'team') {
				teams = `${home.name} v ${away.name}`;
			}

			const made = team ? [] : [home, away].filter((e) => e.kind !== 'solo' && !e.saved).map((e) => e.id);
			let seats: Seat[] = [];
			if (made.length) {
				const { data, error: seatsError } = await admin
					.from('tbl_members').select('entity_id, seat, player_id')
					.in('entity_id', made).order('seat');
				if (seatsError) {
					console.error(LOG, 'Could not read the seats:', seatsError);
					return reply(req, 500, { error: 'TDC (Error): ' + seatsError.message });
				}
				seats = (data ?? []) as Seat[];
			}
			if (!team) {
				homeIds = playersOf(home, seats);
				awayIds = playersOf(away, seats);
			}
			shape = describeMatch(match.rules as Record<string, unknown> | null);
			when = whenText(match.scheduled_at as string | null);
		}

		const everyone = [...new Set([...homeIds, ...awayIds, ...(team ? team.members.filter((m) => m.is_captain).map((m) => m.player_id) : [])])];
		const { data: found, error: foundError } = everyone.length
			? await admin.from('tbl_players').select('id, display_name').in('id', everyone)
			: { data: [], error: null };
		if (foundError) {
			console.error(LOG, 'Could not read the players:', foundError);
			return reply(req, 500, { error: 'TDC (Error): ' + foundError.message });
		}
		const names: Record<string, string | null> = {};
		for (const p of found ?? []) names[p.id] = p.display_name;

		const p = plan({ kind, matchId, gate, homeIds, awayIds, names, teams, shape, when, summary, team });
		if ('refused' in p) return reply(req, 409, { error: p.refused });
		if ('nothing' in p) return reply(req, 200, { sent: 0, note: p.nothing });

		// 2. The rows. Somebody with no account, or told of this already, gets none.
		const { data: told, error: writeError } = await admin.rpc('tdc_card_notices', {
			p_match_id: p.matchId,
			p_kind: p.row,
			p_actor: gate.me,
			p_since: p.since,
			p_same_words: p.sameWords,
			p_notices: p.notices,
		});
		if (writeError) {
			console.error(LOG, 'Could not write the notices:', writeError);
			return reply(req, 500, { error: 'TDC (Error): ' + writeError.message });
		}
		const sent = Number(told ?? 0);
		if (sent === 0) return reply(req, 200, { sent: 0, note: 'no account, or already told' });

		// 3. The push.
		let pushed = true;
		try {
			await pushWaiting();
		} catch (err) {
			pushed = false;
			console.error(LOG, 'The notices are written, but the push sweep failed:', err);
		}
		console.log(LOG, `${kind}: told ${sent} of ${p.notices.length}.`);
		return reply(req, 200, { sent, pushed });
	} catch (err) {
		console.error(LOG, 'Unexpected error:', err);
		return reply(req, 500, { error: 'TDC (Error): ' + String(err) });
	}
});

// notify-card
// Tells the other player that something happened to a match: they were put in
// one, or something happened to its scorecard.
//
// Deploy from the repo root:  npx supabase functions deploy notify-card --use-api
// Secrets live in Supabase (Edge Functions → Secrets), never in the repo:
//   VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
//
// The page sends two things: which match, and what happened. It does not send
// the message, and it does not say who to tell. Both are worked out here from
// the match itself — otherwise anyone signed in could push any text to anyone,
// which is a spam machine rather than a notification.
//
// What the caller can do is cause a message they are entitled to cause: they
// must be in the match, and the only people told are the other side (in
// doubles, 20261119124608: also their partner, for a new or deleted match). Or
// they made the match without playing in it, or referee it (13 Dec,
// 20261213120000), and then every player in it is told.

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import webpush from 'npm:web-push@3.6.7';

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
	VAPID_SUBJECT:             Deno.env.get('VAPID_SUBJECT'),
	VAPID_PUBLIC_KEY:          Deno.env.get('VAPID_PUBLIC_KEY'),
	VAPID_PRIVATE_KEY:         Deno.env.get('VAPID_PRIVATE_KEY'),
};
const missingSettings = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);

if (missingSettings.length) {
	console.error(LOG, 'Missing settings:', missingSettings.join(', '));
} else {
	webpush.setVapidDetails(env.VAPID_SUBJECT!, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
}

const KINDS = ['opponent_added', 'time_set', 'submitted', 'agreed', 'disputed', 'reopened', 'deleted'] as const;
type Kind = typeof KINDS[number];

// Everything else tells the other player. A time is an arrangement between two
// people — and whoever set it may be venue staff rather than either of them —
// so both are told, including the one who did it.
const TELL_BOTH: ReadonlySet<string> = new Set(['time_set']);

// A match that has not been played yet has no score worth sending, so these
// kinds describe the match itself instead.
const NO_SCORE: ReadonlySet<string> = new Set(['opponent_added', 'time_set']);

// "Tue 21 Oct, 19:30", in South African time. A fixture is a local
// arrangement, so it is written the way the people playing it would say it
// rather than in the viewer's own zone.
function whenText(value: string | null): string {
	if (!value) return '';
	const d = new Date(value);
	if (isNaN(d.getTime())) return '';
	return d.toLocaleString('en-ZA', {
		timeZone: 'Africa/Johannesburg',
		weekday: 'short', day: 'numeric', month: 'short',
		hour: '2-digit', minute: '2-digit', hour12: false,
	});
}

const DISCIPLINE: Record<string, string> = {
	'8ball': '8-ball',
	'9ball': '9-ball',
	'10ball': '10-ball',
	blackball: 'blackball',
};

// "Race to 7, 9-ball". Enough to decide whether you want the game, which is the
// point of telling somebody they are in one.
function describeMatch(rules: Record<string, unknown> | null): string {
	if (!rules) return '';
	const target = Number(rules.win_condition_target);
	const n = Number.isFinite(target) && target > 0 ? String(target) : '';
	let shape = '';
	switch (String(rules.win_condition_type)) {
		case 'race_to':      shape = n ? 'Race to ' + n : 'A race'; break;
		case 'best_of':      shape = n ? 'Best of ' + n : ''; break;
		case 'fixed_frames': shape = n ? n + ' frames' : ''; break;
		case 'timed':        shape = 'Timed'; break;
		case 'free_play':    shape = 'Free play'; break;
	}
	const game = DISCIPLINE[String(rules.discipline)] ?? '';
	return [shape, game].filter(Boolean).join(', ');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serviceOf(endpoint: string): string {
	try {
		return new URL(endpoint).host;
	} catch {
		return 'TDC (Bad endpoint)';
	}
}

// A dispute reason is written by a person, so it is trimmed and cut short
// before it goes anywhere near a lock screen.
function shorten(value: unknown, max: number): string {
	if (typeof value !== 'string') return '';
	const clean = value.trim().replace(/\s+/g, ' ');
	return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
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
		// reason — "expired" and "bad signature" need different fixes.
		const authHeader = req.headers.get('Authorization');
		if (!authHeader) return reply(req, 401, { error: 'TDC (Error): no login token was sent.' });

		const authClient = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, {
			global: { headers: { Authorization: authHeader } },
		});
		const { data: { user }, error: userError } = await authClient.auth.getUser();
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
		const kind = String(body.kind ?? '') as Kind;

		if (!UUID.test(matchId)) return reply(req, 400, { error: 'TDC (Error): that is not a match id.' });
		if (!KINDS.includes(kind)) return reply(req, 400, { error: 'TDC (Error): unknown kind "' + kind + '".' });

		const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!);

		// Who am I, as a player?
		const { data: me, error: meError } = await admin
			.from('tbl_players').select('id, display_name').eq('user_id', user.id).maybeSingle();
		if (meError) {
			console.error(LOG, 'Could not read the caller:', meError);
			return reply(req, 500, { error: 'TDC (Error): ' + meError.message });
		}
		if (!me) return reply(req, 403, { error: 'TDC (Error): no player profile for this account.' });

		// Who is on this match, and who is the other one? For a deleted match
		// the match itself is gone, so the note left behind is read instead (its
		// player columns and seats are still written). Each side as a list of
		// players (doubles, 20261119124608): every seat in order, or the one
		// player a singles side is. A match's side is an entity (competitions
		// redesign, stage 3, row 3: 20261203160712): a player's own, a pair made
		// for the match (its members are the seats), or a team.
		let homeIds: string[] = [];
		let awayIds: string[] = [];
		const one = (id: string | null) => (id ? [id] : []);
		let summary = '';
		let shape = '';
		let when = '';
		let noApproval = false;
		let teams = '';       // a team match made for two teams (20261213130000): their names
		let runsIt = false;   // made it, or referees it, without playing in it

		if (kind === 'deleted') {
			const { data: gone } = await admin
				.from('tbl_deleted_matches')
				.select('home_player_id, away_player_id, home_players, away_players, summary, deleted_by')
				.eq('match_id', matchId).maybeSingle();
			if (!gone) return reply(req, 404, { error: 'TDC (Error): no record of that match being deleted.' });
			homeIds = gone.home_players ?? one(gone.home_player_id);
			awayIds = gone.away_players ?? one(gone.away_player_id);
			summary = gone.summary ?? '';
			runsIt = gone.deleted_by === me.id;
		} else {
			const { data: match } = await admin
				.from('tbl_matches')
				.select('home_entity_id, away_entity_id, rules, scheduled_at, created_by, referee_player_id')
				.eq('id', matchId).maybeSingle();
			if (!match) return reply(req, 404, { error: 'TDC (Error): match not found.' });
			runsIt = match.created_by === user.id || match.referee_player_id === me.id;
			const { data: sides, error: sidesError } = await admin
				.from('tbl_entities').select('id, kind, saved, solo_player_id, name')
				.in('id', [match.home_entity_id, match.away_entity_id].filter(Boolean));
			if (sidesError) {
				console.error(LOG, 'Could not read the sides:', sidesError);
				return reply(req, 500, { error: 'TDC (Error): ' + sidesError.message });
			}
			const home = (sides ?? []).find((e) => e.id === match.home_entity_id);
			const away = (sides ?? []).find((e) => e.id === match.away_entity_id);
			if (!home || !away) {
				console.error(LOG, 'A side of match', matchId, 'is not recorded:', match);
				return reply(req, 500, { error: 'TDC (Error): this match has a side missing.' });
			}
			if ((home.kind === 'team' && home.saved) || (away.kind === 'team' && away.saved)) {
				// A league's or a tournament's team match has its own
				// notifications. One made for the match is told here, its
				// players as a doubles side's are (13 Dec, 20261213130000).
				return reply(req, 200, { sent: 0, note: 'team match' });
			}
			if (home.kind === 'team') teams = `${home.name} v ${away.name}`;
			const made = [home, away].filter((e) => e.kind !== 'solo' && !e.saved).map((e) => e.id as string);
			let seats: { entity_id: string; player_id: string }[] = [];
			if (made.length) {
				const { data, error: seatsError } = await admin
					.from('tbl_members').select('entity_id, seat, player_id')
					.in('entity_id', made).order('seat');
				if (seatsError) {
					console.error(LOG, 'Could not read the seats:', seatsError);
					return reply(req, 500, { error: 'TDC (Error): ' + seatsError.message });
				}
				seats = data ?? [];
			}
			// A player's own entity is that player; a pair made for the match is its
			// seats; a saved pair is a moved pair record (2 Dec), whose id is the
			// record's own player id: a walk-in with no account, as before.
			const players = (e: { id: string; kind: string; saved: boolean; solo_player_id: string | null }) =>
				e.kind === 'solo' ? one(e.solo_player_id)
					: e.saved ? one(e.id)
					: seats.filter((s) => s.entity_id === e.id).map((s) => s.player_id);
			homeIds = players(home);
			awayIds = players(away);
			const rules = match.rules as Record<string, unknown> | null;
			shape = describeMatch(rules);
			noApproval = String(rules?.approval_mode ?? 'none') === 'none';
			when = whenText(match.scheduled_at as string | null);

			if (!NO_SCORE.has(kind)) {
				const { data: frames } = await admin
					.from('tbl_frames').select('winner_side, status').eq('match_id', matchId);
				const done = (frames ?? []).filter((f) => f.status === 'complete');
				const hs = done.filter((f) => f.winner_side === 'home').length;
				const as = done.filter((f) => f.winner_side === 'away').length;
				summary = hs + ' – ' + as;
			}
		}

		const mySide = homeIds.includes(me.id) ? 'home' : awayIds.includes(me.id) ? 'away' : null;
		if (!mySide && !runsIt) {
			return reply(req, 403, { error: 'TDC (Error): you are not in that match.' });
		}
		const doubles = homeIds.length > 1 || awayIds.length > 1;

		const otherIds = !mySide ? [...homeIds, ...awayIds] : mySide === 'home' ? awayIds : homeIds;
		if (!otherIds.length) return reply(req, 200, { sent: 0, note: 'no other player' });

		// Everything is addressed to the other side, except an arrangement like
		// the time, which belongs to everybody in it. In doubles a new match and
		// a deleted one also go to your partner, who is just as much in it; and
		// an answer to a card comes from the other side, so "the other side" of
		// an agreement or a dispute is the side that submitted it.
		const everyone = [...homeIds, ...awayIds];
		const wantedIds = TELL_BOTH.has(kind)
			? everyone
			: (kind === 'opponent_added' || kind === 'deleted')
				? everyone.filter((id) => id !== me.id)
				: otherIds;

		const { data: found } = await admin
			.from('tbl_players').select('id, user_id, display_name').in('id', everyone);
		const nameOf = (id: string) => (found ?? []).find((p) => p.id === id)?.display_name ?? 'TDC (No Name)';
		const sideNames = (ids: string[]) => ids.map(nameOf).join(' & ');

		// A walk-in has no account and no devices. Nothing to do, and not a
		// fault worth reporting to the page.
		const targets = (found ?? []).filter((p) => p.user_id && wantedIds.includes(p.id));
		if (targets.length === 0) return reply(req, 200, { sent: 0, note: 'no account' });

		// Read once, outside the loop: it is the same note for everybody.
		let disputeNote = '';
		if (kind === 'disputed') {
			const { data: ev } = await admin
				.from('tbl_match_events').select('note')
				.eq('match_id', matchId).eq('kind', 'disputed')
				.order('created_at', { ascending: false }).limit(1).maybeSingle();
			disputeNote = shorten(ev?.note, 140);
		}

		const who = me.display_name ?? 'The other player';

		// Written from the recipient's point of view, so the score reads the way
		// they would say it. With two recipients that is two different strings,
		// which is why this is worked out per person rather than once.
		function messageFor(target: { id: string; display_name: string | null }) {
		let mine = summary;
		if (kind !== 'deleted' && summary.includes(' – ')) {
			const [h, a] = summary.split(' – ');
			mine = homeIds.includes(target.id) ? `${h} – ${a}` : `${a} – ${h}`;
		}

		let title: string;
		let message: string;
		let url = '/match/?id=' + matchId;

		switch (kind) {
			case 'opponent_added':
				title = 'You are in a match';
				// Doubles: both sides named, since a partner is told too.
				message = (teams
					? `${who} put you in a team match: ${teams}.`
					: !mySide
					? `${who} put you in a match: ${sideNames(homeIds)} v ${sideNames(awayIds)}.`
					: doubles
					? `${who} started a doubles match: ${sideNames(homeIds)} v ${sideNames(awayIds)}.`
					: `${who} started a match against you.`)
					+ (shape ? ` ${shape}.` : '')
					+ (when ? ` ${when}.` : '');
				break;
			case 'time_set':
				// Both players get this one, so it cannot be written from one
				// side's point of view.
				title = when ? 'Match time set' : 'Match time cleared';
				message = when
					? `${who} set the match for ${when}.`
					: `${who} removed the time from the match.`;
				break;
			case 'submitted':
				// A match set to need no approval settles on submission, so
				// asking them to agree to it would be asking for nothing.
				if (noApproval) {
					title = 'Match finished';
					message = `${who} finished the match. ${mine}, settled.`;
				} else {
					title = 'Scorecard to check';
					message = `${who} submitted ${mine}. Tap to agree or say what is wrong.`;
				}
				break;
			case 'agreed':
				title = 'Scorecard agreed';
				message = `${who} agreed the card. ${mine} is settled.`;
				break;
			case 'disputed':
				title = 'Scorecard disputed';
				message = disputeNote ? `${who} says: ${disputeNote}` : `${who} says the card is wrong.`;
				break;
			case 'reopened':
				title = 'Scorecard reopened';
				message = `${who} reopened the match. It needs agreeing again.`;
				break;
			case 'deleted':
				title = 'Match deleted';
				message = summary ? `${who} deleted ${summary}.` : `${who} deleted a match you played.`;
				url = '/matches/';
				break;
		}

		return { title, body: message, url, icon: '/resources/icons/icon-192.png' };
		}

		let sent = 0;
		let devices = 0;

		for (const target of targets) {
			const { data: subs, error: subsError } = await admin
				.from('tbl_push_subscriptions')
				.select('id, endpoint, p256dh, auth')
				.eq('user_id', target.user_id);

			if (subsError) {
				console.error(LOG, 'Could not read subscriptions:', subsError);
				return reply(req, 500, { error: 'TDC (Error): ' + subsError.message });
			}

			// They have not turned notifications on. Normal, not a fault, and
			// with two recipients the other one should still hear.
			if (!subs || subs.length === 0) continue;
			devices += subs.length;

			const payload = JSON.stringify(messageFor(target));

			for (const sub of subs) {
				const service = serviceOf(sub.endpoint);
				try {
					await webpush.sendNotification(
						{ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
						payload,
					);
					sent += 1;
				} catch (err) {
					const statusCode = (err as { statusCode?: number }).statusCode;
					console.error(LOG, `Failed via ${service} (status ${statusCode ?? 'n/a'}):`, err);
					if (statusCode === 404 || statusCode === 410) {
						await admin.from('tbl_push_subscriptions').delete().eq('id', sub.id);
						console.log(LOG, 'Removed a dead subscription:', sub.id);
					}
				}
			}
		}

		if (devices === 0) return reply(req, 200, { sent: 0, note: 'no devices' });

		console.log(LOG, `${kind}: told ${targets.map((t) => t.display_name).join(' and ')}`
			+ ` on ${sent} of ${devices} device(s).`);
		return reply(req, 200, { sent, devices });
	} catch (err) {
		console.error(LOG, 'Unexpected error:', err);
		return reply(req, 500, { error: 'TDC (Error): ' + String(err) });
	}
});

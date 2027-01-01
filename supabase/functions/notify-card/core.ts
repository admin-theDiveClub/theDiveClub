// notify-card's core: who is told what about a match (docs/systems/notifications.md,
// its notify-card section). Pure: index.ts reads the match and the database's answer, and
// this turns them into the rows to write. Tested in Node: npm run test:edge.
//
// The page names only the match and what happened. Whether the caller may tell anybody,
// and whether it happened, the database answers (public.tdc_card_notice_check, asked as
// the caller): the card's own event, pressed by them, or the rule the act itself kept.
// So a director, co-director or venue staff who moved or submitted a match is heard, and
// a page cannot invent an event or repeat one (B7, FA16).
//
// What is told becomes a notification row (FA9), written by public.tdc_card_notices with
// the service key: under the bell like every other, muted by the Matches switch, pushed
// by notify-push.

export const KINDS = ['opponent_added', 'time_set', 'submitted', 'agreed', 'disputed', 'reopened', 'deleted'] as const;
export type Kind = typeof KINDS[number];

export function isKind(value: unknown): value is Kind {
	return typeof value === 'string' && (KINDS as readonly string[]).includes(value);
}

// The row's kind under the bell, and how a repeat is known. `sameWords`: a repeat is
// the same words since `since` (a time has no event of its own, and a deleted match no
// match_id left); otherwise any row of the kind since the event is one.
export const ROW: Record<Kind, { kind: string; sameWords: boolean }> = {
	opponent_added: { kind: 'match_added', sameWords: false },   // the database's own kind: once each
	time_set:       { kind: 'match_time', sameWords: true },
	submitted:      { kind: 'card_submitted', sameWords: false },
	agreed:         { kind: 'card_agreed', sameWords: false },
	disputed:       { kind: 'card_disputed', sameWords: false },
	reopened:       { kind: 'card_reopened', sameWords: false },
	deleted:        { kind: 'match_deleted', sameWords: true },
};

// "Tue 21 Oct, 19:30", in South African time. A fixture is a local arrangement, so it is
// written the way the people playing it would say it rather than in the viewer's zone.
export function whenText(value: string | null | undefined): string {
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

// "Race to 7, 9-ball". Enough to decide whether you want the game, which is the point of
// telling somebody they are in one.
export function describeMatch(rules: Record<string, unknown> | null | undefined): string {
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

// A dispute reason is written by a person, so it is trimmed and cut short before it goes
// anywhere near a lock screen.
export function shorten(value: unknown, max: number): string {
	if (typeof value !== 'string') return '';
	const clean = value.trim().replace(/\s+/g, ' ');
	return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
}

// A match's side as its players (doubles, 20261119124608; sides are entities,
// 20261203160712): a player's own is that player; a pair or team made for the match is its
// seats; a saved pair is a moved pair record whose id is the record's own player id.
export interface Side { id: string; kind: string; saved: boolean; solo_player_id: string | null; name?: string | null }
export interface Seat { entity_id: string; seat?: number; player_id: string }

export function playersOf(side: Side, seats: Seat[]): string[] {
	if (side.kind === 'solo') return side.solo_player_id ? [side.solo_player_id] : [];
	if (side.saved) return [side.id];
	return seats.filter((s) => s.entity_id === side.id).map((s) => s.player_id);
}

// A league's or a tournament's team match: its own notifications, not these (BACKLOG §3
// row 6). A team made for the match is told here, its players as a doubles side's are.
export function isSavedTeamMatch(home: Side, away: Side): boolean {
	return (home.kind === 'team' && home.saved) || (away.kind === 'team' && away.saved);
}

// What the database said, asked as the caller (public.tdc_card_notice_check).
export interface Gate {
	ok: boolean;
	reason?: string;
	me?: string;             // the caller's player id
	name?: string | null;
	since?: string;          // a row of the same kind since then is a repeat: the event's
	                         // time, or for a time, a few minutes back
	note?: string | null;    // a dispute's reason
	card?: { state?: string; published?: boolean; no_approval?: boolean; can_object?: boolean } | null;
	home_score?: number;
	away_score?: number;
}

export interface Facts {
	kind: Kind;
	matchId: string;
	gate: Gate;
	homeIds: string[];
	awayIds: string[];
	names: Record<string, string | null>;
	teams?: string;          // a team match made for two teams: "A v B"
	shape?: string;          // describeMatch
	when?: string;           // whenText of the match's time
	summary?: string;        // a deleted match: the note the database kept
}

export interface Notice { player_id: string; title: string; body: string; link: string }

export type Plan =
	| { refused: string }
	| { nothing: string }
	| { row: string; sameWords: boolean; matchId: string | null; since: string; notices: Notice[] };

// Who hears: everything goes to the other side; a new or deleted match to a partner too;
// the time to everybody in it (whoever set it is left out by the writer, as with every
// notice: private.tdc_notify). Somebody not playing (a director, staff, the referee, the
// maker) tells everybody playing.
export function recipients(kind: Kind, me: string, homeIds: string[], awayIds: string[]): string[] {
	const everyone = [...homeIds, ...awayIds];
	const mySide = homeIds.includes(me) ? homeIds : awayIds.includes(me) ? awayIds : null;
	if (kind === 'time_set' || kind === 'opponent_added' || kind === 'deleted' || !mySide) {
		return [...new Set(everyone)].filter((id) => id !== me);
	}
	const other = mySide === homeIds ? awayIds : homeIds;
	return [...new Set(other)].filter((id) => id !== me);
}

export function plan(f: Facts): Plan {
	const g = f.gate;
	if (!g.ok || !g.me) return { refused: g.reason || 'TDC (Error): you cannot tell anybody about that match.' };
	if (!g.since) return { refused: 'TDC (Error): the database gave no time for what happened.' };
	const me = g.me;
	const who = g.name || 'The other player';
	const name = (id: string) => f.names[id] || 'TDC (No Name)';
	const sideNames = (ids: string[]) => ids.map(name).join(' & ');
	const playing = f.homeIds.includes(me) || f.awayIds.includes(me);
	const doubles = f.homeIds.length > 1 || f.awayIds.length > 1;
	const hs = Number(g.home_score ?? 0);
	const as = Number(g.away_score ?? 0);
	const link = '/match/?id=' + f.matchId;

	// The score from the reader's own side.
	const scoreFor = (id: string) => (f.homeIds.includes(id) ? `${hs} – ${as}` : `${as} – ${hs}`);

	const wanted = recipients(f.kind, me, f.homeIds, f.awayIds);
	if (!wanted.length) return { nothing: 'no other player' };

	// What the submission did to the card (FA25): published in a tournament, settled where
	// nobody has to agree, or waiting on the other side. Anything else is not a submission.
	const card = g.card || {};
	if (f.kind === 'submitted' && !card.published && card.state !== 'agreed' && card.state !== 'awaiting') {
		return { refused: `TDC (Error): the card is "${card.state ?? 'unknown'}" now, so there is no submission to tell anybody about.` };
	}

	const words = (id: string): { title: string; body: string } => {
		switch (f.kind) {
			case 'opponent_added':
				return {
					title: 'You are in a match',
					body: (f.teams
						? `${who} put you in a team match: ${f.teams}.`
						: !playing
						? `${who} put you in a match: ${sideNames(f.homeIds)} v ${sideNames(f.awayIds)}.`
						: doubles
						? `${who} started a doubles match: ${sideNames(f.homeIds)} v ${sideNames(f.awayIds)}.`
						: `${who} started a match against you.`)
						+ (f.shape ? ` ${f.shape}.` : '')
						+ (f.when ? ` ${f.when}.` : ''),
				};
			case 'time_set':
				return f.when
					? { title: 'Match time set', body: `${who} set the match for ${f.when}.` }
					: { title: 'Match time cleared', body: `${who} removed the time from the match.` };
			case 'submitted':
				// Published on submission (a tournament's first two approvals): the
				// result is in, as tdc_approve_card says it, and nothing is left to agree.
				if (card.published) {
					return {
						title: 'Result published',
						body: `${who} submitted ${scoreFor(id)}. The result is final`
							+ (card.can_object ? ' unless you raise an objection.' : '.'),
					};
				}
				// A match set to need no approval settles on submission, so asking them
				// to agree to it would be asking for nothing.
				if (card.state === 'agreed') {
					return { title: 'Match finished', body: `${who} finished the match. ${scoreFor(id)}, settled.` };
				}
				return { title: 'Scorecard to check', body: `${who} submitted ${scoreFor(id)}. Tap to agree or say what is wrong.` };
			case 'agreed':
				return { title: 'Scorecard agreed', body: `${who} agreed the card. ${scoreFor(id)} is settled.` };
			case 'disputed': {
				const note = shorten(g.note, 140);
				return { title: 'Scorecard disputed', body: note ? `${who} says: ${note}` : `${who} says the card is wrong.` };
			}
			case 'reopened':
				return { title: 'Scorecard reopened', body: `${who} reopened the match. It needs agreeing again.` };
			case 'deleted':
				return { title: 'Match deleted', body: f.summary ? `${who} deleted ${f.summary}.` : `${who} deleted a match you played.` };
		}
	};

	const row = ROW[f.kind];
	return {
		row: row.kind,
		sameWords: row.sameWords,
		// A deleted match has no row left to point at (the notices' match_id cascades).
		matchId: f.kind === 'deleted' ? null : f.matchId,
		since: g.since,
		notices: wanted.map((id) => ({
			player_id: id,
			...words(id),
			link: f.kind === 'deleted' ? '/matches/' : link,
		})),
	};
}

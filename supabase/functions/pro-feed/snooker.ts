// A snooker tour event's knockout, worked out from SnookerAPI's matches (docs/design/pro-events.md).
// Pure, so it is tested in Node (npm run test:edge) as it is.
//
// The source lists an event's matches newest first and names each one's round, never its place
// in the bracket. The competition page lays a knockout out by position (places 1 and 2 of a round
// feed place 1 of the next), so the order is worked out here: from the latest round listed down,
// each match goes where it feeds the match its winner plays next. A match whose next one is not
// listed yet goes in the first place left, in the order of its id, so the bracket stays the same
// from one read to the next until the next round says otherwise.
//
// The free key reads from yesterday on, so an event first read while it is running starts at the
// earliest round still listed, and a round partly played before then has places nobody fills.
// After that nothing is lost: the feed hands in what the site already holds with what is
// listed now (feed.ts, withKnown), since a match drops off the list a day after it is played.

export type ApiPlayer = { id: string; name: string; score: number | null } | null;
export type ApiMatch = {
	id: string; stage: string; round: string; best_of: number | null;
	player_one: ApiPlayer; player_two: ApiPlayer;
	winner_id: string | null; walkover: boolean; status: string; date: string | null;
};
export type Side = { id: string; name: string } | null;
export type Slot = {
	position: number; external_ref: string; status: string; walkover: boolean;
	home: Side; away: Side; home_score: number | null; away_score: number | null; winner: string | null;
};
export type Round = { round: number; name: string; best_of: number | null; slots: Slot[] };
export type Draw = { size: number; rounds: Round[]; players: { id: string; name: string }[] };

// How many matches each round of a knockout has, by the source's name for it
export function roundMatches(name: string): number {
	const last = /^last_(\d+)$/.exec(name);
	if (last) return Number(last[1]) / 2;
	const fixed: Record<string, number> = { quarter_final: 4, semi_final: 2, final: 1 };
	if (name in fixed) return fixed[name];
	throw new Error('round "' + name + '" is not a knockout round this feed knows');
}

const side = (p: ApiPlayer): Side => (p && p.id ? { id: p.id, name: p.name } : null);
const hasPlayer = (m: ApiMatch, id: string | undefined) => !!id && (m.player_one?.id === id || m.player_two?.id === id);

// A group stage's rounds ("group_1_final"): a draw of their own, left out like qualifying
export const isGroupRound = (round: string) => /^group/.test(round);

// The main knockout only: qualifying and a group stage are draws of their own, and this feed
// follows the event's main knockout. An event of groups alone has none, so it gives no draw
export function drawOf(matches: ApiMatch[]): Draw | null {
	const main = matches.filter((m) => m.stage === 'main' && !isGroupRound(m.round));
	if (!main.length) return null;
	const byRound = new Map<string, ApiMatch[]>();
	for (const m of main) {
		if (!byRound.has(m.round)) byRound.set(m.round, []);
		byRound.get(m.round)!.push(m);
	}
	// Earliest round first: the one with the most matches
	const names = [...byRound.keys()].sort((a, b) => roundMatches(b) - roundMatches(a));
	const first = roundMatches(names[0]);
	if (first & (first - 1)) throw new Error('round "' + names[0] + '" does not make a bracket of a power of two');
	const size = first * 2;
	const rounds = Math.log2(size);
	// Every round of the bracket, listed or not, by its number from 1
	const lists: (ApiMatch | null)[][] = [];
	const nameOf: string[] = [];
	for (let r = 1; r <= rounds; r++) {
		const count = size / 2 ** r;
		const name = names.find((n) => roundMatches(n) === count);
		nameOf[r] = name ?? (count === 1 ? 'final' : count === 2 ? 'semi_final' : count === 4 ? 'quarter_final' : 'last_' + count * 2);
		const listed = (name ? byRound.get(name)! : []).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
		if (listed.length > count) throw new Error('round "' + nameOf[r] + '" lists ' + listed.length + ' matches, more than its ' + count + ' places');
		lists[r] = listed;
	}
	// From the last round down: each listed match placed under the one it feeds
	const placed: (ApiMatch | null)[][] = [];
	placed[rounds] = Array.from({ length: 1 }, (_, i) => lists[rounds][i] ?? null);
	for (let r = rounds - 1; r >= 1; r--) {
		const count = size / 2 ** r;
		const row: (ApiMatch | null)[] = Array(count).fill(null);
		const left = new Set(lists[r]);
		placed[r + 1].forEach((next, k) => {
			if (!next) return;
			[next.player_one?.id, next.player_two?.id].forEach((who, s) => {
				const feeder = [...left].find((m) => hasPlayer(m, who));
				if (!feeder) return;
				row[2 * k + s] = feeder;
				left.delete(feeder);
			});
		});
		for (const m of left) row[row.indexOf(null)] = m;
		placed[r] = row;
	}
	const out: Round[] = [];
	for (let r = 1; r <= rounds; r++) {
		const listed = lists[r].filter((m) => m);
		out.push({
			round: r, name: nameOf[r],
			best_of: listed.find((m) => m!.best_of)?.best_of ?? null,
			slots: placed[r].flatMap((m, i) => m ? [{
				position: i + 1, external_ref: m.id, status: m.status, walkover: !!m.walkover,
				home: side(m.player_one), away: side(m.player_two),
				home_score: m.player_one?.score ?? null, away_score: m.player_two?.score ?? null,
				winner: m.winner_id,
			}] : []),
		});
	}
	const players = new Map<string, string>();
	for (const m of main) for (const p of [m.player_one, m.player_two]) if (p && p.id) players.set(p.id, p.name);
	return { size, rounds: out, players: [...players].map(([id, name]) => ({ id, name })).sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

// Which event the feed follows: the one on now, among two the one that started last. With none
// on it gives nothing, and whatever is followed stays: the last one finished, until the next
// starts (UV, 18 Dec). One that ended before the feed was switched on is never taken up, since
// the free key cannot read its matches
export type ApiEvent = { id: string; name: string; tour: string; start_date: string; end_date: string };
export function eventOn(events: ApiEvent[], today: string): ApiEvent | null {
	const on = events.filter((e) => e.tour === 'professional' && e.start_date && e.end_date && e.start_date <= today && today <= e.end_date);
	return on.sort((a, b) => (a.start_date < b.start_date ? 1 : a.start_date > b.start_date ? -1 : 0))[0] ?? null;
}

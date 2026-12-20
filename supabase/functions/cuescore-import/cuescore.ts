// CueScore's event, made our format (docs/design/cuescore.md). Pure: index.ts fetches, this
// reads, so it runs and is tested in Node (npm run test:edge).
//
// What comes out is one event, everything the database function tdc_cuescore_import needs to
// build it through our own functions: the event, its players (never a bye or a placeholder),
// its teams, and every match with its place in the draw, its result and, for a team night,
// its frames. Whatever we cannot take yet is a problem: the preview says so and Save is off,
// so an event is never brought in by halves.

export type Raw = { event: any; participants?: any[] | null; subs?: any[] | null };

// An import problem with more than one way forward is asked in the log, never settled for the
// owner (UV, 19 Dec: "Instead of forcing some fix, when we run into an import issue, you
// should ask for the way forward in the log"). Its line says what was found, its choices are
// buttons; the owner's answer comes back keyed by the question and is applied as it is read.
// A choice with pick opens that CueScore player's card instead of answering
// recommended: the answer chosen already on the page (UV, 19 Dec: "recommended answers chosen");
// the owner sets them all, then runs the preview once with every answer
export type Question = { key: string; line: string; choices: { answer: string; label: string; pick?: string }[]; answer?: string | null; recommended?: string };
export type Answers = Record<string, string>;

// also: CueScore IDs the owner said are this same person (linked to ours on Save). for: a
// second person made of one who played for two teams, and the team they are for
export type Player = { id: string; first: string; last: string; name: string; also?: string[]; for?: string };
export type Team = { id: string; name: string; players: string[]; captain: string | null };
export type Frame = { no: number; a: string | null; b: string | null; winner: 'a' | 'b' | null;
	lag: 'a' | 'b' | null; bf: boolean; award: boolean };
export type Match = {
	id: string; no: number; bracket: 'group' | 'main' | 'losers' | 'third_place' | 'league';
	round: number; group: number | null; a: string | null; b: string | null;
	sa: number; sb: number; race_to: number | null; at: string | null;
	// played: a result to keep. award: not played, given to one side (a walkover, a bye).
	// open: not played yet. void: not played, and counting for nobody (CueScore's own
	// standings leave it out)
	state: 'played' | 'award' | 'open' | 'void'; winner: 'a' | 'b' | null;
	next_w: number | null; next_l: number | null;
	// Ended 0–0 with nobody penalised: not played, though CueScore's table counts it played
	nil?: boolean;
	// A team card whose frames do not come to CueScore's score: what they come to
	differs?: { fa: number; fb: number };
	setup?: { a: (string | null)[]; b: (string | null)[] }; frames?: Frame[];
};
export type Standing = { group: number; position: number; id: string; name: string; played: number;
	won: number; drawn: number; lost: number; fw: number; fl: number };
export type Event = {
	v: 1; cuescore_id: number; url: string; name: string; starts_on: string | null; ends_on: string | null;
	finished: boolean; cuescore_status: string; organiser: string | null; venue: string | null;
	game: { sport: string; discipline: string; label: string } | null;
	race_to: number; break_rule: string;
	win: { type: 'race_to' | 'fixed_frames'; target: number; draws: boolean };
	seeds: string[];
	kind: 'tournament' | 'league'; format: string | null; format_label: string;
	meetings: number; groups: number; through: number; third_place: boolean; grand_final_reset: boolean;
	team_size: number; reserves: number; rotation: unknown;
	players: Player[]; teams: Team[]; matches: Match[]; standings: Standing[];
	// A team round robin's round where each team played itself (its players each other once):
	// a tournament of its own beside the event, its groups the teams (UV, 19 Dec)
	inner: Inner | null;
	// What comes in otherwise than CueScore shows it, said on the preview
	notes: string[];
	placeholders: { id: string; name: string }[];
	counts: { players: number; teams: number; matches: number; played: number; frames: number; frame_detail: boolean; frame_detail_matches: number };
	problems: string[];
	// Asked in the log: each with the owner's answer, or none yet. answers: all the owner gave,
	// for the database's own questions too
	questions: Question[];
	answers: Answers;
};

export type Inner = {
	name: string; round_name: string; groups: number; group_names: Record<string, string>; seeds: string[];
	players: string[]; matches: Match[]; played: number; frames: number;
};

export const CUESCORE_API = 'https://api.cuescore.com';

// A CueScore link or a bare id: /tournament/<name>/<id>, /tournament/v2/<name>/<id>,
// /event/<name>/<id>. Null for anything else
export function idOf(link: string): number | null {
	const s = String(link || '').trim();
	if (/^\d{4,12}$/.test(s)) return Number(s);
	const m = s.match(/^(?:https?:\/\/)?(?:www\.)?cuescore\.com\/(?:tournament(?:\/v2)?|event)\/[^/?#]+\/(\d{4,12})(?:[/?#].*)?$/i);
	return m ? Number(m[1]) : null;
}

export const urls = (id: number) => ({
	event: CUESCORE_API + '/tournament/?id=' + id,
	participants: CUESCORE_API + '/tournament/?lang=en&participants&id=' + id,
	subs: CUESCORE_API + '/match/sub/all/?tournamentId=' + id,
});

// CueScore's games, as ours. International Rules is played as 8-Ball here (Claude's)
const GAMES: Record<string, { sport: string; discipline: string }> = {
	'8-ball': { sport: 'cue_sports', discipline: '8ball' },
	'international rules': { sport: 'cue_sports', discipline: '8ball' },
	'9-ball': { sport: 'cue_sports', discipline: '9ball' },
	'10-ball': { sport: 'cue_sports', discipline: '10ball' },
	'blackball': { sport: 'cue_sports', discipline: 'blackball' },
	'snooker': { sport: 'snooker', discipline: 'snooker' },
};

// CueScore's formats. Only those we draw ourselves are taken
const FORMAT_NAMES: Record<number, string> = {
	1: 'Single elimination', 2: 'Double elimination into a single-elimination knockout',
	4: 'Round robin', 8: 'League', 32: 'Knockout qualifier (no final)', 64: 'Double elimination',
	128: 'Team round robin',
};

// Not a player: a bye, a walkover, a place still to be filled, a seat named only by its number
// ("PSA 33"), or nobody at all. A numbered seat is a player's: a team may be called "ELITE 8"
const PLACEHOLDER_IDS = new Set(['0', '1000615']);
export function isPlaceholder(p: any): boolean {
	if (!p || (!p.playerId && !p.teamId)) return true;
	if (p.playerId != null && PLACEHOLDER_IDS.has(String(p.playerId))) return true;
	const n = String(p.name || '').trim();
	if (!n) return true;
	if (/^(bye|walk\s*-?\s*over|w\/o|tbd|tba|winner of|loser of)\b/i.test(n)) return true;
	return p.playerId != null && /^[A-Z]{2,6} \d{1,3}$/.test(n);
}

const idOfSide = (p: any): string | null => (isPlaceholder(p) ? null : String(p.playerId ?? p.teamId));
const num = (x: unknown): number | null => { const n = Number(x); return x === '' || x == null || !Number.isFinite(n) ? null : n; };
const dateOf = (iso: unknown) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);

// CueScore's penalty is flags: 1 side A forfeits, 2 side B forfeits, 16 A did not attend, 32 B
// did not attend (a bye too). The side given the win, or nobody
export function penaltyWinner(code: number): 'a' | 'b' | null {
	const aOut = (code & (1 | 16)) !== 0, bOut = (code & (2 | 32)) !== 0;
	return aOut && !bOut ? 'b' : bOut && !aOut ? 'a' : null;
}

function bracketOf(code: string): Match['bracket'] {
	if (/^loser/i.test(code)) return 'losers';
	if (/third|3rd|bronze/i.test(code)) return 'third_place';
	return 'main';
}

// Where each player of a team event is: their teams, those they played for first in the order
// they did (their first round there), then any they are only listed on
type Stint = { team: string; name: string; rounds: number[] };
type Stints = Map<string, { name: string; stints: Stint[] }>;
export function stintsOf(raw: Raw): Stints {
	const t = raw.event || {};
	const out: Stints = new Map();
	if (Number(t.type) !== 1) return out;
	const add = (x: any, side: any, round: number | null) => {
		if (!x || isPlaceholder(x) || !side || side.teamId == null) return;
		const pid = String(x.playerId ?? x), team = String(side.teamId);
		if (!out.has(pid)) out.set(pid, { name: String(x.name || '').trim(), stints: [] });
		const w = out.get(pid)!;
		if (!w.name && x.name) w.name = String(x.name).trim();
		let s = w.stints.find((y) => y.team === team);
		if (!s) w.stints.push(s = { team, name: String(side.name || '').trim(), rounds: [] });
		if (round != null && !s.rounds.includes(round)) s.rounds.push(round);
	};
	for (const p of raw.participants || []) for (const x of [p.captain, ...(p.members || [])]) if (x) add(x, p, null);
	const byId = new Map((Array.isArray(t.matches) ? t.matches : []).map((m: any) => [String(m.matchId), m]));
	for (const s of raw.subs || []) {
		const m: any = byId.get(String(s.parentId));
		if (m) { add(s.playerA, m.playerA, Number(m.round) || 0); add(s.playerB, m.playerB, Number(m.round) || 0); }
	}
	for (const w of out.values()) {
		for (const s of w.stints) s.rounds.sort((x, y) => x - y);
		const played = w.stints.filter((s) => s.rounds.length).sort((x, y) => x.rounds[0] - y.rounds[0]);
		w.stints = [...played, ...w.stints.filter((s) => !s.rounds.length)];
	}
	return out;
}

const roundsOf = (s: Stint) => !s.rounds.length ? 'listed, no frames'
	: s.rounds.length === 1 ? 'round ' + s.rounds[0] : 'rounds ' + s.rounds[0] + '–' + s.rounds[s.rounds.length - 1];
const and = (list: string[]) => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
const PEOPLE = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];

// A player on two teams (UV, 19 Dec: "Moved, or two people (a second walk-in)"). Moved: one
// person, on the team they played for last; their nights for the other stay theirs, as a move
// in our own league keeps the frames already played. Two people: a walk-in more for each team
// after the first they played for
function teamsQuestion(pid: string, w: { name: string; stints: Stint[] }, answer: string | null): Question {
	const played = w.stints.filter((s) => s.rounds.length);
	const last = played[played.length - 1] || w.stints[w.stints.length - 1];
	const moved = played.length > 1;
	const rest = w.stints.slice(1).map((s) => s.name);
	return {
		key: 'teams:' + pid, answer, recommended: 'moved',
		line: w.name + ' is on ' + and(w.stints.map((s) => s.name + ' (' + roundsOf(s) + ')')) + '.',
		choices: [
			{ answer: 'moved', label: moved ? 'Moved: on ' + last.name + ' from round ' + last.rounds[0] : 'One person: on ' + last.name },
			{ answer: 'two', label: (PEOPLE[w.stints.length] || String(w.stints.length)) + ' people: a ' + (rest.length > 1 ? 'walk-in each' : 'second walk-in') + ' for ' + and(rest) },
		],
	};
}

// The owner's answers laid onto CueScore's answer before it is read. "one:K+O…" same: the
// CueScore IDs O are K. "teams:P" two: P is somebody else (P's ID with -, then 1, 2…) on each
// team after the first they played for
function applyAnswers(raw0: Raw, answers: Answers, stints: Stints) {
	const also = new Map<string, string[]>(), split = new Map<string, string>(), forTeam = new Map<string, string>();
	const same = new Map<string, string>();
	for (const [key, answer] of Object.entries(answers)) {
		if (key.startsWith('one:') && answer === 'same') {
			const [k, ...others] = key.slice(4).split('+');
			for (const o of others) same.set(o, k);
			also.set(k, others);
		}
		if (key.startsWith('teams:') && answer === 'two') {
			const pid = key.slice(6), w = stints.get(pid);
			if (w) w.stints.slice(1).forEach((s, i) => { split.set(pid + '|' + s.team, '-' + pid + (i + 1)); forTeam.set('-' + pid + (i + 1), s.name); });
		}
	}
	if (!same.size && !split.size) return { raw: raw0, also, forTeam };
	const raw: Raw = structuredClone(raw0);
	const idFor = (id: string, team: unknown) => {
		const k = same.get(id) ?? id;
		return split.get(k + '|' + String(team)) ?? k;
	};
	// A copy, never the object itself: the same person can be one object in several places
	const renamed = (x: any, team: unknown) => (x && x.playerId != null ? { ...x, playerId: idFor(String(x.playerId), team) } : x);
	const t = raw.event || {};
	const team = Number(t.type) === 1;
	const byId = new Map<string, any>();
	for (const m of Array.isArray(t.matches) ? t.matches : []) {
		byId.set(String(m.matchId), m);
		if (!team) { m.playerA = renamed(m.playerA, null); m.playerB = renamed(m.playerB, null); continue; }
		const ms = m.properties?.matchsetup;
		for (const [k, side] of [['1', m.playerA], ['2', m.playerB]] as const) {
			for (const pos of Object.keys(ms?.[k] || {})) if (ms[k][pos] && ms[k][pos] !== '0') ms[k][pos] = idFor(String(ms[k][pos]), side?.teamId);
		}
	}
	raw.participants = (raw.participants || []).map((p: any) => !team ? renamed(p, null)
		: { ...p, captain: renamed(p.captain, p.teamId), members: (p.members || []).map((x: any) => renamed(x, p.teamId)) });
	for (const s of raw.subs || []) {
		const m = byId.get(String(s.parentId));
		s.playerA = renamed(s.playerA, m?.playerA?.teamId); s.playerB = renamed(s.playerB, m?.playerB?.teamId);
	}
	for (const rows of Object.values(t.standings || {})) for (const r of (rows as any[]) || []) r.player = renamed(r.player, null);
	return { raw, also, forTeam };
}

export function normalize(raw0: Raw, answers: Answers = {}): Event {
	const stints = stintsOf(raw0);
	const { raw, also, forTeam } = applyAnswers(raw0, answers, stints);
	const t = raw.event || {};
	const problems: string[] = [];
	const say = (p: string) => { if (!problems.includes(p)) problems.push(p); };
	const all: any[] = Array.isArray(t.matches) ? t.matches : [];
	const team = Number(t.type) === 1;
	const fmt = Number(t.format);

	// ─── What we cannot take yet ───
	if (Array.isArray(t.handicap) ? t.handicap.length : t.handicap) say('Handicaps are not supported yet.');
	if (![0, 1].includes(Number(t.type))) say('Doubles and scotch doubles are not supported yet.');
	if (all.some((m) => Array.isArray(m.sets) && m.sets.length)) say('Matches played in sets are not supported yet.');
	if (all.some((m) => m.useInnings || m.inningsPlayerA || m.inningsPlayerB)) say('Innings are not supported yet.');
	if (all.some((m) => m.highBreaksA || m.highBreaksB)) say('High breaks are not supported yet.');
	const label = String(t.discipline || '');
	const g = GAMES[label.toLowerCase()];
	if (!g) say('The game "' + (label || 'none') + '" is not one of ours yet.');
	// Format 128: teams, each pair meeting once, every match a team card: one tournament of
	// teams, the shape of one league night (UV, 19 Dec)
	const teamRobin = team && fmt === 128;
	const format = !FORMAT_NAMES[fmt] ? null
		: fmt === 1 ? 'single_elimination' : fmt === 64 ? 'double_elimination'
		: fmt === 8 ? (team ? 'team_league' : 'round_robin') : fmt === 4 ? 'table' : teamRobin ? 'team_round_robin' : null;
	if (fmt === 128 && !team) say('CueScore format 128 with single players is not supported yet.');
	else if (!format) say((FORMAT_NAMES[fmt] || 'CueScore format ' + fmt) + ' is not supported yet.');
	if (team && fmt !== 8 && fmt !== 128) say('A team event that is not a league is not supported yet.');

	// ─── Players and the matches ───
	const people = new Map<string, Player>();
	const placeholders = new Map<string, string>();
	const meet = (p: any) => {
		if (!p) return;
		if (isPlaceholder(p)) { if (p.playerId || p.teamId) placeholders.set(String(p.playerId ?? p.teamId), String(p.name || '')); return; }
		if (p.teamId != null && p.playerId == null) return;   // a team, met as a side
		const id = String(p.playerId);
		if (!people.has(id)) people.set(id, { id, first: String(p.firstname || '').trim(), last: String(p.lastname || '').trim(), name: String(p.name || '').trim() });
	};

	const matches: Match[] = [];
	const selves: any[] = [];   // a team round robin's team against itself
	for (const m of all) {
		if (!team) { meet(m.playerA); meet(m.playerB); }
		const a = idOfSide(m.playerA), b = idOfSide(m.playerB);
		if (teamRobin && a && a === b) { selves.push(m); continue; }
		const code = String(m.roundCode || '');
		// A team round robin is a table: a match against CueScore's "Walk Over" is a team's
		// round off, no match of ours
		const isGroup = code === 'roundX' || teamRobin;
		const pen = Number(m.penalty) || 0;
		const finished = m.matchstatus === 'finished';
		let state: Match['state'], winner: Match['winner'] = null;
		if (!a && !b) state = 'void';
		else if (!a || !b) { state = isGroup ? 'void' : finished || pen ? 'award' : 'open'; winner = isGroup ? null : a ? 'a' : 'b'; }   // a bye in a table is no match
		else if (pen) { winner = penaltyWinner(pen); state = isGroup ? 'void' : winner ? 'award' : 'void'; }
		else if (finished && !m.scoreA && !m.scoreB) state = isGroup ? 'void' : 'award';   // ended 0–0: nobody played it
		else if (finished) { state = 'played'; winner = m.scoreA > m.scoreB ? 'a' : m.scoreB > m.scoreA ? 'b' : null; }
		else state = 'open';
		const nil = finished && !pen && !m.scoreA && !m.scoreB && !!a && !!b;
		matches.push({
			...(nil ? { nil: true } : {}),
			id: String(m.matchId), no: Number(m.matchno), round: Number(m.round) || 0,
			bracket: team || (isGroup && fmt === 8) ? 'league' : isGroup ? 'group' : bracketOf(code),
			group: isGroup ? Number(m.groupNo) || 1 : null, a, b,
			sa: Number(m.scoreA) || 0, sb: Number(m.scoreB) || 0, race_to: num(m.raceTo) || null,
			at: typeof m.starttime === 'string' && m.starttime ? m.starttime : null,
			state, winner, next_w: num(m.winnerNext), next_l: num(m.loserNext),
		});
	}
	for (const p of raw.participants || []) {
		if (team) for (const x of [p.captain, ...(p.members || [])]) meet(x);
		else meet(p);
	}

	// ─── A knockout's own checks: who went through decides a walkover ───
	const byNo = new Map(matches.map((m) => [m.no, m]));
	for (const m of matches) {
		if (m.bracket === 'group' || m.bracket === 'league' || m.state !== 'award' || !m.a || !m.b) continue;
		const next = m.next_w ? byNo.get(m.next_w) : null;
		const through = next ? [next.a, next.b] : [];
		if (through.includes(m.a) && !through.includes(m.b)) m.winner = 'a';
		else if (through.includes(m.b) && !through.includes(m.a)) m.winner = 'b';	}
	for (const m of matches) {
		if (m.bracket === 'group' || m.bracket === 'league') continue;
		if (m.state === 'award' && m.a && m.b && !m.winner) m.state = 'void';
		if (m.state === 'played' && !m.winner) say('A knockout match (CueScore ' + m.id + ') ended level, which a knockout cannot take.');
	}

	// ─── The shape ───
	let shape = format, meetings = 1, groups = 1, through = 0, thirdPlace = false, reset = false;
	const groupMatches = matches.filter((m) => m.bracket === 'group' || m.bracket === 'league');
	const ko = matches.filter((m) => m.bracket !== 'group' && m.bracket !== 'league');
	if (format === 'table') {
		groups = new Set(groupMatches.map((m) => m.group)).size;
		if (!ko.length && groups === 1) shape = 'round_robin';
		else if (ko.length && groups >= 2) {
			shape = 'groups_knockout';
			const firsts = koFirstRound(ko);
			through = firsts.length * 2 / groups;
			if (!Number.isInteger(through) || through < 1) say('The knockout does not take the same number from every group, which is not supported yet.');
		} else { shape = null; say(groups === 1 ? 'A round robin into a knockout is not supported yet.' : 'Groups with no knockout are not supported yet.'); }
	}
	let seeds: string[] = [];
	if (shape === 'round_robin' || shape === 'groups_knockout') {
		// Each pair meets the same number of times
		const pairs = new Map<string, number>();
		for (const m of groupMatches) if (m.a && m.b) { const k = [m.a, m.b].sort().join('|'); pairs.set(k, (pairs.get(k) || 0) + 1); }
		const counts = new Set(pairs.values());
		meetings = counts.size ? Math.max(...counts) : 1;
		if (counts.size > 1 || meetings > 4) say('Not every pair meets the same number of times (1 to 4), which is not supported yet.');
	}
	if (shape === 'groups_knockout') {
		// Our groups are snake-seeded (tdc_generate_draw): the seeds that give CueScore's
		const members = new Map<number, string[]>();
		for (const m of groupMatches) for (const id of [m.a, m.b]) if (id) {
			if (!members.has(m.group!)) members.set(m.group!, []);
			if (!members.get(m.group!)!.includes(id)) members.get(m.group!)!.push(id);
		}
		const order = snakeSeeds(members, groups);
		if (!order) say('The groups are not sized as ours are drawn (largest first), which is not supported yet.');
		else seeds = order;
	}
	if (shape === 'single_elimination' || shape === 'double_elimination' || shape === 'groups_knockout') {
		thirdPlace = ko.some((m) => m.bracket === 'third_place');
		if (shape === 'double_elimination') {
			// The grand final and its reset: CueScore lists both. A reset nobody played is
			// left out, and our draw then has none
			const finals = ko.filter((m) => m.bracket === 'main' && !m.next_w && !m.next_l);
			const resets = finals.filter((f) => ko.some((m) => m.next_w === f.no && m.next_l === f.no));
			for (const r of resets) {
				if (r.state === 'played') reset = true;
				else { matches.splice(matches.indexOf(r), 1); const gf = ko.find((m) => m.next_w === r.no); if (gf) gf.next_w = gf.next_l = null; }
			}
		}
		const firsts = koFirstRound(matches.filter((m) => m.bracket !== 'group' && m.bracket !== 'league'));
		const size = firsts.length * 2;
		if (size < 2 || (size & (size - 1)) !== 0) say('The knockout\'s first round is not a power of two, which is not supported yet.');
	}

	// ─── A team league: its teams, its nights' lineups and frames ───
	let teamSize = 0, reserves = 0, rotation: unknown = null, inner: Inner | null = null;
	const notes: string[] = [];
	const teams: Team[] = [];
	let frames = 0, detail = false;
	// A night's issues, each a question for every night it is on (UV, 19 Dec: "every error should
	// be handled in this way"): an empty frame after the last, a frame missing, a frame ended
	// 0–0 with nobody penalised, a lineup position named for who never played it
	const issues: Record<'empty' | 'missing' | 'nil' | 'lineup', { id: string; label: string; what: string }[]> = { empty: [], missing: [], nil: [], lineup: [] };
	if (team) {
		const setup: any[] = Array.isArray(t.individualMatchSetup) ? t.individualMatchSetup : [];
		teamSize = Number(t.settings?.numPlayersInSequence) || 0;
		if (setup.some((s) => String(s.matchType) !== '0')) say('A night with doubles frames is not supported yet.');
		if (!teamSize || setup.length !== teamSize * teamSize) say('A night that is not one frame for every pair of positions is not supported yet.');
		else rotation = rotationOf(setup, teamSize, say);
		const subsOf = new Map<string, any[]>();
		for (const s of raw.subs || []) {
			const k = String(s.parentId);
			if (!subsOf.has(k)) subsOf.set(k, []);
			subsOf.get(k)!.push(s);
			meet(s.playerA); meet(s.playerB);
		}
		const roster = new Map<string, Team>();
		const onTeam = new Map<string, string>();
		const join = (teamId: string, name: string, pid: string | null) => {
			if (!roster.has(teamId)) roster.set(teamId, { id: teamId, name, players: [], captain: null });
			if (!pid) return;
			const was = onTeam.get(pid);
			// On two teams: asked in the log (teamsQuestion), and moved to their last below; it
			// still being so after the owner said two people is something we cannot take
			const asked = (stints.get(pid)?.stints.length || 0) > 1 && answers['teams:' + pid] !== 'two';
			if (was && was !== teamId && !asked) say('A player played for two teams (' + (people.get(pid)?.name || pid) + '), which is not supported yet.');
			onTeam.set(pid, teamId);
			const tm = roster.get(teamId)!;
			if (!tm.players.includes(pid)) tm.players.push(pid);
		};
		for (const p of raw.participants || []) {
			const id = String(p.teamId);
			join(id, String(p.name || '').trim(), null);
			for (const x of [p.captain, ...(p.members || [])]) if (x && !isPlaceholder(x)) join(id, p.name, String(x.playerId));
			if (p.captain && !isPlaceholder(p.captain)) roster.get(id)!.captain = String(p.captain.playerId);
		}
		for (const raw0 of all) {
			const m = matches.find((x) => x.id === String(raw0.matchId));
			if (!m) continue;   // a team against itself: the inner tournament's
			for (const [side, p] of [['a', raw0.playerA], ['b', raw0.playerB]] as const) if (p && p.teamId && !isPlaceholder(p)) join(String(p.teamId), String(p.name || '').trim(), null);
			const subs = (subsOf.get(m.id) || []).sort((x, y) => x.matchno - y.matchno);
			if (m.state === 'played' && subs.length) {
				m.frames = subs.map((s) => {
					const pen = Number(s.penalty) || 0;
					const fa = idOfSide(s.playerA), fb = idOfSide(s.playerB);
					if (fa) join(String(raw0.playerA.teamId), raw0.playerA.name, fa);
					if (fb) join(String(raw0.playerB.teamId), raw0.playerB.name, fb);
					const w: 'a' | 'b' | null = pen ? penaltyWinner(pen) : s.scoreA > s.scoreB ? 'a' : s.scoreB > s.scoreA ? 'b' : null;
					const lag = s.lagWinner === 'A' ? 'a' : s.lagWinner === 'B' ? 'b' : null;
					const runs = w === 'a' ? Number(s.runoutsA) : w === 'b' ? Number(s.runoutsB) : 0;
					if (!pen && lag) detail = true;
					return { no: Number(s.matchno), a: fa, b: fb, winner: w, lag: pen ? null : lag, bf: !pen && runs > 0, award: !!pen };
				});
				const label = String(raw0.playerA.name).trim() + ' v ' + String(raw0.playerB.name).trim();
				// A frame nobody was put in and nobody played (SABF 2026 has a 26th on three nights):
				// left out, or the night (asked)
				const empty = m.frames.filter((f) => !f.a && !f.b && !f.winner && !f.award);
				if (empty.length) {
					issues.empty.push({ id: m.id, label, what: 'frame ' + empty.map((f) => f.no).join(', ') });
					m.frames = m.frames.filter((f) => !empty.includes(f));
				}
				frames += m.frames.filter((f) => f.winner).length;
				// The lineup: CueScore's position players (properties.matchsetup), or where CueScore
				// names one who is nobody else's player and never played, whoever played that
				// position's first frame (Claude's, 18 Dec). One it names who never played the
				// position while somebody else did is asked (19 Dec: the BSA championships 2024/2025
				// name one player at two positions three times)
				const ms = raw0.properties?.matchsetup || {};
				// Who played its frames: each position its holder, one position a player, the
				// strongest claims first: the frames played there, CueScore's name a half more where
				// it played there or nobody did. A player's frames at another position are played
				// as a reserve, as the card draws them (SABF 2026: one player at two positions'
				// frames three times). A position left is CueScore's name if free, else nobody
				const order = (k: '1' | '2', side: 'a' | 'b', seq: 'sequenceA' | 'sequenceB') => {
					const named = (i: number) => { const r = ms[k]?.[String(i + 1)]; return r && r !== '0' && people.has(String(r)) ? String(r) : null; };
					const at = (i: number) => m.frames!.filter((f) => Number(setup[f.no - 1]?.[seq]) === i + 1 && f[side]).map((f) => f[side]!);
					const claims: [number, string, number][] = [];
					for (let i = 0; i < teamSize; i++) {
						const a = at(i), n = named(i);
						for (const pid of new Set(a)) claims.push([i, pid, a.filter((x) => x === pid).length + (pid === n ? 0.5 : 0)]);
						if (n && !a.length) claims.push([i, n, 0.5]);
					}
					claims.sort((x, y) => y[2] - x[2] || x[0] - y[0]);
					const out: (string | null)[] = Array(teamSize).fill(null), used = new Set<string>();
					for (const [i, pid] of claims) if (!out[i] && !used.has(pid)) { out[i] = pid; used.add(pid); }
					for (let i = 0; i < teamSize; i++) {
						const n = named(i);
						if (!out[i] && n && !used.has(n)) { out[i] = n; used.add(n); }
						// Asked: who played it (the frames are the record), or leave the night out
						if (n && out[i] !== n) issues.lineup.push({ id: m.id, label, what: 'position ' + (i + 1) + ' named ' + people.get(n)!.name
							+ ', played by ' + (out[i] ? people.get(out[i]!)?.name || out[i] : 'nobody') });
					}
					return out;
				};
				m.setup = { a: order('1', 'a', 'sequenceA'), b: order('2', 'b', 'sequenceB') };
				for (const pid of m.setup.a) if (pid) join(String(raw0.playerA.teamId), raw0.playerA.name, pid);
				for (const pid of m.setup.b) if (pid) join(String(raw0.playerB.teamId), raw0.playerB.name, pid);
				// A frame number missing (SABF 2026's GP 3 v Eden 8 has no 25th, its score the other
				// 24): asked; as not played, the lineup's two for its positions, nobody winning it
				const nos = new Set(m.frames.map((f) => f.no));
				const gone = Array.from({ length: teamSize * teamSize }, (_, i) => i + 1).filter((no) => !nos.has(no));
				if (gone.length && m.frames.length + gone.length === teamSize * teamSize) {
					issues.missing.push({ id: m.id, label, what: 'frame ' + gone.join(', ') + ', CueScore ' + m.sa + '–' + m.sb });
					for (const no of gone) m.frames.push({ no, a: m.setup.a[Number(setup[no - 1]?.sequenceA) - 1] ?? null,
						b: m.setup.b[Number(setup[no - 1]?.sequenceB) - 1] ?? null, winner: null, lag: null, bf: false, award: false });
					m.frames.sort((x, y) => x.no - y.no);
				}
				if (m.frames.length !== teamSize * teamSize) say('A night (CueScore ' + m.id + ') does not have ' + teamSize * teamSize + ' frames, which is not supported yet.');
				// A frame nobody won and nobody was penalised for was not played: the match ended
				// without it, its score standing (abandoned on our card). In a team round robin so
				// (UV, 19 Dec); in a league asked
				const nil = m.frames.filter((f) => !f.winner && !gone.includes(f.no));
				if (!teamRobin && nil.length) issues.nil.push({ id: m.id, label, what: 'frame ' + nil.map((f) => f.no).join(', ') });
				const fa = m.frames.filter((f) => f.winner === 'a').length, fb = m.frames.filter((f) => f.winner === 'b').length;
				// CueScore's score not its frames': the frames as played, its score over them as
				// the director's (UV, 19 Dec)
				if (teamRobin && (fa !== m.sa || fb !== m.sb)) {
					m.differs = { fa, fb };
					notes.push(String(raw0.playerA.name).trim() + ' v ' + String(raw0.playerB.name).trim() + ': CueScore ' + m.sa + '–' + m.sb + ', its frames ' + fa + '–' + fb + '. The frames come in as played, CueScore’s score over them as the director’s.');
				}
			} else if (m.state === 'played') say('A night (CueScore ' + m.id + ') was played but its frames could not be read.');
		}
		// Moved: on the team they played for last only (UV, 19 Dec)
		for (const [pid, w] of stints) {
			if (w.stints.length < 2 || answers['teams:' + pid] !== 'moved') continue;
			const played = w.stints.filter((s) => s.rounds.length);
			const last = (played[played.length - 1] || w.stints[w.stints.length - 1]).team;
			for (const tm of roster.values()) if (tm.id !== last) {
				tm.players = tm.players.filter((x) => x !== pid);
				if (tm.captain === pid) tm.captain = null;
			}
		}
		teams.push(...roster.values());
		if (teamRobin) {
			reserves = Math.max(0, ...teams.map((x) => x.players.length - teamSize));
			if (reserves > 10) say('A team of more than ' + (teamSize + 10) + ' players is not supported yet.');
			const unplayed = matches.reduce((x, m) => x + (m.frames || []).filter((f) => !f.winner).length, 0);
			if (unplayed) notes.push(some(unplayed, 'frame') + ' nobody won and nobody was penalised for: not played, the match’s score standing.');
			if (selves.length) inner = innerOf(t, selves, subsOf, teams, say);
		}
	}

	// ─── CueScore's own standings, to set ours beside ───
	const standings: Standing[] = [];
	for (const [k, rows] of Object.entries(t.standings || {})) {
		for (const r of (rows as any[]) || []) {
			const who = r.player || {};
			if (isPlaceholder(who)) continue;
			standings.push({ group: Number(k) || 1, position: Number(r.position), id: String(who.playerId ?? who.teamId), name: String(who.name || ''),
				played: Number(r.played) || 0, won: Number(r.wins) || 0, drawn: Number(r.ties) || 0, lost: Number(r.losses) || 0,
				fw: Number(r.frameWins) || Number(r.setWins) || 0, fl: Number(r.frameLosses) || Number(r.setLosses) || 0 });
		}
	}

	// Finished is worked out from the matches, never CueScore's word (UV, 18 Dec)
	const finished = matches.length > 0 && matches.every((m) => m.state !== 'open');
	const races = matches.map((m) => m.race_to).filter((r): r is number => !!r);
	const common = races.length ? [...races.reduce((c, r) => c.set(r, (c.get(r) || 0) + 1), new Map<number, number>())].sort((x, y) => y[1] - x[1])[0][0] : null;
	if (!team && !(num(t.defaultRaceTo)! > 0) && !common) say('No race to is given, which is not supported yet.');
	if (!people.size) say('This event has no players yet.');

	// Who the owner said is whom: the same person's other IDs; a second person's team
	for (const [k, others] of also) { const p = people.get(k); if (p) p.also = others; }
	for (const [id, name] of forTeam) { const p = people.get(id); if (p) p.for = name; }
	const questions: Question[] = [];
	for (const [pid, w] of stints) if (w.stints.length > 1) questions.push(teamsQuestion(pid, w, answers['teams:' + pid] ?? null));
	// A night's issues, a question each kind, every night it is on named; or leave those nights out
	const ISSUES = {
		empty: { line: 'an empty frame after the last: nobody in it, never started', keep: 'drop', label: 'Leave it out' },
		missing: { line: 'a frame missing, CueScore’s score the others', keep: 'unplayed', label: 'Not played, the score standing' },
		nil: { line: 'a frame ended 0–0 with nobody penalised, CueScore’s score the others', keep: 'unplayed', label: 'Not played, the score standing' },
		lineup: { line: 'a lineup position CueScore names somebody for who never played it', keep: 'played', label: 'Who played its frames' },
	} as const;
	const skip = new Set<string>();
	for (const k of Object.keys(ISSUES) as (keyof typeof ISSUES)[]) {
		const list = issues[k];
		if (!list.length) continue;
		const q = ISSUES[k], answer = answers['frames:' + k] ?? null;
		const nights = new Set(list.map((x) => x.id)).size;
		questions.push({
			key: 'frames:' + k, answer, recommended: q.keep,
			line: (nights === 1 ? 'A night has ' : nights + ' nights have ') + q.line + ': ' + list.map((x) => x.label + ', ' + x.what).join('; ') + '.',
			choices: [{ answer: q.keep, label: q.label }, { answer: 'skip', label: nights === 1 ? 'Leave the night out' : 'Leave those nights out' }],
		});
		if (answer === 'skip') for (const x of list) skip.add(x.id);
	}
	// Left out: no match of ours, its frames not counted
	for (let i = matches.length - 1; i >= 0; i--) if (skip.has(matches[i].id)) {
		frames -= (matches[i].frames || []).filter((f) => f.winner).length;
		matches.splice(i, 1);
	}

	// How a match is won, read from the scores: a race to N where every winner reached the
	// race; a set number of frames where every match played that many (CueScore's "best of"
	// played out, draws and all); else a race to the usual N, each score kept as it ended.
	// A score past its race (a final played longer) is that match's own race
	const played = matches.filter((m) => m.state === 'played');
	let win: Event['win'];
	if (team) win = { type: 'fixed_frames', target: teamSize * teamSize, draws: true };
	else {
		const sums = new Set(played.map((m) => m.sa + m.sb));
		const raced = played.every((m) => !m.race_to || Math.max(m.sa, m.sb) === m.race_to);
		if (!raced && sums.size === 1 && played.length) win = { type: 'fixed_frames', target: [...sums][0], draws: played.some((m) => m.sa === m.sb) };
		else win = { type: 'race_to', target: common || Number(t.defaultRaceTo) || 1, draws: played.some((m) => m.sa === m.sb) };
		// Where a level score stands (draws), CueScore counts a table's 0–0 a draw, so do we
		if (win.draws) for (const m of matches) if (m.nil && (m.bracket === 'group' || m.bracket === 'league')) { m.state = 'played'; m.winner = null; delete m.nil; }
		if (win.type === 'fixed_frames') for (const m of matches) m.race_to = win.target;
		else for (const m of played) if (Math.max(m.sa, m.sb) > (m.race_to || 0)) m.race_to = Math.max(m.sa, m.sb);
	}
	let fd = 0, frameCount = frames;
	if (!team) { frameCount = played.reduce((x, m) => x + m.sa + m.sb, 0); fd = all.filter((m) => Array.isArray(m.frames) && m.frames.length).length; }

	const venue = Array.isArray(t.venues) && t.venues[0] ? String(t.venues[0].name || '') : null;
	const organiser = t.owner?.name || (Array.isArray(t.organizers) && t.organizers[0]?.name) || null;
	const shapeLabel: Record<string, string> = { round_robin: fmt === 8 ? 'League (round robin)' : 'Round robin', groups_knockout: 'Groups then knockout',
		single_elimination: 'Single elimination', double_elimination: 'Double elimination', team_league: 'Team league',
		team_round_robin: 'Team round robin' };
	return {
		v: 1, cuescore_id: Number(t.tournamentId), url: String(t.url || ''), name: String(t.name || '').trim().slice(0, 120),
		starts_on: dateOf(t.starttime), ends_on: dateOf(t.stoptime), finished, cuescore_status: String(t.status || ''),
		organiser, venue, game: g ? { ...g, label } : null,
		race_to: team ? 1 : (num(t.defaultRaceTo)! > 0 ? Number(t.defaultRaceTo) : common || 1), break_rule: String(t.breakrule || ''),
		kind: team && !teamRobin ? 'league' : 'tournament', format: problems.length ? (shape ?? null) : shape,
		format_label: (shape && shapeLabel[shape]) || FORMAT_NAMES[fmt] || 'CueScore format ' + fmt,
		win, seeds, meetings, groups, through, third_place: thirdPlace, grand_final_reset: reset, team_size: teamSize, reserves, rotation,
		players: [...people.values()].sort((x, y) => x.name.localeCompare(y.name)), teams, matches,
		standings, placeholders: [...placeholders].map(([id, name]) => ({ id, name })),
		counts: { players: people.size, teams: teams.length, matches: matches.filter((m) => m.state !== 'void' || m.a || m.b).length,
			played: played.length, frames: frameCount, frame_detail: team ? detail : fd > 0, frame_detail_matches: team ? 0 : fd },
		inner, notes, problems, questions, answers,
	};
}

// The seeds that make our snake (tdc_generate_draw) give these groups (group → its players), or
// null where the groups are not sized as ours are drawn
export function snakeSeeds(members: Map<number, string[]>, groups: number): string[] | null {
	const n = [...members.values()].reduce((x, l) => x + l.length, 0);
	const want = new Map<number, number>();
	for (let ord = 1; ord <= n; ord++) { const g = snakeGroup(ord, groups); want.set(g, (want.get(g) || 0) + 1); }
	const fits = [...members.keys()].every((g) => g >= 1 && g <= groups) && [...want].every(([g, c]) => (members.get(g) || []).length === c);
	if (!fits) return null;
	const seeds: string[] = [], next = new Map<number, number>();
	for (let ord = 1; ord <= n; ord++) { const g = snakeGroup(ord, groups); const i = next.get(g) || 0; seeds.push(members.get(g)![i]); next.set(g, i + 1); }
	return seeds;
}

const some = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many);

// A team round robin's round where each team played itself (UV, 19 Dec: "a separate tournament
// within the championship. Only one round. Sometimes they include the stats in final rankings
// and sometimes they don't"): a singles tournament, a group a team in the teams' order and named
// after it, each of its frames a match of one frame. A frame given by penalty is not counted, as
// a forfeit in a table is not; one nobody won was not played
function innerOf(t: any, selves: any[], subsOf: Map<string, any[]>, teams: Team[], say: (p: string) => void): Inner {
	const order = teams.filter((x) => selves.some((m) => String(m.playerA.teamId) === x.id));
	const groupOf = new Map(order.map((x, i) => [x.id, i + 1]));
	const members = new Map<number, string[]>();
	const onGroup = new Map<string, number>();
	const matches: Match[] = [];
	const roundName = String(selves[0].roundName || 'Round ' + (Number(selves[0].round) || 1)).trim();
	let no = 0, frames = 0;
	for (const m of [...selves].sort((x, y) => x.matchno - y.matchno)) {
		const g = groupOf.get(String(m.playerA.teamId))!;
		if (!members.has(g)) members.set(g, []);
		for (const s of (subsOf.get(String(m.matchId)) || []).sort((x, y) => x.matchno - y.matchno)) {
			const a = idOfSide(s.playerA), b = idOfSide(s.playerB);
			if (!a || !b) continue;   // a seat nobody was put in
			for (const id of [a, b]) {
				if (onGroup.has(id) && onGroup.get(id) !== g) say(roundName + ': a player is in two teams\' groups, which is not supported yet.');
				onGroup.set(id, g);
				if (!members.get(g)!.includes(id)) members.get(g)!.push(id);
			}
			const pen = Number(s.penalty) || 0;
			const w: 'a' | 'b' | null = pen ? null : s.scoreA > s.scoreB ? 'a' : s.scoreB > s.scoreA ? 'b' : null;
			const lag = s.lagWinner === 'A' ? 'a' : s.lagWinner === 'B' ? 'b' : null;
			const runs = w === 'a' ? Number(s.runoutsA) : w === 'b' ? Number(s.runoutsB) : 0;
			if (w) frames++;
			matches.push({
				id: String(s.matchId), no: ++no, bracket: 'group', round: 1, group: g, a, b,
				sa: w === 'a' ? 1 : 0, sb: w === 'b' ? 1 : 0, race_to: 1,
				at: typeof s.starttime === 'string' && s.starttime ? s.starttime : typeof m.starttime === 'string' && m.starttime ? m.starttime : null,
				state: w ? 'played' : 'void', winner: w, next_w: null, next_l: null,
				...(w ? { frames: [{ no: 1, a, b, winner: w, lag, bf: runs > 0, award: false }] } : {}),
			});
		}
	}
	const groups = order.length;
	if (groups < 2 || groups > 32) say(roundName + ': ' + groups + ' teams make ' + groups + ' groups, and a tournament has 2 to 32.');
	// Everybody in a group meets everybody else in it once, as our draw makes them
	for (const [g, list] of members) {
		const mine = matches.filter((m) => m.group === g);
		const pairs = new Set(mine.map((m) => [m.a, m.b].sort().join('|')));
		if (pairs.size !== list.length * (list.length - 1) / 2 || mine.length !== pairs.size)
			say(roundName + ': in ' + order[g - 1].name + ' not everybody met everybody else once, which is not supported yet.');
	}
	const seeds = snakeSeeds(members, groups);
	if (!seeds) say(roundName + ': the teams are not sized as our groups are drawn (largest first), which is not supported yet.');
	return {
		name: String(t.name || '').trim().slice(0, 120 - roundName.length - 3) + ' · ' + roundName,
		round_name: roundName, groups, seeds: seeds || [],
		group_names: Object.fromEntries(order.map((x, i) => [String(i + 1), x.name])),
		players: [...onGroup.keys()], matches, played: matches.filter((m) => m.state === 'played').length, frames,
	};
}

// A knockout's first round: its main matches no other match feeds
function koFirstRound(ko: Match[]): Match[] {
	return ko.filter((m) => m.bracket === 'main' && !ko.some((x) => x.next_w === m.no || x.next_l === m.no));
}

// The group our draw puts the ord-th seed in: snake order, as tdc_generate_draw does
export const snakeGroup = (ord: number, groups: number) =>
	Math.floor((ord - 1) / groups) % 2 === 0 ? ((ord - 1) % groups) + 1 : groups - ((ord - 1) % groups);

// CueScore's order of a night (individualMatchSetup: each frame's home and away position, in
// the order played) as our rotation (match-settings.js, storeRotation): null for the standard
// cyclic shift, else a row a session, of away positions where its home players are in order,
// else of [home, away] pairs. Each position plays once a session, or it is not ours
export function rotationOf(setup: any[], n: number, say: (p: string) => void): unknown {
	const rows: number[][][] = [];
	for (let s = 0; s < n; s++) {
		const row = setup.slice(s * n, s * n + n).map((f) => [Number(f.sequenceA), Number(f.sequenceB)]);
		const hs = new Set(row.map((f) => f[0])), as = new Set(row.map((f) => f[1]));
		if (hs.size !== n || as.size !== n || row.some((f) => f[0] < 1 || f[0] > n || f[1] < 1 || f[1] > n)) {
			say('A night where a player plays twice in a session is not supported yet.');
			return null;
		}
		rows.push(row);
	}
	const cyclic = rows.every((row, s) => row.every(([h, a], j) => h === j + 1 && a === ((h - 1 + s) % n) + 1));
	if (cyclic) return null;
	return rows.map((row) => (row.every(([h], j) => h === j + 1) ? row.map(([, a]) => a) : row));
}

// Ours beside CueScore's: each player's (or team's) played, won, lost and frames, a row a
// CueScore row, any difference named. ours is keyed by the CueScore id
// played. A CueScore match that ended 0–0 unplayed is no match of ours, though CueScore counts
// it played: said as a note, not a difference
export function compareStandings(theirs: Standing[], ours: Record<string, { played: number; won: number; drawn: number; lost: number; fw: number; fl: number }>,
	matches: Match[] = []) {
	const nil = new Map<string, number>();
	for (const m of matches) if (m.nil) for (const id of [m.a, m.b]) if (id) nil.set(id, (nil.get(id) || 0) + 1);
	return theirs.map((s) => {
		const o = ours[s.id];
		const diff: string[] = [];
		const note: string[] = [];
		const n = nil.get(s.id) || 0;
		if (!o) diff.push('not in our table');
		else {
			if (o.played !== s.played && o.played + n === s.played) note.push(n + ' ended 0–0 unplayed: CueScore counts ' + (n === 1 ? 'it' : 'them') + ' played, we do not');
			else if (o.played !== s.played) diff.push('played ' + o.played + ', CueScore ' + s.played);
			if (o.won !== s.won || o.lost !== s.lost || o.drawn !== s.drawn) diff.push('won–lost ' + o.won + '–' + o.lost + ', CueScore ' + s.won + '–' + s.lost);
			if ((s.fw || s.fl) && (o.fw !== s.fw || o.fl !== s.fl)) diff.push('frames ' + o.fw + '–' + o.fl + ', CueScore ' + s.fw + '–' + s.fl);
		}
		return { ...s, ours: o || null, diff, note };
	});
}

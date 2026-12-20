// CueScore's events read as ours (cuescore.ts): npm run test:edge. The events are made up, in
// CueScore's shape, with synthetic names (never a real player's).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareStandings, idOf, isPlaceholder, normalize, penaltyWinner, rotationOf } from './cuescore.ts';

const person = (id: number, first: string, last: string) => ({ playerId: id, name: first + ' ' + last, firstname: first, lastname: last });
const A = person(101, 'Cue', 'Alpha'), B = person(102, 'Cue', 'Bravo'), C = person(103, 'Cue', 'Charlie'), D = person(104, 'Cue', 'Delta');
const BYE = person(199, 'bye', 'group 1');
type M = Record<string, unknown>;
let id = 1000;
const match = (no: number, code: string, a: unknown, b: unknown, sa: number, sb: number, more: M = {}): M => ({
	matchId: ++id, matchno: no, roundCode: code, round: 1, groupNo: code === 'roundX' ? 1 : 0, playerA: a, playerB: b,
	scoreA: sa, scoreB: sb, raceTo: 3, penalty: 0, matchstatus: 'finished', starttime: '2026-03-01T10:00:00Z',
	bestOfSets: 0, sets: [], frames: [], winnerNext: '', loserNext: '', properties: {}, ...more,
});
const event = (format: number, matches: M[], more: M = {}) => ({
	tournamentId: 5000001, name: 'Cue Test Open', url: 'https://cuescore.com/tournament/Cue+Test+Open/5000001', type: 0, format,
	discipline: 'Blackball', defaultRaceTo: 3, breakrule: 'alternate', status: 'Active', starttime: '2026-03-01T08:00:00Z',
	stoptime: '2026-03-02T18:00:00Z', handicap: [], owner: { name: 'Cue Club' }, venues: [{ name: 'Cue Hall' }], matches, standings: {}, ...more,
});

test('a link or a number gives the event', () => {
	assert.equal(idOf('https://cuescore.com/tournament/Gauteng+trials/59804662'), 59804662);
	assert.equal(idOf('cuescore.com/tournament/v2/Some+Cup/12345678?tab=results'), 12345678);
	assert.equal(idOf('https://www.cuescore.com/event/Rivonia+League/90115612'), 90115612);
	assert.equal(idOf('  90115612 '), 90115612);
	assert.equal(idOf('https://example.com/tournament/x/123456'), null);
	assert.equal(idOf('https://cuescore.com/player/Somebody/123456'), null);
	assert.equal(idOf('hello'), null);
});

test('byes, walkovers and empty places are not players', () => {
	assert.ok(isPlaceholder(BYE));
	assert.ok(isPlaceholder({ playerId: 1000615, name: 'Walk Over' }));
	assert.ok(isPlaceholder({ playerId: 0, name: 'Winner of #497' }));
	assert.ok(isPlaceholder({ playerId: 55, name: 'PSA 33' }));
	assert.ok(!isPlaceholder({ teamId: 90201307, name: 'ELITE 8' }));   // a team, not a numbered seat (Randpark 8MTL)
	assert.ok(isPlaceholder({ teamId: 77, name: 'BYE 1' }));
	assert.ok(isPlaceholder(null));
	assert.ok(!isPlaceholder(A));
	assert.ok(!isPlaceholder(person(5, 'Byron', 'Byeford')));
});

test('a penalty gives the match to the side not penalised', () => {
	assert.equal(penaltyWinner(1), 'b');
	assert.equal(penaltyWinner(2), 'a');
	assert.equal(penaltyWinner(16), 'b');
	assert.equal(penaltyWinner(32), 'a');
	assert.equal(penaltyWinner(16 | 32), null);
});

test('a round robin: the bye left out, a penalty void, three frames a match read from the scores', () => {
	const e = normalize({ event: event(4, [
		match(1, 'roundX', A, B, 2, 1, { bestOfSets: 3 }),
		match(2, 'roundX', C, D, 3, 0, { bestOfSets: 3 }),
		match(3, 'roundX', A, C, 1, 2, { bestOfSets: 3 }),
		match(4, 'roundX', B, D, 0, 0, { penalty: 16 }),
		match(5, 'roundX', A, BYE, 0, 0, { penalty: 32 }),
		match(6, 'roundX', A, D, 3, 0), match(7, 'roundX', B, C, 2, 1), match(8, 'roundX', C, BYE, 0, 0, { penalty: 32 }),
	], { standings: { 1: [{ position: 1, player: A, played: 3, wins: 2, losses: 1, ties: 0, setWins: 6, setLosses: 3, frameWins: 0, frameLosses: 0 }] } }) });
	assert.deepEqual(e.problems, []);
	assert.equal(e.format, 'round_robin');
	assert.deepEqual(e.players.map((p) => p.name), ['Cue Alpha', 'Cue Bravo', 'Cue Charlie', 'Cue Delta']);
	assert.deepEqual(e.placeholders, [{ id: '199', name: 'bye group 1' }]);
	assert.deepEqual(e.win, { type: 'fixed_frames', target: 3, draws: false });
	assert.deepEqual(e.matches.map((m) => m.state), ['played', 'played', 'played', 'void', 'void', 'played', 'played', 'void']);
	assert.equal(e.finished, true);
	assert.deepEqual(e.standings[0], { group: 1, position: 1, id: '101', name: 'Cue Alpha', played: 3, won: 2, drawn: 0, lost: 1, fw: 6, fl: 3 });
	assert.equal(e.counts.played, 5);
	assert.equal(e.counts.frames, 15);
	assert.equal(e.venue, 'Cue Hall');
	assert.equal(e.game?.discipline, 'blackball');
});

test('a knockout: a walkover goes to whoever went on, a 0–0 nobody played too', () => {
	const e = normalize({ event: event(1, [
		match(1, 'semifinal', A, B, 3, 1, { winnerNext: 3 }),
		match(2, 'semifinal', C, D, 0, 0, { winnerNext: 3, penalty: 1 }),
		match(3, 'final', A, D, 0, 0, {}),
	]) });
	assert.deepEqual(e.problems, []);
	assert.equal(e.format, 'single_elimination');
	assert.equal(e.matches[1].state, 'award');
	assert.equal(e.matches[1].winner, 'b');
	assert.equal(e.matches[2].state, 'void', 'a final ended 0–0 with nobody through is no result');
	assert.equal(e.matches[0].next_w, 3);
});

test('a double elimination drops a reset final nobody needed', () => {
	const e = normalize({ event: event(64, [
		match(1, 'round1', A, B, 3, 0, { winnerNext: 3, loserNext: 4 }),
		match(2, 'round1', C, D, 3, 1, { winnerNext: 3, loserNext: 4 }),
		match(3, 'winnerQualification', A, C, 3, 2, { winnerNext: 6, loserNext: 5 }),
		match(4, 'loserRound1', B, D, 3, 2, { winnerNext: 5 }),
		match(5, 'loserQualification', C, B, 3, 1, { winnerNext: 6 }),
		match(6, 'final', A, C, 3, 0, { winnerNext: 7, loserNext: 7 }),
		match(7, 'final', A, C, 0, 0, { penalty: 32 }),
	]) });
	assert.deepEqual(e.problems, []);
	assert.equal(e.grand_final_reset, false);
	assert.equal(e.matches.length, 6);
	assert.equal(e.matches[5].next_w, null);
});

test('what we cannot take yet is said, and leaves no format', () => {
	const said = (ev: M) => normalize({ event: ev }).problems.join(' ');
	assert.match(said(event(2, [match(1, 'round1', A, B, 3, 0)])), /not supported/);
	assert.match(said(event(32, [match(1, 'round1', A, B, 3, 0)])), /qualifier/);
	assert.match(said(event(1, [match(1, 'final', A, B, 3, 0)], { handicap: [{ x: 1 }] })), /Handicaps/);
	assert.match(said(event(1, [match(1, 'final', A, B, 3, 0, { sets: [{ a: 1 }] })])), /sets/);
	assert.match(said(event(1, [match(1, 'final', A, B, 3, 0)], { discipline: 'Pyramid' })), /Pyramid/);
	assert.match(said(event(1, [match(1, 'final', A, B, 3, 0)], { type: 2 })), /Doubles/);
	assert.equal(normalize({ event: event(2, [match(1, 'round1', A, B, 3, 0)]) }).format, null);
});

test('a night\'s order: the cyclic shift is ours with no rotation, another kept session by session', () => {
	const said: string[] = [];
	const cyclic = [];
	for (let s = 0; s < 3; s++) for (let h = 1; h <= 3; h++) cyclic.push({ sequenceA: h, sequenceB: ((h - 1 + s) % 3) + 1 });
	assert.equal(rotationOf(cyclic, 3, (p) => said.push(p)), null);
	const other = [[1, 1], [2, 2], [3, 3], [2, 3], [3, 1], [1, 2], [3, 2], [1, 3], [2, 1]].map(([a, b]) => ({ sequenceA: a, sequenceB: b }));
	assert.deepEqual(rotationOf(other, 3, (p) => said.push(p)), [[1, 2, 3], [[2, 3], [3, 1], [1, 2]], [[3, 2], [1, 3], [2, 1]]]);
	assert.equal(rotationOf([{ sequenceA: 1, sequenceB: 1 }, { sequenceA: 1, sequenceB: 2 }, { sequenceA: 2, sequenceB: 1 }, { sequenceA: 2, sequenceB: 2 }], 2, (p) => said.push(p)), null);
	assert.match(said.join(' '), /twice in a session/);
});

test('a team league: teams, their players, each night\'s frames, a missing lineup player filled from the frames', () => {
	const team = (tid: number, name: string) => ({ teamId: tid, name });
	const T1 = team(801, 'Cue Team One'), T2 = team(802, 'Cue Team Two');
	const sub = (parent: number, no: number, a: unknown, b: unknown, sa: number, sb: number, more: M = {}) =>
		({ parentId: parent, matchno: no, playerA: a, playerB: b, scoreA: sa, scoreB: sb, lagWinner: 'A', runoutsA: 0, runoutsB: 0, penalty: 0, ...more });
	const night = match(1, 'roundX', T1, T2, 3, 1, { properties: { matchsetup: { 1: { 1: '101', 2: '777' }, 2: { 1: '103', 2: '104' } } } });
	const nid = night.matchId as number;
	const e = normalize({
		event: event(8, [night, match(2, 'roundX', T2, T1, 0, 0, { matchstatus: 'waiting' })], {
			type: 1, settings: { numPlayersInSequence: 2 },
			individualMatchSetup: [[1, 1], [2, 2], [1, 2], [2, 1]].map(([a, b]) => ({ matchType: '0', sequenceA: a, sequenceB: b })),
		}),
		participants: [{ ...T1, captain: A, members: [A, B] }, { ...T2, captain: C, members: [C, D] }],
		subs: [sub(nid, 1, A, C, 1, 0, { runoutsA: 1 }), sub(nid, 2, B, D, 0, 1), sub(nid, 3, A, D, 1, 0, { lagWinner: 'B', runoutsA: 1 }),
			sub(nid, 4, B, C, 0, 0, { penalty: 2 })],
	});
	assert.deepEqual(e.problems, []);
	assert.equal(e.format, 'team_league');
	assert.deepEqual(e.teams.map((t) => [t.name, t.players, t.captain]), [['Cue Team One', ['101', '102'], '101'], ['Cue Team Two', ['103', '104'], '103']]);
	assert.deepEqual(e.matches[0].setup, { a: ['101', '102'], b: ['103', '104'] }, 'position 2 was nobody\'s player: whoever played its first frame');
	assert.deepEqual(e.matches[0].frames!.map((f) => [f.no, f.winner, f.lag, f.bf, f.award]),
		[[1, 'a', 'a', true, false], [2, 'b', 'a', false, false], [3, 'a', 'b', true, false], [4, 'a', null, false, true]]);
	assert.deepEqual(e.win, { type: 'fixed_frames', target: 4, draws: true });
	assert.equal(e.finished, false);
	assert.equal(e.counts.frames, 4);
});

// A player on two teams is asked in the log (UV, 19 Dec: "Moved, or two people (a second
// walk-in)"): Alpha plays round 1 for Cue One, round 2 for Cue Two
function twoTeams(answers = {}) {
	const T1 = { teamId: 801, name: 'Cue One' }, T2 = { teamId: 802, name: 'Cue Two' }, T3 = { teamId: 803, name: 'Cue Three' };
	const n1 = match(1, 'roundX', T1, T3, 1, 0, { round: 1 }), n2 = match(2, 'roundX', T2, T3, 1, 0, { round: 2 });
	const sub = (parent: unknown, a: unknown, b: unknown) => ({ parentId: parent, matchno: 1, playerA: a, playerB: b, scoreA: 1, scoreB: 0, lagWinner: 'A', runoutsA: 0, runoutsB: 0, penalty: 0 });
	return normalize({
		event: event(8, [n1, n2], { type: 1, settings: { numPlayersInSequence: 1 }, individualMatchSetup: [{ matchType: '0', sequenceA: 1, sequenceB: 1 }] }),
		participants: [{ ...T1, captain: A, members: [A] }, { ...T2, captain: B, members: [B, A] }, { ...T3, captain: C, members: [C] }],
		subs: [sub(n1.matchId, A, C), sub(n2.matchId, A, C)],
	}, answers);
}

test('a player on two teams is asked, not refused', () => {
	const e = twoTeams();
	assert.deepEqual(e.problems, []);
	assert.equal(e.questions.length, 1);
	const q = e.questions[0];
	assert.equal(q.key, 'teams:101');
	assert.equal(q.answer, null);
	assert.equal(q.line, 'Cue Alpha is on Cue One (round 1) and Cue Two (round 2).');
	assert.deepEqual(q.choices.map((c) => [c.answer, c.label]), [['moved', 'Moved: on Cue Two from round 2'], ['two', 'Two people: a second walk-in for Cue Two']]);
});

test('moved: on the team they played for last, their nights for the first kept', () => {
	const e = twoTeams({ 'teams:101': 'moved' });
	assert.deepEqual(e.problems, []);
	assert.deepEqual(e.teams.map((t) => [t.name, t.players]), [['Cue One', []], ['Cue Two', ['102', '101']], ['Cue Three', ['103']]]);
	assert.equal(e.teams[0].captain, null);
	assert.equal(e.matches[0].frames![0].a, '101');
	assert.equal(e.questions[0].answer, 'moved');
});

test('two people: a second walk-in for the second team, the first keeps the first', () => {
	const e = twoTeams({ 'teams:101': 'two' });
	assert.deepEqual(e.problems, []);
	assert.deepEqual(e.teams.map((t) => [t.name, t.players]), [['Cue One', ['101']], ['Cue Two', ['102', '-1011']], ['Cue Three', ['103']]]);
	assert.deepEqual(e.players.filter((p) => p.name === 'Cue Alpha').map((p) => [p.id, p.for ?? null]), [['101', null], ['-1011', 'Cue Two']]);
	assert.equal(e.matches[0].frames![0].a, '101');
	assert.equal(e.matches[1].frames![0].a, '-1011');
});

test('the same person: two CueScore IDs read as one, the other kept to link', () => {
	const A2 = person(105, 'Cue', 'Alpha');
	const e = normalize({ event: event(4, [match(1, 'roundX', A, B, 3, 1), match(2, 'roundX', A2, C, 3, 0), match(3, 'roundX', B, C, 3, 2)]) },
		{ 'one:101+105': 'same' });
	assert.deepEqual(e.players.map((p) => [p.id, p.also ?? null]), [['101', ['105']], ['102', null], ['103', null]]);
	assert.deepEqual(e.matches.map((m) => [m.a, m.b]), [['101', '102'], ['101', '103'], ['102', '103']]);
});

test('ours beside CueScore\'s: a difference named, a 0–0 nobody played only noted', () => {
	const theirs = [
		{ group: 1, position: 1, id: '101', name: 'Cue Alpha', played: 3, won: 2, drawn: 0, lost: 1, fw: 6, fl: 3 },
		{ group: 1, position: 2, id: '102', name: 'Cue Bravo', played: 3, won: 1, drawn: 0, lost: 1, fw: 3, fl: 3 },
		{ group: 1, position: 3, id: '103', name: 'Cue Charlie', played: 2, won: 0, drawn: 0, lost: 2, fw: 0, fl: 6 },
	];
	const ours = { 101: { played: 3, won: 2, drawn: 0, lost: 1, fw: 6, fl: 3 }, 102: { played: 2, won: 1, drawn: 0, lost: 1, fw: 3, fl: 3 }, 103: { played: 2, won: 1, drawn: 0, lost: 1, fw: 3, fl: 3 } };
	const nil = { id: '9', no: 9, bracket: 'group', round: 1, group: 1, a: '102', b: '104', sa: 0, sb: 0, race_to: 3, at: null, state: 'void', winner: null, next_w: null, next_l: null, nil: true } as const;
	const c = compareStandings(theirs, ours, [nil]);
	assert.deepEqual(c.map((r) => r.diff.length), [0, 0, 2]);
	assert.match(c[1].note.join(), /ended 0–0 unplayed/);
});

test('a team round robin (format 128): a tournament of teams, its Walk Over no team, its round of each team against itself a tournament beside it', () => {
	const team = (tid: number, name: string) => ({ teamId: tid, name });
	const T1 = team(801, 'Cue Team One'), T2 = team(802, 'Cue Team Two'), T3 = team(803, 'Cue Team Three'), WO = { teamId: 899, name: 'Walk Over' };
	const E = person(105, 'Cue', 'Echo'), F = person(106, 'Cue', 'Foxtrot');
	const sub = (parent: unknown, no: number, a: unknown, b: unknown, sa: number, sb: number, more: M = {}) =>
		({ matchId: ++id, parentId: parent, matchno: no, playerA: a, playerB: b, scoreA: sa, scoreB: sb, lagWinner: 'A', runoutsA: 0, runoutsB: 0, penalty: 0, ...more });
	const r = (no: number, round: number, a: unknown, b: unknown, sa: number, sb: number) => match(no, 'round' + round, a, b, sa, sb, { round, roundName: 'Round ' + round });
	const selves = [r(1, 1, T1, T1, 1, 0), r(2, 1, T2, T2, 0, 1), r(3, 1, T3, T3, 1, 0)];
	const m12 = r(4, 2, T1, T2, 3, 1), m13 = r(5, 3, T1, T3, 2, 2), m23 = r(6, 4, T2, T3, 1, 3), wo = r(7, 2, T3, WO, 0, 0);
	const e = normalize({
		event: event(128, [...selves, m12, m13, m23, wo], {
			type: 1, settings: { numPlayersInSequence: 2 },
			individualMatchSetup: [[1, 1], [2, 2], [1, 2], [2, 1]].map(([a, b]) => ({ matchType: '0', sequenceA: a, sequenceB: b })),
		}),
		participants: [{ ...T1, captain: A, members: [A, B] }, { ...T2, captain: C, members: [C, D] }, { ...T3, captain: E, members: [E, F] }],
		subs: [
			sub(selves[0].matchId, 1, A, B, 1, 0, { runoutsA: 1 }), sub(selves[1].matchId, 1, C, D, 0, 1), sub(selves[2].matchId, 1, E, F, 0, 0, { penalty: 2 }),
			// One v Two: CueScore says 3–1, its frames 2–1 and one frame nobody played
			sub(m12.matchId, 1, A, C, 1, 0), sub(m12.matchId, 2, B, D, 1, 0), sub(m12.matchId, 3, A, D, 0, 1), sub(m12.matchId, 4, B, C, 0, 0),
			// One v Three: a frame given by penalty
			sub(m13.matchId, 1, A, E, 1, 0), sub(m13.matchId, 2, B, F, 0, 1), sub(m13.matchId, 3, A, F, 0, 0, { penalty: 2 }), sub(m13.matchId, 4, B, E, 0, 1),
			sub(m23.matchId, 1, C, E, 0, 1), sub(m23.matchId, 2, D, F, 0, 1), sub(m23.matchId, 3, C, F, 1, 0), sub(m23.matchId, 4, D, E, 0, 1),
		],
	});
	assert.deepEqual(e.problems, []);
	assert.equal(e.format, 'team_round_robin');
	assert.equal(e.kind, 'tournament');
	assert.deepEqual(e.teams.map((t) => t.name), ['Cue Team One', 'Cue Team Two', 'Cue Team Three'], 'Walk Over is no team');
	assert.equal(e.reserves, 0);
	assert.deepEqual(e.matches.map((m) => [m.no, m.state]), [[4, 'played'], [5, 'played'], [6, 'played'], [7, 'void']], 'a team against itself is not among them; a round off is no match');
	const one = e.matches[0];
	assert.deepEqual(one.frames!.map((f) => [f.winner, f.award]), [['a', false], ['a', false], ['b', false], [null, false]], 'a frame nobody won: not played');
	assert.deepEqual(one.differs, { fa: 2, fb: 1 }, 'CueScore\'s 3–1 is not its frames\' 2–1');
	assert.equal(e.matches[1].frames![2].award, true);
	assert.equal(e.matches[1].differs, undefined, '2–2 with the penalised frame: as CueScore has it');
	assert.equal(e.notes.length, 2);
	assert.equal(e.finished, true);
	const inner = e.inner!;
	assert.equal(inner.name, 'Cue Test Open · Round 1');
	assert.deepEqual(inner.group_names, { 1: 'Cue Team One', 2: 'Cue Team Two', 3: 'Cue Team Three' });
	assert.deepEqual(inner.matches.map((m) => [m.group, m.a, m.b, m.state, m.winner]),
		[[1, '101', '102', 'played', 'a'], [2, '103', '104', 'played', 'b'], [3, '105', '106', 'void', null]], 'a frame given by penalty is not counted, as in a table');
	assert.equal(inner.matches[0].frames![0].bf, true);
	assert.deepEqual(inner.seeds, ['101', '103', '105', '106', '104', '102'], 'seeded so our snake gives each team its own group');
});

// A night's issues asked in the log (UV, 19 Dec: "every error should be handled in this way"),
// the recommended answer first: two a side, four frames a night
function nights(answers = {}) {
	const T1 = { teamId: 801, name: 'Cue One' }, T2 = { teamId: 802, name: 'Cue Two' };
	const setup = { 1: { 1: '101', 2: '102' }, 2: { 1: '103', 2: '104' } };
	const n1 = match(1, 'roundX', T1, T2, 2, 1, { round: 1, properties: { matchsetup: setup } });   // a frame missing
	const n2 = match(2, 'roundX', T2, T1, 1, 2, { round: 2, properties: { matchsetup: { 1: setup[2], 2: setup[1] } } });   // an empty fifth, a 0–0
	const n3 = match(3, 'roundX', T1, T2, 3, 1, { round: 3, properties: { matchsetup: { 1: { 1: '101', 2: '101' }, 2: setup[2] } } });   // 101 named twice
	const sub = (parent: unknown, no: number, a: unknown, b: unknown, sa: number, sb: number) =>
		({ parentId: parent, matchno: no, playerA: a, playerB: b, scoreA: sa, scoreB: sb, lagWinner: 'A', runoutsA: 0, runoutsB: 0, penalty: 0 });
	return normalize({
		event: event(8, [n1, n2, n3], { type: 1, settings: { numPlayersInSequence: 2 },
			individualMatchSetup: [[1, 1], [2, 2], [1, 2], [2, 1]].map(([a, b]) => ({ matchType: '0', sequenceA: a, sequenceB: b })) }),
		participants: [{ ...T1, captain: A, members: [A, B] }, { ...T2, captain: C, members: [C, D] }],
		subs: [sub(n1.matchId, 1, A, C, 1, 0), sub(n1.matchId, 2, B, D, 0, 1), sub(n1.matchId, 3, A, D, 1, 0),
			sub(n2.matchId, 1, C, A, 0, 1), sub(n2.matchId, 2, D, B, 1, 0), sub(n2.matchId, 3, C, B, 0, 0), sub(n2.matchId, 4, D, A, 0, 1), sub(n2.matchId, 5, null, null, 0, 0),
			sub(n3.matchId, 1, A, C, 1, 0), sub(n3.matchId, 2, B, D, 1, 0), sub(n3.matchId, 3, A, D, 1, 0), sub(n3.matchId, 4, B, C, 0, 1)],
	}, answers);
}

test('a night\'s issues are asked, each kind once, the recommended chosen', () => {
	const e = nights();
	assert.deepEqual(e.problems, []);
	assert.deepEqual(e.questions.map((q) => [q.key, q.recommended, q.choices.map((c) => c.answer).join('|')]), [
		['frames:empty', 'drop', 'drop|skip'], ['frames:missing', 'unplayed', 'unplayed|skip'], ['frames:nil', 'unplayed', 'unplayed|skip'], ['frames:lineup', 'played', 'played|skip']]);
	assert.match(e.questions[1].line, /Cue One v Cue Two, frame 4, CueScore 2–1/);
	assert.match(e.questions[3].line, /position 2 named Cue Alpha, played by Cue Bravo/);
});

test('answered as recommended: the empty frame out, the missing one not played, each position its own player', () => {
	const e = nights({ 'frames:empty': 'drop', 'frames:missing': 'unplayed', 'frames:nil': 'unplayed', 'frames:lineup': 'played' });
	assert.deepEqual(e.matches.map((m) => m.frames!.map((f) => f.winner ?? '-').join('')), ['aba-', 'ba-b', 'aaab']);
	assert.deepEqual(e.matches[0].frames![3], { no: 4, a: '102', b: '103', winner: null, lag: null, bf: false, award: false });
	assert.deepEqual(e.matches[2].setup!.a, ['101', '102']);
});

test('leave those nights out: no match of ours, their frames not counted', () => {
	const e = nights({ 'frames:empty': 'skip', 'frames:missing': 'unplayed', 'frames:nil': 'skip', 'frames:lineup': 'played' });
	assert.deepEqual(e.matches.map((m) => m.no), [1, 3]);
	assert.equal(e.counts.frames, 7);
});

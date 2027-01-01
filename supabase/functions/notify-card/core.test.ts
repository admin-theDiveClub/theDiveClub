// notify-card's core: who is told what. npm run test:edge

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, recipients, teamRecipients, playersOf, isSavedTeamMatch, describeMatch, shorten, whenText, isKind, ROW, type Facts, type Gate, type Team } from './core.ts';

const M = '11111111-2222-4333-8444-555555555555';
const ANN = 'a0000000-0000-4000-8000-000000000001';
const BEN = 'b0000000-0000-4000-8000-000000000002';
const CAT = 'c0000000-0000-4000-8000-000000000003';
const DAN = 'd0000000-0000-4000-8000-000000000004';
const TD = 'e0000000-0000-4000-8000-000000000005';
const SINCE = '2027-01-01T10:00:00Z';
const names = { [ANN]: 'Ann', [BEN]: 'Ben', [CAT]: 'Cat', [DAN]: 'Dan', [TD]: 'Tess' };

function gate(over: Partial<Gate> = {}): Gate {
	return { ok: true, me: ANN, name: 'Ann', since: SINCE, note: null, card: { state: 'awaiting' }, home_score: 5, away_score: 3, ...over };
}
function facts(over: Partial<Facts> = {}): Facts {
	return { kind: 'submitted', matchId: M, gate: gate(), homeIds: [ANN], awayIds: [BEN], names, ...over };
}
function made(f: Facts) {
	const p = plan(f);
	assert.ok('notices' in p, 'expected notices, got ' + JSON.stringify(p));
	return p as Extract<ReturnType<typeof plan>, { notices: unknown }>;
}

test('the kinds the page may send, and nothing else', () => {
	assert.ok(isKind('submitted'));
	assert.ok(!isKind('anything'));
	assert.ok(!isKind(undefined));
	assert.equal(ROW.opponent_added.kind, 'match_added', 'the database\'s own kind, so a player is told once');
});

test('refused when the database says no, in its words', () => {
	assert.deepEqual(plan(facts({ gate: { ok: false, reason: 'TDC (Error): the card shows no such change by you.' } })),
		{ refused: 'TDC (Error): the card shows no such change by you.' });
	assert.ok('refused' in plan(facts({ gate: gate({ since: undefined }) })));
});

test('a submission waiting on the other side asks them to check it, the score from their side', () => {
	const p = made(facts());
	assert.equal(p.row, 'card_submitted');
	assert.equal(p.since, SINCE);
	assert.equal(p.sameWords, false);
	assert.equal(p.matchId, M);
	assert.deepEqual(p.notices, [{ player_id: BEN, title: 'Scorecard to check', body: 'Ann submitted 3 – 5. Tap to agree or say what is wrong.', link: '/match/?id=' + M }]);
});

test('FA25: a submission that published says the result is in, not "tap to agree"', () => {
	const open = made(facts({ gate: gate({ card: { state: 'agreed', published: true, can_object: true } }) }));
	assert.equal(open.notices[0].title, 'Result published');
	assert.equal(open.notices[0].body, 'Ann submitted 3 – 5. The result is final unless you raise an objection.');
	const shut = made(facts({ gate: gate({ card: { state: 'agreed', published: true, can_object: false } }) }));
	assert.equal(shut.notices[0].body, 'Ann submitted 3 – 5. The result is final.');
});

test('a submission where nobody has to agree says it is settled', () => {
	const p = made(facts({ gate: gate({ card: { state: 'agreed', no_approval: true } }) }));
	assert.equal(p.notices[0].title, 'Match finished');
	assert.equal(p.notices[0].body, 'Ann finished the match. 3 – 5, settled.');
});

test('a card that is no longer submitted tells nobody', () => {
	assert.ok('refused' in plan(facts({ gate: gate({ card: { state: 'in_progress' } }) })));
});

test('FA25, FA16: a director not playing who submits tells both players, each their own score', () => {
	const p = made(facts({ gate: gate({ me: TD, name: 'Tess' }) }));
	assert.deepEqual(p.notices.map((n) => [n.player_id, n.body]), [
		[ANN, 'Tess submitted 5 – 3. Tap to agree or say what is wrong.'],
		[BEN, 'Tess submitted 3 – 5. Tap to agree or say what is wrong.'],
	]);
});

test('FA16: a director moving the match tells everybody playing', () => {
	const p = made(facts({ kind: 'time_set', when: 'Tue 5 Jan, 19:30', gate: gate({ me: TD, name: 'Tess' }) }));
	assert.equal(p.row, 'match_time');
	assert.equal(p.sameWords, true);
	assert.deepEqual(p.notices.map((n) => n.player_id), [ANN, BEN], 'the director is not playing, so is not told');
	assert.equal(p.notices[0].title, 'Match time set');
	assert.equal(p.notices[0].body, 'Tess set the match for Tue 5 Jan, 19:30.');
	const cleared = made(facts({ kind: 'time_set', when: '' }));
	assert.equal(cleared.notices[0].title, 'Match time cleared');
});

test('a player setting the time is told too, as everybody in it is (UV, 1 Jan)', () => {
	const p = made(facts({ kind: 'time_set', when: 'Tue 5 Jan, 19:30' }));
	assert.deepEqual(p.notices.map((n) => n.player_id), [ANN, BEN]);
});

test('answers go to the other side; in doubles, both of it', () => {
	const f = { homeIds: [ANN, BEN], awayIds: [CAT, DAN] };
	assert.deepEqual(recipients('agreed', CAT, f.homeIds, f.awayIds), [ANN, BEN]);
	assert.deepEqual(recipients('submitted', BEN, f.homeIds, f.awayIds), [CAT, DAN]);
	assert.deepEqual(recipients('opponent_added', ANN, f.homeIds, f.awayIds), [BEN, CAT, DAN], 'a new match: the partner too');
	assert.deepEqual(recipients('deleted', ANN, f.homeIds, f.awayIds), [BEN, CAT, DAN], 'a deleted one too');
	assert.deepEqual(recipients('reopened', TD, f.homeIds, f.awayIds), [ANN, BEN, CAT, DAN], 'somebody not playing: everybody');
});

test('nobody else in it: nothing to do', () => {
	assert.deepEqual(plan(facts({ awayIds: [] })), { nothing: 'no other player' });
});

test('a dispute carries the start of its reason', () => {
	const p = made(facts({ kind: 'disputed', gate: gate({ me: BEN, name: 'Ben', note: '  Frame   two\nwas mine  ' }) }));
	assert.equal(p.row, 'card_disputed');
	assert.deepEqual(p.notices.map((n) => [n.player_id, n.title, n.body]), [[ANN, 'Scorecard disputed', 'Ben says: Frame two was mine']]);
	const bare = made(facts({ kind: 'disputed', gate: gate({ me: BEN, name: 'Ben' }) }));
	assert.equal(bare.notices[0].body, 'Ben says the card is wrong.');
});

test('agreed and reopened', () => {
	assert.equal(made(facts({ kind: 'agreed', gate: gate({ me: BEN, name: 'Ben' }) })).notices[0].body, 'Ben agreed the card. 5 – 3 is settled.');
	assert.equal(made(facts({ kind: 'reopened' })).notices[0].body, 'Ann reopened the match. It needs agreeing again.');
});

test('a new match: singles, doubles, made by somebody not in it, a team match made for the match', () => {
	assert.equal(made(facts({ kind: 'opponent_added', shape: 'Race to 7, 9-ball', when: 'Tue 5 Jan, 19:30' })).notices[0].body,
		'Ann started a match against you. Race to 7, 9-ball. Tue 5 Jan, 19:30.');
	assert.equal(made(facts({ kind: 'opponent_added', homeIds: [ANN, BEN], awayIds: [CAT, DAN] })).notices[0].body,
		'Ann started a doubles match: Ann & Ben v Cat & Dan.');
	assert.equal(made(facts({ kind: 'opponent_added', gate: gate({ me: TD, name: 'Tess' }) })).notices[0].body,
		'Tess put you in a match: Ann v Ben.');
	assert.equal(made(facts({ kind: 'opponent_added', teams: 'Sharks v Jets', homeIds: [ANN, BEN], awayIds: [CAT, DAN] })).notices[0].body,
		'Ann put you in a team match: Sharks v Jets.');
});

test('a deleted match points at the matches list, with nothing to hang its row on', () => {
	const p = made(facts({ kind: 'deleted', summary: 'Ann v Ben, 5 – 3' }));
	assert.equal(p.row, 'match_deleted');
	assert.equal(p.matchId, null);
	assert.equal(p.sameWords, true);
	assert.deepEqual(p.notices, [{ player_id: BEN, title: 'Match deleted', body: 'Ann deleted Ann v Ben, 5 – 3.', link: '/matches/' }]);
	assert.equal(made(facts({ kind: 'deleted' })).notices[0].body, 'Ann deleted a match you played.');
});

test('a name nobody has reads as an error, never as blank', () => {
	assert.equal(made(facts({ kind: 'opponent_added', gate: gate({ me: TD, name: 'Tess' }), names: {} })).notices[0].body,
		'Tess put you in a match: TDC (No Name) v TDC (No Name).');
});

test('sides as players', () => {
	const seats = [{ entity_id: 'p1', seat: 1, player_id: ANN }, { entity_id: 'p1', seat: 2, player_id: BEN }];
	assert.deepEqual(playersOf({ id: 's', kind: 'solo', saved: true, solo_player_id: ANN }, seats), [ANN]);
	assert.deepEqual(playersOf({ id: 'p1', kind: 'pair', saved: false, solo_player_id: null }, seats), [ANN, BEN]);
	assert.deepEqual(playersOf({ id: CAT, kind: 'pair', saved: true, solo_player_id: null }, seats), [CAT]);
	const team = { id: 't', kind: 'team', saved: true, solo_player_id: null };
	const mine = { id: 'u', kind: 'team', saved: false, solo_player_id: null };
	assert.ok(isSavedTeamMatch(team, mine));
	assert.ok(!isSavedTeamMatch(mine, mine));
});

test('the small words', () => {
	assert.equal(describeMatch({ win_condition_type: 'race_to', win_condition_target: 7, discipline: '9ball' }), 'Race to 7, 9-ball');
	assert.equal(describeMatch({ win_condition_type: 'timed' }), 'Timed');
	assert.equal(describeMatch(null), '');
	assert.equal(shorten('abcdef', 4), 'abc…');
	assert.equal(shorten(3, 4), '');
	assert.equal(whenText(null), '');
	assert.equal(whenText('not a date'), '');
	assert.match(whenText('2027-01-05T17:30:00Z'), /19:30/, 'South African time');
});

// ─── A league's or a tournament's team match (BACKLOG §3 row 6; UV, 1 Jan) ───

const SHARKS = '5a000000-0000-4000-8000-000000000001';
const JETS = '7e000000-0000-4000-8000-000000000002';
const EVE = 'f0000000-0000-4000-8000-000000000006';
const FAY = 'f0000000-0000-4000-8000-000000000007';
// Sharks: Ann captains, Ben plays. Jets: Cat and Eve captain (Eve away, so out), Dan plays, Fay captained once.
const team: Team = { home: SHARKS, away: JETS, members: [
	{ entity_id: SHARKS, player_id: ANN, is_captain: true, status: 'active' },
	{ entity_id: SHARKS, player_id: BEN, is_captain: false, status: 'active' },
	{ entity_id: JETS, player_id: CAT, is_captain: true, status: null },
	{ entity_id: JETS, player_id: DAN, is_captain: false, status: 'active' },
	{ entity_id: JETS, player_id: EVE, is_captain: true, status: 'away' },
	{ entity_id: JETS, player_id: FAY, is_captain: true, status: 'withdrawn' },
] };
const teamFacts = (over: Partial<Facts> = {}) => facts({ homeIds: [], awayIds: [], team, gate: gate({ home_score: 11, away_score: 7, signed: ['home'] }), ...over });

test('the Sharks\' captain signs 11 – 7: the Jets\' active captain hears "Scorecard to check", from their side', () => {
	const p = made(teamFacts());
	assert.equal(p.row, 'card_submitted');
	assert.deepEqual(p.notices, [{ player_id: CAT, title: 'Scorecard to check', body: 'Ann signed the card: 7 – 11. Sign yours, or say what is wrong.', link: '/match/?m=' + M }]);
});

test('the second signature finishes it; published in a tournament, the result is in', () => {
	assert.deepEqual(made(teamFacts({ gate: gate({ me: CAT, name: 'Cat', home_score: 11, away_score: 7, signed: ['away'], card: { state: 'agreed' } }) })).notices,
		[{ player_id: ANN, title: 'Match finished', body: 'Cat signed the card. 11 – 7, settled.', link: '/match/?m=' + M }]);
	assert.equal(made(teamFacts({ gate: gate({ home_score: 11, away_score: 7, signed: ['home'], card: { state: 'agreed', published: true, can_object: true } }) })).notices[0].body,
		'Ann signed the card: 7 – 11. The result is final unless you raise an objection.');
});

test('a dispute on a team card goes to the other team\'s captains', () => {
	const p = made(teamFacts({ kind: 'disputed', gate: gate({ me: CAT, name: 'Cat', note: 'Frame 4 was ours' }) }));
	assert.deepEqual(p.notices.map((n) => [n.player_id, n.body]), [[ANN, 'Cat says: Frame 4 was ours']]);
});

test('the league director, on neither team, tells the side they did not sign for; signing both, or disputing, tells both', () => {
	assert.deepEqual(teamRecipients('submitted', TD, team, ['home']).map((t) => t.id), [CAT]);
	assert.deepEqual(teamRecipients('submitted', TD, team, ['away']).map((t) => t.id), [ANN]);
	assert.deepEqual(teamRecipients('submitted', TD, team, ['away', 'home']).map((t) => t.id), [ANN, CAT]);
	assert.deepEqual(teamRecipients('disputed', TD, team, []).map((t) => t.id), [ANN, CAT]);
});

test('a captain whose signature settled both sides still tells only the other team', () => {
	assert.deepEqual(teamRecipients('submitted', ANN, team, ['away', 'home']).map((t) => t.id), [CAT]);
	assert.deepEqual(teamRecipients('submitted', BEN, team, ['home']).map((t) => t.id), [CAT], 'a player of the team is on it too');
});

test('nothing else about a team match is sent from here', () => {
	for (const kind of ['time_set', 'opponent_added', 'agreed', 'reopened'] as const) {
		assert.deepEqual(plan(teamFacts({ kind })), { nothing: 'team match' }, kind);
	}
	assert.deepEqual(plan(teamFacts({ team: { ...team, members: team.members.filter((m) => m.entity_id === SHARKS) } })), { nothing: 'no other captain' });
});

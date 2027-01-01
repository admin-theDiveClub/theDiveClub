// A snooker event's bracket from SnookerAPI's matches: npm run test:edge

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawOf, eventOn, roundMatches, type ApiMatch } from './snooker.ts';
import { SCOTTISH_OPEN } from './snooker.fixtures.ts';

const so = SCOTTISH_OPEN as ApiMatch[];
const names = (s: { home: { name: string } | null; away: { name: string } | null }) => [s.home?.name, s.away?.name];

test('round names give their matches', () => {
	assert.equal(roundMatches('last_128'), 64);
	assert.equal(roundMatches('last_16'), 8);
	assert.equal(roundMatches('quarter_final'), 4);
	assert.equal(roundMatches('final'), 1);
	assert.throws(() => roundMatches('group_a'), /not a knockout round/);
});

test('the Scottish Open: sixteen places from its last 16, every round there', () => {
	const d = drawOf(so)!;
	assert.equal(d.size, 16);
	assert.deepEqual(d.rounds.map((r) => [r.round, r.name, r.best_of, r.slots.length]),
		[[1, 'last_16', 7, 8], [2, 'quarter_final', 11, 4], [3, 'semi_final', null, 0], [4, 'final', null, 0]]);
	assert.equal(d.players.length, 16);
});

test('each last-16 match sits under the quarter-final its winner plays', () => {
	const d = drawOf(so)!;
	const [l16, qf] = d.rounds;
	for (const q of qf.slots) {
		const feeders = l16.slots.filter((s) => s.position === 2 * q.position - 1 || s.position === 2 * q.position);
		assert.equal(feeders.length, 2);
		// The home side of the quarter-final won the upper feeder, the away side the lower
		assert.equal(feeders[0].winner, q.home!.id, 'home of ' + names(q).join(' v '));
		assert.equal(feeders[1].winner, q.away!.id, 'away of ' + names(q).join(' v '));
	}
	assert.deepEqual(l16.slots.map((s) => s.position), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('scores, winners and the order hold from one read to the next', () => {
	const a = drawOf(so)!, b = drawOf([...so].reverse())!;
	assert.deepEqual(a, b);
	const higgins = a.rounds[0].slots.find((s) => s.external_ref === 'mt_drqzxwty')!;
	assert.deepEqual([...names(higgins), higgins.home_score, higgins.away_score, higgins.status], ['Barry Hawkins', 'John Higgins', 3, 4, 'finished']);
});

test('with only the last 16 listed, its matches take the places in the order of their ids', () => {
	const d = drawOf(so.filter((m) => m.round === 'last_16'))!;
	const refs = d.rounds[0].slots.map((s) => s.external_ref);
	assert.deepEqual(refs, [...refs].sort());
	assert.equal(d.rounds[1].slots.length, 0);
});

test('qualifying is left out, and nothing listed is no draw', () => {
	assert.equal(drawOf(so.map((m) => ({ ...m, stage: 'qualifying' }))), null);
	assert.equal(drawOf([]), null);
});

test('a group stage alone is no draw, and the read does not fail', () => {
	const group = (id: string, round: string, stage = 'main') => ({ ...so[0], id, stage, round });
	const groups = [group('mt_g1', 'group_1_final'), group('mt_g2', 'group_1_semi_final'), group('mt_g3', 'group_2_final', 'group')];
	assert.equal(drawOf(groups), null);
});

test('groups then a knockout: the knockout is followed, the groups left out', () => {
	const groups = [{ ...so[0], id: 'mt_g1', round: 'group_1_final' }, { ...so[0], id: 'mt_g2', round: 'group_2_final' }];
	assert.deepEqual(drawOf([...groups, ...so]), drawOf(so));
});

test('more matches in a round than it has places is refused', () => {
	const extra = { ...so[0], id: 'mt_zzzzzzzz' };
	assert.throws(() => drawOf([...so, extra]), /more than its 4 places/);
});

test('the event on today, the later-starting of two, and none between events', () => {
	const ev = (id: string, s: string, e: string, tour = 'professional') => ({ id, name: id, tour, start_date: s, end_date: e });
	const list = [ev('wc', '2027-04-17', '2027-05-03'), ev('so', '2026-12-14', '2026-12-20'), ev('q', '2026-12-16', '2026-12-19', 'qtour'), ev('uk', '2026-11-22', '2026-12-06')];
	assert.equal(eventOn(list, '2026-12-18')?.id, 'so');
	assert.equal(eventOn([...list, ev('late', '2026-12-17', '2026-12-21')], '2026-12-18')?.id, 'late');
	assert.equal(eventOn(list, '2026-12-25'), null);
});

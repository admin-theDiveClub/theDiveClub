// The pro events feed's run, with stand-ins for the database and SnookerAPI: npm run test:edge

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, withKnown, SNOOKER_API, type Deps } from './feed.ts';
import { SCOTTISH_OPEN } from './snooker.fixtures.ts';

const SO = { id: 'ev_axn3nkst', name: '2026 Scottish Open', tour: 'professional', start_date: '2026-12-14', end_date: '2026-12-20' };

function deps(next: unknown, answers: Record<string, unknown> = {}, key = 'k') {
	const rpcs: { fn: string; args?: Record<string, unknown> }[] = [];
	const fetched: string[] = [];
	const logged: unknown[][] = [];
	const d: Deps = {
		rpc: async (fn, args) => { rpcs.push({ fn, args }); return { data: fn === 'tdc_pro_next' ? next : { ok: true }, error: null }; },
		fetch: (async (url: string) => {
			fetched.push(url);
			const path = url.slice(SNOOKER_API.length).split('?')[0];
			const body = answers[path];
			if (body instanceof Error) return new Response('down', { status: 503 });
			return new Response(JSON.stringify(body ?? { data: [] }), { status: 200 });
		}) as typeof fetch,
		keys: { snooker: key },
		today: () => '2026-12-18',
		log: (...a) => logged.push(a),
	};
	return { d, rpcs, fetched, logged };
}

test('nothing due: no call out', async () => {
	const { d, fetched } = deps(null);
	assert.deepEqual(await run(d), { done: 'nothing due' });
	assert.equal(fetched.length, 0);
});

test('the event list: one call, the event on today followed', async () => {
	const { d, rpcs, fetched } = deps({ tour: 'snooker', read: 'events', event: null }, { '/events': { data: [SO] } });
	const out = await run(d);
	assert.equal(fetched.length, 1);
	assert.equal(out.following, '2026 Scottish Open');
	assert.deepEqual(rpcs.at(-1), { fn: 'tdc_pro_events_read', args: { p_tour: 'snooker', p_event: SO } });
});

test('the matches: one call, the bracket handed to the database', async () => {
	const { d, rpcs, fetched } = deps({ tour: 'snooker', read: 'matches', event: SO }, { '/matches': { data: SCOTTISH_OPEN } });
	await run(d);
	assert.equal(fetched.length, 1);
	assert.match(fetched[0], /event_id=ev_axn3nkst/);
	const apply = rpcs.find((r) => r.fn === 'tdc_pro_apply_snooker')!;
	assert.equal((apply.args!.p_draw as { size: number }).size, 16);
});

test('a refused call is kept on the tour and logged, and nothing is applied', async () => {
	const { d, rpcs, logged } = deps({ tour: 'snooker', read: 'matches', event: SO }, { '/matches': new Error() });
	const out = await run(d);
	assert.match(String(out.failed), /SnookerAPI answered 503/);
	assert.equal(rpcs.at(-1)!.fn, 'tdc_pro_failed');
	assert.equal(rpcs.some((r) => r.fn === 'tdc_pro_apply_snooker'), false);
	assert.equal(logged.length, 1);
});

test('no key: said, and no call out', async () => {
	const { d, fetched } = deps({ tour: 'snooker', read: 'events', event: null }, {}, '');
	assert.match(String((await run(d)).failed), /SNOOKER_API_KEY/);
	assert.equal(fetched.length, 0);
});

test('the matches the source has forgotten: the site\'s own kept, what it lists laid over them', async () => {
	// 19 Dec: the free key no longer lists the last 16. The site holds them, and the quarter-finals as scheduled
	const known = SCOTTISH_OPEN;
	const listed = SCOTTISH_OPEN.filter((m) => m.round === 'quarter_final')
		.map((m) => ({ ...m, status: 'finished', player_one: { ...m.player_one, score: 6 }, player_two: { ...m.player_two, score: 2 }, winner_id: m.player_one.id }));
	const { d, rpcs } = deps({ tour: 'snooker', read: 'matches', event: SO, known }, { '/matches': { data: listed } });
	await run(d);
	const draw = rpcs.find((r) => r.fn === 'tdc_pro_apply_snooker')!.args!.p_draw as { size: number; rounds: { slots: { external_ref: string; status: string; home_score: number | null }[] }[] };
	assert.equal(draw.size, 16);
	assert.equal(draw.rounds[0].slots.length, 8);
	assert.deepEqual(draw.rounds[1].slots.map((s) => [s.status, s.home_score]), Array(4).fill(['finished', 6]));
});

test('withKnown: a match listed now replaces the one held', () => {
	const held = SCOTTISH_OPEN.slice(0, 2);
	const now = [{ ...SCOTTISH_OPEN[0], status: 'finished' }];
	assert.deepEqual(withKnown(held, now).map((m) => [m.id, m.status]), [[SCOTTISH_OPEN[1].id, SCOTTISH_OPEN[1].status], [SCOTTISH_OPEN[0].id, 'finished']]);
});

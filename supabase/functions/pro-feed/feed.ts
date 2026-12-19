// The pro events feed: one run (docs/design/pro-events.md). Pure: the database, fetch and the
// keys are handed in by index.ts, so this runs and is tested in Node (npm run test:edge).
//
// A run is told nothing. It asks the database what is due (tdc_pro_next), which answers for
// every tour together and never more than once an hour (UV, 18 Dec: "One call an hour or less
// for all"), and makes that one call:
//   events   the tour's event list: the event on today becomes the one followed (or none changes)
//   matches  the followed event's matches: its bracket worked out (snooker.ts) and made so. The
//            free key reads from yesterday on, so the matches the site already holds (known,
//            from tdc_pro_next) are kept, and what the source lists is laid over them
// A failure is kept on the tour for the owner's page and logged; the next hour tries again.

import { drawOf, eventOn, type ApiEvent, type ApiMatch } from './snooker.ts';

export const LOG = '[pro-feed]';
export const SNOOKER_API = 'https://api.snookerapi.net/v1';

type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
export type Deps = {
	rpc: Rpc;
	fetch: typeof fetch;
	keys: { snooker?: string };
	today: () => string;   // YYYY-MM-DD, UTC
	log: (...args: unknown[]) => void;
};
type Next = { tour: string; read: 'events' | 'matches'; event: ApiEvent | null; known?: ApiMatch[] };

async function call(d: Deps, fn: string, args?: Record<string, unknown>) {
	const { data, error } = await d.rpc(fn, args);
	if (error) throw new Error(fn + ': ' + error.message);
	return data;
}

async function snooker(d: Deps, path: string) {
	if (!d.keys.snooker) throw new Error('the SnookerAPI key is not set (SNOOKER_API_KEY)');
	const res = await d.fetch(SNOOKER_API + path, { headers: { Authorization: 'Bearer ' + d.keys.snooker, Accept: 'application/json' } });
	const text = await res.text();
	if (!res.ok) throw new Error('SnookerAPI answered ' + res.status + ' to ' + path + ': ' + text.slice(0, 200));
	try { return JSON.parse(text); } catch { throw new Error('SnookerAPI answered ' + path + ' with something not JSON'); }
}

// What the site holds, with what the source lists now laid over it, match by match
export function withKnown(known: ApiMatch[], listed: ApiMatch[]): ApiMatch[] {
	const ids = new Set(listed.map((m) => m.id));
	return [...known.filter((m) => !ids.has(m.id)), ...listed];
}

export async function run(d: Deps): Promise<Record<string, unknown>> {
	const next = await call(d, 'tdc_pro_next') as Next | null;
	if (!next) return { done: 'nothing due' };
	try {
		if (next.tour !== 'snooker') throw new Error('the ' + next.tour + ' feed is not built yet');
		if (next.read === 'events') {
			// Newest first: the events on now are among the latest to start
			const list = await snooker(d, '/events?per_page=40');
			const on = eventOn((list?.data ?? []) as ApiEvent[], d.today());
			await call(d, 'tdc_pro_events_read', { p_tour: 'snooker', p_event: on });
			return { tour: 'snooker', read: 'events', following: on?.name ?? null };
		}
		if (!next.event?.id) throw new Error('no event is followed');
		const page = await snooker(d, '/matches?event_id=' + encodeURIComponent(next.event.id) + '&per_page=200');
		const draw = drawOf(withKnown(next.known ?? [], (page?.data ?? []) as ApiMatch[]));
		if (!draw) return { tour: 'snooker', read: 'matches', event: next.event.name, note: 'no main-draw match listed yet' };
		const applied = await call(d, 'tdc_pro_apply_snooker', { p_draw: draw });
		return { tour: 'snooker', read: 'matches', event: next.event.name, applied };
	} catch (e) {
		const why = e instanceof Error ? e.message : String(e);
		d.log(LOG, next.tour, why);
		await d.rpc('tdc_pro_failed', { p_tour: next.tour, p_failure: why });
		return { tour: next.tour, failed: why };
	}
}

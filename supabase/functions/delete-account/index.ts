// delete-account (B9, 1 Jan 2027; docs/systems/foundations.md, "Deleting your account").
// Sends the two emails of an account's deletion and removes its pictures, which the database
// can't: storage.objects refuses a delete in SQL (protect_objects_delete), so the files go
// through the Storage API.
//
// Deploy from the repo root:  npx supabase functions deploy delete-account --use-api --no-verify-jwt
// Secrets live in Supabase (Edge Functions → Secrets), never in the repo:
//   RESEND_API_KEY   the same key send-shop-emails uses (required)
//
// Set off by the database (private.tdc_account_deletion_kick: after a request, and by the
// hourly job once a deletion is done), with no login: it needs none, because it is told
// nothing. Whoever calls it, it asks the database what is waiting
// (tdc_account_deletion_work, claimed so two calls never send twice), does that, and says so
// (tdc_account_deletion_mark). A removal or a send that fails is tried again at the next call.
//
// Each send carries the row's id and kind as Resend's Idempotency-Key, so a retry after a
// send that did go through is dropped by Resend instead of sent twice.

import { createClient } from 'npm:@supabase/supabase-js@2.117.1';
import { buildEmail, type Kind } from './email.ts';

const LOG = '[delete-account]';
// Account emails come from no-reply@ (foundations.md, "Account emails"); replies go to a real inbox
const FROM     = 'The Dive Club <no-reply@thediveclub.org>';
const REPLY_TO = 'admin@thediveclub.org';
const SITE     = 'https://thediveclub.org';

const env = {
	SUPABASE_URL:              Deno.env.get('SUPABASE_URL'),
	SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
	RESEND_API_KEY:            Deno.env.get('RESEND_API_KEY'),
};
const missingSettings = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
if (missingSettings.length) console.error(LOG, 'Missing settings:', missingSettings.join(', '));

const reply = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Work {
	id: string;
	kind: Kind;
	to_email: string | null;
	due_at: string;
	files: string[];        // 'bucket/path'
}

async function send(row: Work): Promise<string | null> {
	let built;
	try { built = buildEmail(row.kind, row.due_at, SITE); }
	catch (err) { return 'Could not build the email: ' + String(err); }
	try {
		const res = await fetch('https://api.resend.com/emails', {
			method: 'POST',
			headers: {
				'Authorization': 'Bearer ' + env.RESEND_API_KEY,
				'Content-Type': 'application/json',
				'Idempotency-Key': row.id + ':' + row.kind,
			},
			body: JSON.stringify({ from: FROM, to: [row.to_email], reply_to: REPLY_TO, subject: built.subject, html: built.html, text: built.text }),
		});
		if (res.ok) return null;
		const body = await res.json().catch(() => ({}));
		return `Resend ${res.status}: ${body?.message ?? body?.name ?? 'no reason given'}`;
	} catch (err) {
		return 'Could not reach Resend: ' + String(err);
	}
}

Deno.serve(async (req) => {
	if (req.method !== 'POST') return reply(405, { error: 'TDC (Error): use POST.' });
	if (missingSettings.length) return reply(500, { error: 'TDC (Error): server is missing settings: ' + missingSettings.join(', ') });
	try {
		const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!);
		const { data, error } = await admin.rpc('tdc_account_deletion_work', { p_limit: 10 });
		if (error) {
			console.error(LOG, 'Could not read the work:', error);
			return reply(500, { error: 'TDC (Error): ' + error.message });
		}
		const rows = (data ?? []) as Work[];
		let sent = 0, removed = 0;
		for (const row of rows) {
			const problems: string[] = [];
			// The pictures first, so the last email goes once nothing of theirs is left
			const gone: string[] = [];
			const byBucket = new Map<string, string[]>();
			for (const f of row.files ?? []) {
				const at = f.indexOf('/');
				if (at < 1) { problems.push('A file with no bucket: ' + f); continue; }
				const bucket = f.slice(0, at);
				byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), f.slice(at + 1)]);
			}
			for (const [bucket, paths] of byBucket) {
				const { error: rmError } = await admin.storage.from(bucket).remove(paths);
				if (rmError) problems.push(`Could not remove ${paths.length} file(s) from ${bucket}: ${rmError.message}`);
				else gone.push(...paths.map((p) => bucket + '/' + p));
			}
			removed += gone.length;
			let mailed: Kind | null = null;
			if (row.to_email) {
				const failed = await send(row);
				if (failed) problems.push(failed);
				else { mailed = row.kind; sent += 1; }
			}
			const problem = problems.length ? problems.join(' · ').slice(0, 500) : null;
			if (problem) console.error(LOG, `Deletion ${row.id}:`, problem);
			const { error: markError } = await admin.rpc('tdc_account_deletion_mark', {
				p_id: row.id, p_sent: mailed, p_removed: gone, p_error: problem,
			});
			// Unmarked, the row is claimed again after 10 minutes; the idempotency key stops a
			// second copy of an email that went, and removing a file already gone is no error
			if (markError) console.error(LOG, `Could not mark deletion ${row.id}:`, markError);
		}
		console.log(LOG, `Sent ${sent} email(s) and removed ${removed} file(s) for ${rows.length} deletion(s).`);
		return reply(200, { sent, removed, claimed: rows.length });
	} catch (err) {
		console.error(LOG, 'Unexpected error:', err);
		return reply(500, { error: 'TDC (Error): ' + String(err) });
	}
});

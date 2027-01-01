// delete-account's two emails (B9, 1 Jan 2027): the request's ("your account will be deleted on
// <date>; sign in to cancel") and the deletion's ("it is done").
//
// Pure: no Deno or network here, only data in and { subject, html, text } out, so the tests
// (email.test.ts, npm run test:edge) read the real thing. The look is the shop's receipts'
// (send-shop-emails/email.ts): the site's dark theme written inline, in tables, as email
// clients need.

export type Kind = 'asked' | 'done';

export interface Built {
	subject: string;
	html: string;
	text: string;
}

const TZ = 'Africa/Johannesburg';
const C = {
	page:  '#181818',
	card:  '#202020',
	text:  '#f4e8d2',
	muted: '#9a9a9a',
	line:  '#333333',
	green: '#61ffad',
	inset: '#1a1a1a',
};
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const COMPANY = {
	name:    'The Dive Club (Pty) Ltd',
	reg:     '2025/917817/07',
	address: 'C5, The Gantry, Lonehill, Fourways, 2191',
	email:   'admin@thediveclub.org',
};

// 31 Jan 2027, at the club
export function day(iso: string): string {
	return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

interface Parts {
	subject: string;
	heading: string;
	lines: string[];          // paragraphs, plain words
	note: string[];           // the inset box: first line bold
	button?: { label: string; path: string };
}

function build(site: string, p: Parts): Built {
	const url = (path: string) => site.replace(/\/$/, '') + path;
	const paras = p.lines.map((l) => `<tr><td style="padding:0 0 14px 0; font-size:15px; line-height:1.55; color:${C.text};">${l}</td></tr>`).join('');
	const button = p.button ? `
						<tr><td style="padding:12px 0 0 0;">
							<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
								<td bgcolor="${C.green}" style="border-radius:999px; background-color:${C.green};">
									<a href="${url(p.button.path)}" target="_blank" style="display:inline-block; padding:15px 28px; font-family:${FONT}; font-size:16px; font-weight:700; line-height:1; color:${C.card}; text-decoration:none; border-radius:999px;">${p.button.label}</a>
								</td>
							</tr></table>
						</td></tr>` : '';
	const html = `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<meta name="x-apple-disable-message-reformatting">
	<meta name="color-scheme" content="dark">
	<meta name="supported-color-schemes" content="dark">
	<title>${p.subject}</title>
	<style>
		@media (max-width: 600px) { .content { padding-left: 22px !important; padding-right: 22px !important; } }
	</style>
</head>
<body style="margin:0; padding:0; background-color:${C.page};">
	<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${C.page};">
		<tr><td align="center" style="padding:24px 12px;">
			<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
				<tr><td align="center" style="padding:0 0 16px 0;">
					<a href="${url('/')}" target="_blank"><img src="${url('/resources/branding/email-wordmark.png')}" width="180" alt="The Dive Club" style="display:block; width:180px; max-width:60%; height:auto; border:0; color:${C.text}; font-family:${FONT}; font-size:20px;"></a>
				</td></tr>
				<tr><td class="content" style="background-color:${C.card}; border:1px solid ${C.line}; border-radius:20px; padding:36px 44px; font-family:${FONT}; color:${C.text};">
					<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
						<tr><td style="padding:0 0 6px 0; font-size:12px; letter-spacing:1px; text-transform:uppercase; color:${C.muted};">Your account</td></tr>
						<tr><td style="padding:0 0 22px 0; font-size:28px; line-height:1.25; font-weight:700; color:${C.text};">${p.heading}</td></tr>
						${paras}
						<tr><td style="padding:8px 0 0 0;">
							<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
								<td style="padding:16px 18px; background-color:${C.inset}; border:1px solid ${C.line}; border-radius:16px; font-size:14px; line-height:1.55; color:${C.text};">
									<strong>${p.note[0]}</strong>${p.note.slice(1).map((n) => `<br><span style="color:${C.muted};">${n}</span>`).join('')}
								</td>
							</tr></table>
						</td></tr>
						${button}
					</table>
				</td></tr>
				<tr><td align="center" style="padding:22px 16px 0 16px; font-family:${FONT}; font-size:12px; line-height:1.7; color:${C.muted};">
					${COMPANY.name} &middot; Reg. ${COMPANY.reg}<br>
					${COMPANY.address}<br>
					<a href="mailto:${COMPANY.email}" style="color:${C.muted};">${COMPANY.email}</a> &middot;
					<a href="${url('/privacypolicy.html')}" target="_blank" style="color:${C.muted};">Privacy</a>
				</td></tr>
			</table>
		</td></tr>
	</table>
</body>
</html>`;
	const text = [p.heading, '', ...p.lines, '', ...p.note, ...(p.button ? ['', p.button.label + ': ' + url(p.button.path)] : []),
		'', COMPANY.name + ' · ' + COMPANY.email].join('\n');
	return { subject: p.subject, html, text };
}

// kind: which email; due: when the account goes (asked) or went (done)
export function buildEmail(kind: Kind, due: string, site: string): Built {
	const on = day(due);
	if (kind === 'asked') {
		return build(site, {
			subject: 'Your account will be deleted on ' + on,
			heading: 'Your account will be deleted on ' + on,
			lines: [
				'You asked to delete your Dive Club account, so you were signed out everywhere.',
				'On ' + on + ' your login and everything personal go for good: your picture, your email and password, your ID, your follows and notifications, and any credits you still have.',
				'Your matches stay, because they are your opponents\u2019 results too. Your name stays in those match histories, as a walk-in\u2019s does, until you ask us to remove it.',
			],
			note: ['Changed your mind? Sign in before ' + on + '.', 'Signing in cancels the deletion, and everything stays as it was.', 'Not you? Sign in and change your password.'],
			button: { label: 'Sign in to keep it', path: '/accounts/' },
		});
	}
	if (kind === 'done') {
		return build(site, {
			subject: 'Your account has been deleted',
			heading: 'Your account has been deleted',
			lines: [
				'Your Dive Club account was deleted on ' + on + ', as you asked. Your login and everything personal are gone.',
				'Your matches stay in other players\u2019 histories, under your name. To have the name removed as well, email ' + COMPANY.email + '.',
			],
			note: ['Our backups keep a copy for 7 days, then it is gone from them too.', 'You can sign up again any time: a new account starts clean.'],
		});
	}
	throw new Error('TDC (Error): unknown email kind "' + kind + '".');
}

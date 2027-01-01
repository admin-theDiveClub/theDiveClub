// delete-account's two emails. npm run test:edge

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEmail, day } from './email.ts';

const SITE = 'https://thediveclub.org';

test('the date is the club\'s', () => {
	assert.equal(day('2027-01-30T23:30:00Z'), '31 Jan 2027');
});

test('asked: the date, and signing in cancels it', () => {
	const e = buildEmail('asked', '2027-01-31T08:00:00Z', SITE);
	assert.equal(e.subject, 'Your account will be deleted on 31 Jan 2027');
	assert.match(e.text, /Sign in before 31 Jan 2027/);
	assert.match(e.text, /Signing in cancels the deletion/);
	assert.match(e.html, /href="https:\/\/thediveclub\.org\/accounts\/"/);
});

test('done: gone, the backups\' 7 days, and no button', () => {
	const e = buildEmail('done', '2027-01-31T08:00:00Z', SITE);
	assert.equal(e.subject, 'Your account has been deleted');
	assert.match(e.text, /7 days/);
	assert.doesNotMatch(e.html, /border-radius:999px; background-color/);
});

test('an unknown kind is refused', () => {
	assert.throws(() => buildEmail('other' as never, '2027-01-31T08:00:00Z', SITE), /unknown email kind/);
});

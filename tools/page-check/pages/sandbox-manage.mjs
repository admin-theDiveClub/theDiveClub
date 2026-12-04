// /sandbox/manage/, the Manage sandbox: its sport icons, then the pool table
// tapped into its banner. Its styles are the shared parts' (parts.css) since
// 4 Dec, its script its own (sandbox-manage.js): proves the move left it as it
// was. Signed out; the page only shows.

export default {
	path: '/sandbox/manage/',
	as: ['signed-out'],
	ready: '!!document.querySelector(".mg-sport")',
	steps: [
		{ name: 'the icons', wait: 600, shot: true },
		{ name: 'tap the pool table', click: '.mg-sport', wait: 1200 },
		{ name: 'its banner', expect: '.mg-sport.is-banner .mg-details', shot: true }
	]
};

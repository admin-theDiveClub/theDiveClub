// /sandbox/, the new design as it stands, drawn by the create sandbox's own
// script over a copy of its boxes: proves a change to the shared parts left it
// as it was. Signed out; the page only shows.

export default {
	path: '/sandbox/',
	as: ['signed-out'],
	ready: 'document.querySelector(".mg-sport")?.getAttribute("aria-pressed") === "true"',
	steps: [
		{ name: 'banner open', expect: '.mg-details .mg-event', wait: 900, shot: true }
	]
};

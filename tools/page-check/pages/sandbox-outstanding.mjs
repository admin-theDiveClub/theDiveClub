// /sandbox/outstanding/, every element set not yet in the new design, as each
// looks today. Loads the shared parts' styles (parts.css) since 4 Dec for its
// placeholder icons (.mg-ring): proves the move left it as it was. The whole
// page in one screenshot; signed out.

export default {
	path: '/sandbox/outstanding/',
	// The page shows the shop's error line as one of its sets, on purpose
	// (_includes/outstanding/shared.html: a cart that could not change)
	allow: ['could not change your cart'],
	as: ['signed-out'],
	steps: [
		{ name: 'the whole page', wait: 1500, shot: 'full' }
	]
};

// An event an import split in two (a CueScore team round robin and its Round 1): the arrows
// either side of the banner, and the Round 1's groups drawn by their teams' names. CS=<id> is
// the event to open (the team round robin, or its Round 1), on the local copy. No writes.
import { squaresStep } from './competition-table.mjs';

export default {
	path: () => {
		if (!process.env.CS) throw new Error('set CS to the id of an event an import split');
		return '/competition/?c=' + process.env.CS;
	},
	db: 'local',
	as: ['player', 'signed-out'],
	ready: '!!document.querySelector("#mg-sport-step .mg-split-arrow")',
	steps: () => [
		{ name: 'the banner and its arrow', wait: 1200, shot: true },
		squaresStep,
		{ name: 'the whole page', shot: 'full' }
	]
};

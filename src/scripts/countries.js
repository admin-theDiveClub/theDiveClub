// The countries a player may give as their nationality (UV, 12 Dec), and how one is
// searched for by name: TDCCountries. The standard list (ISO 3166), the United Kingdom
// one country (UV), plus Kosovo; less the places with no nationality of their own
// (Réunion is French) and those where nobody lives. The database checks
// only that it is two letters (tbl_players.nationality).
const TDCCountries = (() => {
	'use strict';
	const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BR BS BT BW BY BZ '
		+ 'CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR '
		+ 'GA GB GD GE GG GH GI GL GM GN GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP '
		+ 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MR MS MT MU MV MW MX MY MZ '
		+ 'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RO RS RU RW '
		+ 'SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ '
		+ 'UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE ZA ZM ZW';
	// What else people type
	const ALSO = { ZA: 'sa rsa', GB: 'uk england scotland wales northern ireland britain', US: 'usa america', AE: 'uae', NL: 'holland', CZ: 'czech republic', SZ: 'swaziland', CD: 'drc' };
	const names = new Intl.DisplayNames(['en'], { type: 'region' });
	const name = (code) => names.of(code);
	let list = null;
	const all = () => list || (list = CODES.split(' ').map((code) => ({ code, name: name(code) })).sort((a, b) => a.name.localeCompare(b.name)));
	// Accents do not matter (Cote d'Ivoire)
	const plain = (words) => words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'').toLowerCase();
	function find(term) {
		const t = plain(term.trim());
		const rank = (c) => {
			const n = plain(c.name), also = ' ' + (ALSO[c.code] || '') + ' ';
			if (c.code.toLowerCase() === t || also.includes(' ' + t + ' ')) return 0;
			return n.startsWith(t) || also.includes(' ' + t) ? 1 : n.includes(' ' + t) ? 2 : n.includes(t) ? 3 : 4;
		};
		const found = all().map((c) => [rank(c), c]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
		return found.length ? found : TDCParts.matching(all(), t, (c) => [plain(c.name)]);   // misspelt: the near ones
	}
	return { name, find };
})();

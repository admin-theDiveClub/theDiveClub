// The countries a player may give as their nationality (UV, 12 Dec), and how one is
// searched for by name: TDCCountries. The standard list (ISO 3166), the United Kingdom
// one country (UV), plus Kosovo; less the places with no nationality of their own
// (Réunion is French) and those where nobody lives. The database checks
// only that it is two letters (tbl_players.nationality). Each two letters with the
// standard's number after them, which the map's borders know it by (world-map.js);
// 000 for Kosovo, which has none.
const TDCCountries = (() => {
	'use strict';
	const CODES = 'AD020 AE784 AF004 AG028 AI660 AL008 AM051 AO024 AR032 AS016 AT040 AU036 AW533 AX248 AZ031 BA070 BB052 BD050 BE056 BF854 BG100 BH048 BI108 BJ204 '
		+ 'BL652 BM060 BN096 BO068 BR076 BS044 BT064 BW072 BY112 BZ084 CA124 CD180 CF140 CG178 CH756 CI384 CK184 CL152 CM120 CN156 CO170 CR188 CU192 CV132 '
		+ 'CW531 CY196 CZ203 DE276 DJ262 DK208 DM212 DO214 DZ012 EC218 EE233 EG818 EH732 ER232 ES724 ET231 FI246 FJ242 FK238 FM583 FO234 FR250 GA266 GB826 '
		+ 'GD308 GE268 GG831 GH288 GI292 GL304 GM270 GN324 GQ226 GR300 GT320 GU316 GW624 GY328 HK344 HN340 HR191 HT332 HU348 ID360 IE372 IL376 IM833 IN356 '
		+ 'IQ368 IR364 IS352 IT380 JE832 JM388 JO400 JP392 KE404 KG417 KH116 KI296 KM174 KN659 KP408 KR410 KW414 KY136 KZ398 LA418 LB422 LC662 LI438 LK144 '
		+ 'LR430 LS426 LT440 LU442 LV428 LY434 MA504 MC492 MD498 ME499 MF663 MG450 MH584 MK807 ML466 MM104 MN496 MO446 MP580 MR478 MS500 MT470 MU480 MV462 '
		+ 'MW454 MX484 MY458 MZ508 NA516 NC540 NE562 NF574 NG566 NI558 NL528 NO578 NP524 NR520 NU570 NZ554 OM512 PA591 PE604 PF258 PG598 PH608 PK586 PL616 '
		+ 'PM666 PN612 PR630 PS275 PT620 PW585 PY600 QA634 RO642 RS688 RU643 RW646 SA682 SB090 SC690 SD729 SE752 SG702 SH654 SI705 SK703 SL694 SM674 SN686 '
		+ 'SO706 SR740 SS728 ST678 SV222 SX534 SY760 SZ748 TC796 TD148 TG768 TH764 TJ762 TL626 TM795 TN788 TO776 TR792 TT780 TV798 TW158 TZ834 UA804 UG800 '
		+ 'US840 UY858 UZ860 VA336 VC670 VE862 VG092 VI850 VN704 VU548 WF876 WS882 XK983 YE887 ZA710 ZM894 ZW716';
	// What else people type
	const ALSO = { ZA: 'sa rsa', GB: 'uk england scotland wales northern ireland britain', US: 'usa america', AE: 'uae', NL: 'holland', CZ: 'czech republic', SZ: 'swaziland', CD: 'drc' };
	const names = new Intl.DisplayNames(['en'], { type: 'region' });
	const name = (code) => names.of(code);
	const number = (code) => (CODES.match(new RegExp('\\b' + code + '(\\d{3})')) || [])[1];
	let list = null;
	const all = () => list || (list = CODES.split(' ').map((c) => c.slice(0, 2)).map((code) => ({ code, name: name(code) })).sort((a, b) => a.name.localeCompare(b.name)));
	// Accents do not matter (Cote d'Ivoire)
	const plain = (words) => words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'').toLowerCase();
	function find(term) {
		const t = plain(term.trim());
		const rank = (c) => {
			const n = plain(c.name), also = ' ' + (ALSO[c.code] || '') + ' ';
			if (c.code.toLowerCase() === t || also.includes(' ' + t + ' ')) return 0;
			return n.startsWith(t) || also.includes(' ' + t) ? 1 : n.includes(' ' + t) ? 2 : n.includes(t) ? 3 : 4;
		};
		return all().map((c) => [rank(c), c]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
	}
	return { name, number, find };
})();

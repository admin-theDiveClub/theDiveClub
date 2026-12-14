// The database inside this browser, for a demo (docs/design/demo-in-the-phone.md):
// PGlite, the database's own engine, with the site's tables and functions in it
// (resources/demo/site.txt, made from the migrations by tools/demo-db/make.mjs)
// and nobody's rows. A module, fetched by demo.js when a demo is wanted and not
// before: about 5 MB the first time, which the browser keeps.
//
//   open()                  → an engine with the site in it, ready for one demo:
//     .begin(me, people, venues, copy)   whose demo it is, the real people in it
//                             and the site's venues; or copy, a real event with all
//                             of those in it (public.tdc_demo_copy), and people since
//     .add(person)            one more of them
//     .ask({ n, fn, args })   an answer, { data, wrote } or { error } (tdc_demo_ask)
//     .close()
const VENDOR = '/scripts/vendor/pglite/', ENGINE = '?v=0.3.16';   // the package's version, as package.json has it
const VERSION = new URL(import.meta.url).search;   // the site's build, as demo.js asked for this file

async function file(path) {
	const res = await fetch(path);
	if (!res.ok) throw new Error(path + ' answered ' + res.status + '.');
	return res;
}

export async function open() {
	const [lib, wasmModule, fsBundle, site] = await Promise.all([
		import(VENDOR + 'index.js' + ENGINE),
		file(VENDOR + 'pglite.wasm' + ENGINE).then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
		file(VENDOR + 'pglite.data.txt' + ENGINE).then((r) => r.blob()),
		file('/resources/demo/site.txt' + VERSION).then((r) => r.text())
	]);
	const db = await lib.PGlite.create({ wasmModule, fsBundle });
	await db.exec(site);
	const add = (person) => db.query('select public.tdc_demo_add($1)', [JSON.stringify(person)]);
	return {
		add,
		async begin(me, people, venues, copy) {
			if (copy) await db.query('select public.tdc_demo_load($1)', [JSON.stringify(copy)]);
			for (const p of [me, ...people]) await add(p);
			if (!copy) await db.query('select public.tdc_demo_venues($1, $2)', [JSON.stringify(venues), me.user_id]);
			await db.query("select set_config('request.jwt.claims', $1, false), set_config('role', 'authenticated', false)", [JSON.stringify({ sub: me.user_id, role: 'authenticated' })]);
		},
		async ask(what) {
			const { rows } = await db.query('select public.tdc_demo_ask($1) as answer', [JSON.stringify(what)]);
			return rows[0].answer;
		},
		close: () => db.close()
	};
}

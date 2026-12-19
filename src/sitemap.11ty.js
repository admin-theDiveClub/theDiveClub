// /sitemap.xml (STATUS C4, 19 Dec): the public pages, for search engines. The list is
// _data/features.js's pages, which /llms.txt reads too. A league's, tournament's or
// club's own page has an id after ? and is not listed yet.
module.exports = class {
	data() {
		return { permalink: '/sitemap.xml', eleventyExcludeFromCollections: true };
	}
	render({ features }) {
		const urls = features.pages.map((p) => '\t<url><loc>https://thediveclub.org' + p.url + '</loc></url>');
		return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n';
	}
};

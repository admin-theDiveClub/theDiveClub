// /llms.txt (UV, 19 Dec): the platform for an AI, in the plain form llmstxt.org describes:
// a title, a summary, then every feature line by line and the public pages. Read from
// _data/features.js, the same words as /features/, so an AI and a person read one list.
module.exports = class {
	data() {
		return { permalink: '/llms.txt', eleventyExcludeFromCollections: true };
	}
	render({ features: f }) {
		const out = ['# The Dive Club', '', '> ' + f.plain(f.summary), ''];
		f.intro.forEach((p) => out.push(f.plain(p), ''));
		out.push('The same list as a page: https://thediveclub.org/features/', '');
		f.sections.forEach((s) => {
			out.push('## ' + s.title, '');
			s.clauses.forEach((c) => out.push('- ' + c.h + ': ' + f.plain(c.p)));
			out.push('');
		});
		out.push('## Pages', '');
		f.pages.forEach((p) => out.push('- [' + p.name + '](https://thediveclub.org' + p.url + '): ' + p.about));
		out.push('', 'Every line above was checked against the platform\'s code. Last updated ' + f.updated + '.');
		return out.join('\n') + '\n';
	}
};

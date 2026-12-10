// The load hook for ts-as-esm.mjs: a .ts file under supabase/functions/ is a TypeScript module.
export async function load(url, context, nextLoad) {
	if (url.startsWith('file:') && url.endsWith('.ts') && url.includes('/supabase/functions/')) {
		return nextLoad(url, { ...context, format: 'module-typescript' });
	}
	return nextLoad(url, context);
}

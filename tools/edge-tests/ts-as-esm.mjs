// Runs the edge functions' pure .ts files in Node as ES modules (Payments Stage 1, 10 Dec).
// The repo's package.json says "commonjs", so Node would read supabase/functions/**/*.ts as
// CommonJS and fail on `import`. This hook says they are TypeScript modules; Node 22.18 strips
// the types itself. Used by `npm run test:edge`:
//   node --import ./tools/edge-tests/ts-as-esm.mjs --test "supabase/functions/**/*.test.ts"
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);

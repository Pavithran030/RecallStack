import { builtinModules } from 'node:module';
import { defineConfig } from 'tsup';

const nodeBuiltins = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

export default defineConfig({
  entry: {
    index: 'src/vercel.ts',
  },
  outDir: 'dist',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  splitting: false,
  sourcemap: true,
  clean: true,
  noExternal: [/.*/],
  external: nodeBuiltins,
  banner: {
    js: "import { createRequire as __tsupCreateRequire } from 'node:module'; const require = __tsupCreateRequire(import.meta.url);",
  },
  outExtension: () => ({ js: '.mjs' }),
});

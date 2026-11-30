import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/vercel.ts',
  },
  outDir: '../../api',
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  splitting: false,
  sourcemap: true,
  clean: true,
  noExternal: ['@recallstack/db', '@recallstack/shared'],
  outExtension: () => ({ js: '.mjs' }),
});

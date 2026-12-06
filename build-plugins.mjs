import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['06-Resources/scripts/src/plugins/homepulse-loey-enhancer.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2020',
  outfile: '.obsidian/plugins/homepulse-loey-enhancer/main.js',
  external: ['obsidian', 'electron'],
  logLevel: 'info',
});

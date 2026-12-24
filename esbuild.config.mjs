import { builtinModules } from 'node:module';
import process from 'node:process';
import esbuild from 'esbuild';

const banner = `/*
Collate (bigao) — an Obsidian split-view proofreading plugin.
THIS IS A GENERATED FILE. Edit src/ instead.
Icon: Phosphor "columns" — MIT, (c) 2015-present Phosphor
Based on: obsidian-file-diff by Till Friebe — MIT, (c) 2022 Till Friebe
*/`;

const production = process.argv[2] === 'production';
const context = await esbuild.context({
	banner: { js: banner },
	entryPoints: ['src/main.ts'],
	bundle: true,
	external: ['obsidian', 'electron', ...builtinModules],
	format: 'cjs',
	target: 'es2022',
	logLevel: 'info',
	sourcemap: production ? false : 'inline',
	treeShaking: true,
	outfile: 'dist/main.js',
	minify: production,
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}

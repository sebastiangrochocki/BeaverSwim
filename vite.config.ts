import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// One self-contained HTML file: it also runs by double-clicking it.
export default defineConfig({ base: './', plugins: [viteSingleFile()], assetsInclude: ['**/*.glb'], build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 9000 } });

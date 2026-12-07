import { defineConfig } from 'vite';

// `vite build`                  -> dist/          (CrazyGames: everything bundled)
// `vite build --mode artifact`  -> dist-artifact/ (three.js left as a bare import,
//                                   resolved by an import map to the jsDelivr CDN;
//                                   see scripts/build-artifact.mjs)
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __ARTIFACT__: JSON.stringify(mode === 'artifact') },
  build: {
    outDir: mode === 'artifact' ? 'dist-artifact' : 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    target: 'es2020',
    sourcemap: false,
    rollupOptions: mode === 'artifact' ? { external: [/^three($|\/)/] } : {},
  },
  server: { host: true, port: 5173 },
}));

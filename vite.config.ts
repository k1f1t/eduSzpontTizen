import { defineConfig } from 'vite';
import legacy from '@vitejs/plugin-legacy';
import { handleProxyHttp } from './server/proxy.mjs';

export default defineConfig({
  base: './',
  plugins: [
    legacy({
      targets: ['chrome >= 63'],
      additionalLegacyPolyfills: ['regenerator-runtime/runtime'],
      // Na Tizen TV (.wgt) aplikacja działa przez file:// — bez renderModernChunks=false
      // WebEngine potrafi wykonać zarówno bundel modern, jak i legacy SystemJS (podwójny start aplikacji).
      renderModernChunks: false,
    }),
    {
      name: 'tizen-strip-crossorigin',
      enforce: 'post',
      transformIndexHtml(html) {
        return html.replace(/<script([^>]*)\scrossorigin(?:="[^"]*")?/g, '<script$1');
      },
    },
    {
      name: 'edu-szpont-dev-proxy',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          handleProxyHttp(req, res).then((handled) => {
            if (!handled) next();
          }).catch(next);
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});

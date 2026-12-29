// Serves the built files in `dist/` to a client on this machine. See the README.
import { defineConfig } from 'vite';

export default defineConfig({
  // A missing file must be a 404, not a page.
  appType: 'mpa',
  preview: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    // A page from another address loads these files into textures, which needs their permission.
    cors: { origin: '*' },
  },
});

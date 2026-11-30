import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  cacheDir: path.join(root, 'node_modules', '.vite', 'dapp'),
  plugins: [react()],
  envDir: root,
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'ethers', test: /node_modules[\\/]ethers[\\/]/ },
            { name: 'tronweb', test: /node_modules[\\/]tronweb[\\/]/ },
          ],
        },
      },
    },
  },
  server: { strictPort: true, fs: { allow: [root] } },
});

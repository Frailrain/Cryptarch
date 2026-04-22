import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
                            root: 'src',
                            publicDir: '../public',
                              build: {
                                outDir: '../dist',
                                emptyOutDir: true,
                                rollupOptions: {
                                  input: {
                                    background: resolve(__dirname, 'src/background/index.html'),
                            overlay: resolve(__dirname, 'src/overlay/index.html'),
                            settings: resolve(__dirname, 'src/settings/index.html'),
                            'auth-callback': resolve(__dirname, 'src/auth-callback/index.html'),
                                  },
                                },
                              },
                              resolve: {
                                alias: {
                                  '@': resolve(__dirname, 'src'),
                                },
                              },
});

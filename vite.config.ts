import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  // GitHub Pages serves this project below /2d-kauai/. Keep local development
  // at the root so the existing localhost URL continues to work.
  base: command === 'build' ? '/2d-kauai/' : '/',
}));

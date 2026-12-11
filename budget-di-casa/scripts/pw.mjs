/* Carica Playwright (installato a parte, non è una dipendenza dell'app). */
import { createRequire } from 'node:module';

export function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch (e) {
    throw new Error('Playwright non trovato. Installa Playwright (npm i -g playwright) o imposta NODE_PATH.');
  }
}

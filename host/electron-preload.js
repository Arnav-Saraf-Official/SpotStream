/**
 * SpotStream Electron Preload
 *
 * Uses CommonJS — Electron preload scripts in sandboxed renderer
 * cannot use ESM import statements.
 */

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('spotstream', {
  platform: process.platform,
  isElectron: true,
});

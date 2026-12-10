
import { App } from './classes/App.js';

document.addEventListener('DOMContentLoaded', async () => {
  const app = new App({ settings: { 
    nosse: false, 
    nocompress: false, 
    noticks: false
  } });
  await app.start();
  document.app = app;
  document.getElementById('showmenu').addEventListener('click', () => app.toggleMenu());
});


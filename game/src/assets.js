// Offline image preloader for 2.5D module sprites, altitude sky plates, and FX textures.

import { MODULE_CATALOG } from './modules.js';

export const BACKGROUND_PATHS = {
  city: './assets/backgrounds/city.webp',
  mountains: './assets/backgrounds/mountains.webp',
  stratosphere: './assets/backgrounds/stratosphere.webp',
  orbit: './assets/backgrounds/orbit.webp',
};

export const FX_PATHS = {
  cloud: './assets/sprites/fx/cloud.png',
  crack: './assets/sprites/fx/crack.png',
  dust: './assets/sprites/fx/dust.png',
  glow: './assets/sprites/fx/glow.png',
  impact: './assets/sprites/fx/impact.png',
  smoke: './assets/sprites/fx/smoke.png',
  spark: './assets/sprites/fx/spark.png',
  wind: './assets/sprites/fx/wind.png',
};

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function loadGameAssets() {
  const modules = {};
  const backgrounds = {};
  const fx = {};
  const jobs = [];

  for (const spec of Object.values(MODULE_CATALOG)) {
    jobs.push(loadImage(spec.sprite).then((img) => { modules[spec.id] = img; }));
  }
  for (const [key, src] of Object.entries(BACKGROUND_PATHS)) {
    jobs.push(loadImage(src).then((img) => { backgrounds[key] = img; }));
  }
  for (const [key, src] of Object.entries(FX_PATHS)) {
    jobs.push(loadImage(src).then((img) => { fx[key] = img; }));
  }

  await Promise.all(jobs);
  return { modules, backgrounds, fx };
}

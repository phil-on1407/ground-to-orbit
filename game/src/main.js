// Application entrypoint: loads offline sprites, binds input, runs 60 Hz fixed-step loop, and renders frames.

import { loadGameAssets } from './assets.js';
import { SoundEngine } from './audio.js';
import { FIXED_DT, MAX_FRAME_DT } from './config.js';
import { InputController } from './input.js';
import { GameRenderer } from './render.js';
import { applyShotIfRequested } from './shots.js';
import { GameWorld } from './world.js';

async function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const statusEl = document.getElementById('live-status');
  if (!canvas) return;

  const assets = await loadGameAssets();
  const sound = new SoundEngine();
  const world = new GameWorld(sound);
  const renderer = new GameRenderer(canvas, assets);

  const resizeCanvas = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.resize(window.innerWidth, window.innerHeight, dpr);
  };
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  const input = new InputController(canvas, {
    onPrimaryAction: () => world.triggerRelease(),
    onConfirm: () => {
      if (world.mode === 'title' || world.mode === 'gameover') {
        world.startGame();
      } else if (world.mode === 'paused') {
        world.togglePause();
      } else {
        world.triggerRelease();
      }
    },
    onRestart: () => {
      if (world.mode !== 'title') {
        world.startGame();
      }
    },
    onPauseToggle: () => world.togglePause(),
    onAutoPause: () => world.autoPause(),
    onMuteToggle: () => {
      const muted = sound.toggleMute();
      world.announce(muted ? 'Audio muted.' : 'Audio enabled.');
    },
  });

  const isShotMode = applyShotIfRequested(world);
  if (isShotMode) {
    renderer.render(world);
    window.__GROUND_TO_ORBIT_READY__ = true;
    return;
  }

  let accumulator = 0;
  let lastTimestamp = performance.now();
  let lastAnnounced = '';

  const frame = (now) => {
    const elapsed = Math.min(MAX_FRAME_DT, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    accumulator += elapsed;

    const moveAxis = input.getMoveAxis();
    const pointerWorldX = input.pointerActive ? renderer.screenToWorldX(input.pointerScreenX) : null;

    while (accumulator >= FIXED_DT) {
      world.step(FIXED_DT, moveAxis, pointerWorldX);
      accumulator -= FIXED_DT;
    }

    renderer.render(world);

    if (statusEl && world.statusMessage !== lastAnnounced) {
      lastAnnounced = world.statusMessage;
      statusEl.textContent = world.statusMessage;
    }

    requestAnimationFrame(frame);
  };

  window.__GROUND_TO_ORBIT_READY__ = true;
  requestAnimationFrame(frame);
}

bootstrap();

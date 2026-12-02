// High-contrast 2.5D Canvas renderer, altitude sky crossfades, visual drop guides, and arcade HUD.

import { SCORING, STABILITY, WORLD } from './config.js';
import { LANDMARKS, formatAltitude, getHighestClearedLandmark, getNextLandmark } from './landmarks.js';
import { getModuleSpec } from './modules.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, size, filled) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  const s = size * 0.52;
  ctx.moveTo(0, s * 0.72);
  ctx.bezierCurveTo(-s * 1.15, s * 0.05, -s * 1.12, -s * 0.92, 0, -s * 0.34);
  ctx.bezierCurveTo(s * 1.12, -s * 0.92, s * 1.15, s * 0.05, 0, s * 0.72);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = '#fb7185';
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffe4e6';
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.stroke();
  }
  ctx.restore();
}

export class GameRenderer {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.width = 1280;
    this.height = 720;
    this.ppu = 52;
    this.originX = 640;
    this.originY = 580;
  }

  resize(width, height, dpr = 1) {
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  computeTransform(world) {
    const visibleWorldH = 14.8;
    this.ppu = Math.min(this.height / visibleWorldH, this.width / 17.8);
    const shakeX = world.screenShake > 0 ? (Math.sin(world.time * 73) * world.screenShake * 18) : 0;
    const shakeY = world.screenShake > 0 ? (Math.cos(world.time * 61) * world.screenShake * 14) : 0;
    this.originX = this.width * 0.5 + shakeX;
    this.originY = this.height * 0.56 + world.cameraY * this.ppu + shakeY;
  }

  worldToScreen(wx, wy) {
    return {
      x: this.originX + wx * this.ppu,
      y: this.originY - wy * this.ppu,
    };
  }

  screenToWorldX(sx) {
    return (sx - this.originX) / this.ppu;
  }

  render(world) {
    const ctx = this.ctx;
    this.computeTransform(world);

    this.drawSkyAndAtmosphere(ctx, world);
    this.drawWindRibbons(ctx, world);
    this.drawGroundPad(ctx, world);
    this.drawTowerAndGuides(ctx, world);
    this.drawParticles(ctx, world);
    this.drawAltitudeRuler(ctx, world);
    this.drawArcadeHud(ctx, world);
    this.drawEventBanners(ctx, world);

    if (world.hitFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(239, 68, 68, ${world.hitFlash * 0.28})`;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    if (world.mode === 'title') {
      this.drawTitleOverlay(ctx, world);
    } else if (world.mode === 'paused') {
      this.drawPauseOverlay(ctx);
    } else if (world.mode === 'gameover') {
      this.drawGameOverOverlay(ctx, world);
    }
  }

  drawCoverImage(ctx, img, alpha, parallaxY = 0) {
    if (!img || alpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    const scale = Math.max(this.width / img.width, this.height / img.height) * 1.08;
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (this.width - dw) * 0.5;
    const dy = (this.height - dh) * 0.5 + clamp(parallaxY, -dh * 0.04, dh * 0.04);
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  drawSkyAndAtmosphere(ctx, world) {
    const alt = world.altitude;
    const bg = this.assets.backgrounds;

    // Fallback vertical sky gradient beneath background plates.
    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    if (alt < 12000) {
      grad.addColorStop(0, '#0f3668');
      grad.addColorStop(1, '#1e5b99');
    } else if (alt < 90000) {
      grad.addColorStop(0, '#060c22');
      grad.addColorStop(1, '#123060');
    } else {
      grad.addColorStop(0, '#020510');
      grad.addColorStop(1, '#081a3a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    const pOffset = (world.cameraY - WORLD.cameraLeadY) * 2.2;
    if (alt < 1600) {
      const t = clamp((alt - 500) / 1100, 0, 1);
      this.drawCoverImage(ctx, bg.city, 1 - t * 0.85, pOffset);
      this.drawCoverImage(ctx, bg.mountains, t, pOffset * 0.6);
    } else if (alt < 26000) {
      const t = clamp((alt - 4500) / 21500, 0, 1);
      this.drawCoverImage(ctx, bg.mountains, 1 - t, pOffset * 0.5);
      this.drawCoverImage(ctx, bg.stratosphere, t, pOffset * 0.35);
    } else if (alt < 120000) {
      const t = clamp((alt - 35000) / 85000, 0, 1);
      this.drawCoverImage(ctx, bg.stratosphere, 1 - t, pOffset * 0.25);
      this.drawCoverImage(ctx, bg.orbit, t, pOffset * 0.15);
    } else {
      this.drawCoverImage(ctx, bg.orbit, 1, pOffset * 0.1);
    }

    // Subtle dark atmospheric veil so foreground modules and HUD pop with high contrast.
    const veil = ctx.createLinearGradient(0, 0, 0, this.height);
    veil.addColorStop(0, 'rgba(5, 11, 24, 0.42)');
    veil.addColorStop(0.32, 'rgba(6, 14, 29, 0.14)');
    veil.addColorStop(1, 'rgba(5, 11, 24, 0.36)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, this.width, this.height);

    // Twinkling stars in upper stratosphere & orbit.
    const starAlpha = clamp((alt - 16000) / 48000, 0, 1);
    if (starAlpha > 0.02) {
      ctx.save();
      for (const s of world.stars) {
        const twinkle = 0.45 + 0.55 * Math.sin(world.time * 2.4 + s.phase);
        ctx.fillStyle = `rgba(226, 240, 255, ${starAlpha * twinkle})`;
        ctx.beginPath();
        ctx.arc(s.nx * this.width, s.ny * this.height, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Parallax drifting clouds in lower & mid atmosphere.
    const cloudAlpha = 1 - clamp((alt - 14000) / 28000, 0, 1);
    const cloudImg = this.assets.fx.cloud;
    if (cloudAlpha > 0.04 && cloudImg) {
      ctx.save();
      for (const c of world.clouds) {
        const pos = this.worldToScreen(c.x, c.y);
        if (pos.y < -120 || pos.y > this.height + 120) continue;
        const w = c.scale * this.ppu * 1.4;
        const h = w * (cloudImg.height / Math.max(1, cloudImg.width));
        ctx.globalAlpha = c.alpha * cloudAlpha;
        ctx.drawImage(cloudImg, pos.x - w * 0.5, pos.y - h * 0.5, w, h);
      }
      ctx.restore();
    }
  }

  drawWindRibbons(ctx, world) {
    const strength = Math.abs(world.windForce);
    if (strength < 0.18 || world.mode === 'title') return;
    const dir = Math.sign(world.windForce);
    const alpha = clamp(strength / 2.8, 0.15, 0.65);

    ctx.save();
    ctx.strokeStyle = `rgba(186, 230, 253, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const yFrac = 0.16 + i * 0.095;
      const y = yFrac * this.height;
      const speed = 240 + strength * 190 + (i % 3) * 55;
      const len = 64 + strength * 36;
      const phase = ((world.time * speed * dir) + i * 290) % (this.width + 240);
      const x = phase < -120 ? phase + this.width + 240 : phase > this.width + 120 ? phase - this.width - 240 : phase;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len * dir, y + Math.sin(world.time * 4 + i) * 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawGroundPad(ctx, world) {
    const groundPt = this.worldToScreen(0, WORLD.groundY);
    if (groundPt.y > this.height + 160) return;

    ctx.save();
    const padGrad = ctx.createLinearGradient(0, groundPt.y, 0, this.height);
    padGrad.addColorStop(0, '#1e293b');
    padGrad.addColorStop(0.25, '#0f172a');
    padGrad.addColorStop(1, '#020617');
    ctx.fillStyle = padGrad;
    ctx.fillRect(0, groundPt.y, this.width, Math.max(0, this.height - groundPt.y));

    // Hazard stripe launch deck line.
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, groundPt.y, this.width, 4);
    ctx.fillStyle = '#0f172a';
    for (let x = -20; x < this.width + 20; x += 36) {
      ctx.fillRect(x, groundPt.y, 14, 4);
    }
    ctx.restore();
  }

  drawModuleSprite(ctx, moduleId, wx, wy, angle, opts = {}) {
    const spec = getModuleSpec(moduleId);
    const img = this.assets.modules[moduleId];
    const screen = this.worldToScreen(wx, wy);

    ctx.save();
    ctx.translate(screen.x, screen.y);
    ctx.rotate(-angle);

    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

    const drawW = spec.visW * this.ppu;
    const drawH = spec.visH * this.ppu;
    const offX = spec.offsetX * this.ppu;
    const offY = -spec.offsetY * this.ppu;

    if (opts.glowColor) {
      ctx.shadowColor = opts.glowColor;
      ctx.shadowBlur = opts.glowBlur ?? 18;
    }

    if (img) {
      ctx.drawImage(img, offX - drawW * 0.5, offY - drawH * 0.5, drawW, drawH);
    } else {
      const bw = spec.halfW * 2 * this.ppu;
      const bh = spec.halfH * 2 * this.ppu;
      ctx.fillStyle = spec.accent;
      roundRectPath(ctx, -bw * 0.5, -bh * 0.5, bw, bh, 6);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }

    // Stress warning outline & crack overlay on strained blocks.
    if (opts.stress && opts.stress > 0.45) {
      const bw = spec.halfW * 2 * this.ppu;
      const bh = spec.halfH * 2 * this.ppu;
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(248, 113, 113, ${clamp(opts.stress, 0.35, 0.9)})`;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
      const crack = this.assets.fx.crack;
      if (crack && opts.stress > 0.62) {
        ctx.globalAlpha = clamp((opts.stress - 0.5) * 1.4, 0.25, 0.85);
        ctx.drawImage(crack, -bw * 0.36, -bh * 0.36, bw * 0.72, bh * 0.72);
      }
    }

    // Golden lock flash when a module lands cleanly.
    if (opts.flash && opts.flash > 0) {
      const bw = spec.halfW * 2 * this.ppu;
      const bh = spec.halfH * 2 * this.ppu;
      ctx.strokeStyle = `rgba(253, 224, 71, ${opts.flash})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
    }

    ctx.restore();
  }

  drawTowerAndGuides(ctx, world) {
    // 1. Foundation first (painter's order bottom to top).
    this.drawModuleSprite(ctx, 'foundation', world.foundation.x, world.foundation.y, 0);

    // 2. Settled tower bodies bottom to top.
    for (const body of world.tower) {
      this.drawModuleSprite(ctx, body.moduleId, body.x, body.y, body.angle, {
        stress: body.stress,
        flash: body.flashTimer,
      });
    }

    // 3. Drop/alignment laser guides for active piece.
    const piece = world.activePiece;
    const topBody = world.getTowerTopBody();
    const topY = world.getTowerTopY();

    if (piece && world.mode === 'playing') {
      if (piece.state === 'falling') {
        const pScreen = this.worldToScreen(piece.x, piece.y);
        const catchScreen = this.worldToScreen(piece.x, world.catcher.y);
        // High-contrast vertical drop-threat beacon.
        ctx.save();
        const beamGrad = ctx.createLinearGradient(0, 74, 0, catchScreen.y);
        beamGrad.addColorStop(0, 'rgba(250, 204, 21, 0.45)');
        beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.08)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(pScreen.x - piece.spec.halfW * this.ppu * 0.65, 74, piece.spec.halfW * this.ppu * 1.3, Math.max(0, catchScreen.y - 74));

        // Top warning marker arrow pointing straight at the incoming module.
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(pScreen.x, Math.min(pScreen.y - piece.spec.halfH * this.ppu - 10, 108));
        ctx.lineTo(pScreen.x - 10, Math.min(pScreen.y - piece.spec.halfH * this.ppu - 24, 94));
        ctx.lineTo(pScreen.x + 10, Math.min(pScreen.y - piece.spec.halfH * this.ppu - 24, 94));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (piece.state === 'caught') {
        const dx = Math.abs(piece.x - topBody.x);
        const normOffset = dx / Math.max(0.75, topBody.halfW);
        const guideColor = normOffset <= SCORING.perfectThreshold
          ? '#facc15'
          : normOffset <= SCORING.greatThreshold
            ? '#38bdf8'
            : '#f87171';

        const pTop = this.worldToScreen(piece.x, piece.y - piece.spec.halfH);
        const landPt = this.worldToScreen(piece.x, topY + piece.spec.halfH);
        const leftX = pTop.x - piece.spec.halfW * this.ppu;
        const rightX = pTop.x + piece.spec.halfW * this.ppu;

        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = guideColor;
        ctx.beginPath();
        ctx.moveTo(leftX, pTop.y);
        ctx.lineTo(leftX, landPt.y + piece.spec.halfH * this.ppu);
        ctx.moveTo(rightX, pTop.y);
        ctx.lineTo(rightX, landPt.y + piece.spec.halfH * this.ppu);
        ctx.stroke();

        // Center-line tick showing exact center alignment target.
        const towerCenter = this.worldToScreen(topBody.x, topY);
        ctx.setLineDash([]);
        ctx.fillStyle = guideColor;
        ctx.beginPath();
        ctx.arc(towerCenter.x, towerCenter.y, 5, 0, Math.PI * 2);
        ctx.fill();

        // Ghost landing silhouette on tower top.
        const gw = piece.spec.halfW * 2 * this.ppu;
        const gh = piece.spec.halfH * 2 * this.ppu;
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = guideColor;
        roundRectPath(ctx, landPt.x - gw * 0.5, landPt.y - gh * 0.5, gw, gh, 5);
        ctx.fill();
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2;
        ctx.strokeStyle = guideColor;
        ctx.stroke();

        // Alignment quality label beside ghost box.
        ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        const label = normOffset <= SCORING.perfectThreshold
          ? 'PERFECT ALIGN'
          : normOffset <= SCORING.greatThreshold
            ? 'GOOD DROP'
            : 'OFF-CENTER!';
        ctx.fillStyle = guideColor;
        ctx.fillText(label, landPt.x, landPt.y - gh * 0.5 - 8);
        ctx.restore();
      }
    }

    // 4. Hover Catcher Platform + thruster jets + magnetic lock field.
    const cScreen = this.worldToScreen(world.catcher.x, world.catcher.y);
    const thrusterFlicker = 0.8 + 0.2 * Math.sin(world.time * 36);
    ctx.save();
    for (const side of [-1, 1]) {
      const tx = cScreen.x + side * (world.catcher.halfW * 0.58 * this.ppu);
      const ty = cScreen.y + world.catcher.halfH * this.ppu * 0.7;
      const flameGrad = ctx.createRadialGradient(tx, ty + 6, 2, tx, ty + 14, 24 * thrusterFlicker);
      flameGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      flameGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.65)');
      flameGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = flameGrad;
      ctx.beginPath();
      ctx.ellipse(tx, ty + 10, 14, 20 * thrusterFlicker, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this.drawModuleSprite(ctx, 'catcher_platform', world.catcher.x, world.catcher.y, 0, {
      glowColor: world.catcher.glowPulse > 0.05 ? '#38bdf8' : 'rgba(56, 189, 248, 0.45)',
      glowBlur: 12 + world.catcher.glowPulse * 18,
    });

    // Auto-release countdown bar right under the Hover Catcher when holding a piece.
    if (piece && piece.state === 'caught' && world.mode === 'playing') {
      const remain = clamp(1 - piece.holdTimer / piece.holdLimit, 0, 1);
      const barW = world.catcher.halfW * 1.5 * this.ppu;
      const barH = 7;
      const bx = cScreen.x - barW * 0.5;
      const by = cScreen.y + world.catcher.halfH * this.ppu + 14;
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      roundRectPath(ctx, bx - 2, by - 2, barW + 4, barH + 4, 4);
      ctx.fill();
      ctx.fillStyle = remain > 0.4 ? '#38bdf8' : remain > 0.2 ? '#facc15' : '#f43f5e';
      roundRectPath(ctx, bx, by, barW * remain, barH, 3);
      ctx.fill();
      ctx.restore();
    }

    // 5. Active falling / caught / settling module sprite.
    if (piece) {
      const isSpecial = piece.spec.badge;
      this.drawModuleSprite(ctx, piece.moduleId, piece.x, piece.y, piece.angle, {
        glowColor: isSpecial ? piece.spec.accent : piece.state === 'caught' ? '#38bdf8' : null,
        glowBlur: isSpecial ? 20 : 12,
      });

      if (isSpecial && piece.state !== 'settling') {
        const ps = this.worldToScreen(piece.x, piece.y + piece.spec.halfH + 0.55);
        ctx.save();
        ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        const tw = ctx.measureText(piece.spec.badge).width + 16;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        roundRectPath(ctx, ps.x - tw * 0.5, ps.y - 12, tw, 22, 11);
        ctx.fill();
        ctx.strokeStyle = piece.spec.accent;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = piece.spec.accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(piece.spec.badge, ps.x, ps.y - 1);
        ctx.restore();
      }
    }
  }

  drawParticles(ctx, world) {
    const ps = world.particles;
    // Expanding shockwave rings.
    for (const r of ps.rings) {
      const pt = this.worldToScreen(r.x, r.y);
      const alpha = clamp(r.life / r.maxLife, 0, 1);
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 3.5 * alpha + 1;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, r.radius * this.ppu, r.radius * this.ppu * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Sprite particles.
    for (const p of ps.particles) {
      const pt = this.worldToScreen(p.x, p.y);
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const sz = p.size * this.ppu * (0.6 + 0.5 * alpha);
      const img = this.assets.fx[p.fxKey];
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(p.angle);
      ctx.globalAlpha = alpha * 0.9;
      if (img) {
        ctx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, sz * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating arcade callouts (PERFECT x4, +1200, MORTAR REPAIR).
    for (const c of ps.callouts) {
      const pt = this.worldToScreen(c.x, c.y);
      const alpha = clamp((c.life / c.maxLife) * 1.4, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeText(c.text, pt.x, pt.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, pt.x, pt.y);
      if (c.subtext) {
        ctx.font = '800 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(c.subtext, pt.x, pt.y + 22);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(c.subtext, pt.x, pt.y + 22);
      }
      ctx.restore();
    }
  }

  drawAltitudeRuler(ctx, world) {
    const railX = this.width - 34;
    const topY = 122;
    const bottomY = this.height - 54;
    const railH = Math.max(180, bottomY - topY);
    const maxLog = Math.log10(420000);
    const altFrac = (m) => clamp(Math.log10(Math.max(10, m)) / maxLog, 0, 1);

    ctx.save();
    ctx.fillStyle = 'rgba(7, 15, 31, 0.72)';
    roundRectPath(ctx, railX - 18, topY - 14, 38, railH + 28, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Vertical spine.
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(railX, topY);
    ctx.lineTo(railX, topY + railH);
    ctx.stroke();

    // Filled climbed portion.
    const curFrac = altFrac(world.altitude);
    const curY = bottomY - curFrac * railH;
    const fillGrad = ctx.createLinearGradient(0, bottomY, 0, topY);
    fillGrad.addColorStop(0, '#38bdf8');
    fillGrad.addColorStop(0.55, '#818cf8');
    fillGrad.addColorStop(1, '#34d399');
    ctx.strokeStyle = fillGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(railX, bottomY);
    ctx.lineTo(railX, curY);
    ctx.stroke();

    // Key landmark ticks.
    const shownIds = new Set(['eiffel', 'landmark81', 'burj', 'everest', 'karman', 'iss']);
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const mark of LANDMARKS) {
      if (!shownIds.has(mark.id)) continue;
      const y = bottomY - altFrac(mark.altitude) * railH;
      const cleared = world.altitude >= mark.altitude;
      ctx.fillStyle = cleared ? '#34d399' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(railX, y, cleared ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cleared ? '#d1fae5' : 'rgba(226, 232, 240, 0.78)';
      ctx.fillText(mark.name.replace('Mt. ', ''), railX - 24, y);
    }

    // Current altitude glowing marker.
    ctx.fillStyle = '#facc15';
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(railX, curY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawArcadeHud(ctx, world) {
    const waveCfg = world.getWaveInfo();
    const pad = 16;

    // --- TOP-LEFT: LIVES + WAVE / ROUND BADGE ---
    ctx.save();
    const leftW = 286;
    const leftH = 88;
    ctx.fillStyle = 'rgba(7, 15, 31, 0.84)';
    roundRectPath(ctx, pad, pad, leftW, leftH, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '800 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('LIVES', pad + 14, pad + 12);

    for (let i = 0; i < SCORING.maxLives; i++) {
      drawHeart(ctx, pad + 78 + i * 32, pad + 21, 22, i < world.lives);
    }

    // Wave number & zone pill.
    ctx.fillStyle = '#facc15';
    ctx.font = '900 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`WAVE ${world.wave} · ${waveCfg.name}`, pad + 14, pad + 42);

    // Wave module progress pips.
    const pipTotal = Math.min(10, waveCfg.targetModules);
    const pipW = Math.min(20, (leftW - 28 - (pipTotal - 1) * 5) / pipTotal);
    for (let i = 0; i < pipTotal; i++) {
      const px = pad + 14 + i * (pipW + 5);
      const py = pad + 68;
      ctx.fillStyle = i < world.wavePlaced ? '#38bdf8' : 'rgba(148, 163, 184, 0.24)';
      roundRectPath(ctx, px, py, pipW, 8, 3);
      ctx.fill();
    }
    ctx.restore();

    // --- TOP-CENTER: SCOREBOARD + BEST + COMBO ---
    ctx.save();
    const centerW = 290;
    const centerH = 88;
    const cx = (this.width - centerW) * 0.5;
    ctx.fillStyle = 'rgba(7, 15, 31, 0.88)';
    roundRectPath(ctx, cx, pad, centerW, centerH, 14);
    ctx.fill();
    ctx.strokeStyle = world.combo >= 2 ? 'rgba(250, 204, 21, 0.7)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '800 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('SCORE', this.width * 0.5, pad + 9);

    ctx.font = '900 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(world.score).padStart(6, '0'), this.width * 0.5, pad + 22);

    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    const bestLabel = `BEST ${String(Math.max(world.bestScore, world.score)).padStart(6, '0')}`;
    if (world.combo >= 2) {
      ctx.fillStyle = '#fde047';
      ctx.fillText(`${bestLabel}   ·   COMBO x${world.combo}`, this.width * 0.5, pad + 64);
    } else {
      ctx.fillText(`${bestLabel}   ·   STACK ${world.totalPlaced}`, this.width * 0.5, pad + 64);
    }
    ctx.restore();

    // --- TOP-RIGHT: STABILITY GAUGE + ALTITUDE + WIND ---
    ctx.save();
    const rightW = 338;
    const rightH = 88;
    const rx = this.width - rightW - pad;
    ctx.fillStyle = 'rgba(7, 15, 31, 0.84)';
    roundRectPath(ctx, rx, pad, rightW, rightH, 14);
    ctx.fill();
    const borderCol = world.stabilityState === 'critical'
      ? '#f43f5e'
      : world.stabilityState === 'warning'
        ? '#f59e0b'
        : 'rgba(56, 189, 248, 0.35)';
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = world.stabilityState === 'nominal' ? 1.5 : 2.4;
    ctx.stroke();

    const stabPct = Math.round(world.stability);
    const stabColor = stabPct < STABILITY.criticalBelow
      ? '#f43f5e'
      : stabPct < STABILITY.warningBelow
        ? '#f59e0b'
        : '#34d399';

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '800 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('STABILITY', rx + 14, pad + 11);

    ctx.textAlign = 'right';
    ctx.font = '900 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = stabColor;
    ctx.fillText(`${stabPct}%`, rx + 216, pad + 9);

    // Stability progress bar.
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    roundRectPath(ctx, rx + 14, pad + 29, 202, 10, 5);
    ctx.fill();
    ctx.fillStyle = stabColor;
    roundRectPath(ctx, rx + 14, pad + 29, 202 * clamp(world.stability / 100, 0, 1), 10, 5);
    ctx.fill();

    // Altitude & Wind readout.
    ctx.textAlign = 'left';
    ctx.font = '800 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(`ALT ${formatAltitude(world.altitude)}`, rx + 14, pad + 48);

    const windMag = Math.abs(world.windForce);
    const windText = windMag < 0.2
      ? 'CALM'
      : `WIND ${world.windForce > 0 ? '→' : '←'}${windMag.toFixed(1)}`;
    ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = windMag > 1.4 ? '#fbbf24' : '#94a3b8';
    const nextMark = getNextLandmark(world.altitude);
    const shortMark = nextMark.name.replace(' Tower', '').replace(' Line', '').replace('Mt. ', '');
    ctx.fillText(`${windText} · NEXT ${shortMark.toUpperCase()}`, rx + 14, pad + 68);

    // Next module thumbnail box on far right of telemetry card.
    const thumbX = rx + 232;
    const thumbY = pad + 11;
    const thumbW = 92;
    const thumbH = 66;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    roundRectPath(ctx, thumbX, thumbY, thumbW, thumbH, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '800 9px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT', thumbX + thumbW * 0.5, thumbY + 5);
    const nextImg = this.assets.modules[world.nextModuleId];
    if (nextImg) {
      const s = Math.min(72 / nextImg.width, 40 / nextImg.height);
      const nw = nextImg.width * s;
      const nh = nextImg.height * s;
      ctx.drawImage(nextImg, thumbX + (thumbW - nw) * 0.5, thumbY + 19 + (40 - nh) * 0.5, nw, nh);
    }
    ctx.restore();

    // Bottom subtle controls bar during play.
    if (world.mode === 'playing') {
      ctx.save();
      const hint = 'MOVE: A/D, ARROWS, OR MOUSE   ·   DROP: SPACE / CLICK   ·   PAUSE: P   ·   RESTART: R   ·   MUTE: M';
      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const tw = ctx.measureText(hint).width + 28;
      ctx.fillStyle = 'rgba(7, 15, 31, 0.72)';
      roundRectPath(ctx, (this.width - tw) * 0.5, this.height - 34, tw, 24, 12);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hint, this.width * 0.5, this.height - 22);
      ctx.restore();
    }
  }

  drawEventBanners(ctx, world) {
    if (world.recentLandmarkBanner) {
      const b = world.recentLandmarkBanner;
      const alpha = clamp(b.timer, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      const bw = 380;
      const bh = 52;
      const bx = (this.width - bw) * 0.5;
      const by = 116;
      ctx.fillStyle = 'rgba(7, 15, 31, 0.92)';
      roundRectPath(ctx, bx, by, bw, bh, 12);
      ctx.fill();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = b.color;
      ctx.fillText(`LANDMARK CLEARED: ${b.name.toUpperCase()} (${b.tag})`, this.width * 0.5, by + 20);
      ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`+${SCORING.landmarkBonus} BONUS`, this.width * 0.5, by + 39);
      ctx.restore();
    } else if (world.waveBanner) {
      const wb = world.waveBanner;
      const alpha = clamp(wb.timer, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      const bw = 340;
      const bh = 52;
      const bx = (this.width - bw) * 0.5;
      const by = 116;
      ctx.fillStyle = 'rgba(7, 15, 31, 0.92)';
      roundRectPath(ctx, bx, by, bw, bh, 12);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`WAVE ${wb.wave} — ${wb.name}`, this.width * 0.5, by + 20);
      ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${wb.zone} · +${SCORING.waveClearBonus} WAVE BONUS`, this.width * 0.5, by + 39);
      ctx.restore();
    }

    // Critical collapse warning alert.
    if (world.mode === 'playing' && world.stabilityState === 'critical') {
      const pulse = 0.55 + 0.45 * Math.sin(world.time * 16);
      ctx.save();
      ctx.globalAlpha = pulse;
      const bw = 350;
      const bh = 38;
      const bx = (this.width - bw) * 0.5;
      const by = 118;
      ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
      roundRectPath(ctx, bx, by, bw, bh, 10);
      ctx.fill();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#fff1f2';
      ctx.fillText('CRITICAL TILT — DROP CENTER OR REPAIR!', this.width * 0.5, by + 19);
      ctx.restore();
    }
  }

  drawTitleOverlay(ctx, world) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 22, 0.48)';
    ctx.fillRect(0, 0, this.width, this.height);

    const cardW = Math.min(640, this.width - 48);
    const cardH = 356;
    const x = (this.width - cardW) * 0.5;
    const y = (this.height - cardH) * 0.5 + 24;

    ctx.fillStyle = 'rgba(7, 15, 31, 0.92)';
    roundRectPath(ctx, x, y, cardW, cardH, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('PRECISION ARCADE TOWER STACKER', this.width * 0.5, y + 26);

    ctx.font = '900 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const titleGrad = ctx.createLinearGradient(0, y + 48, 0, y + 108);
    titleGrad.addColorStop(0, '#ffffff');
    titleGrad.addColorStop(0.55, '#bae6fd');
    titleGrad.addColorStop(1, '#facc15');
    ctx.fillStyle = titleGrad;
    ctx.fillText('GROUND TO ORBIT', this.width * 0.5, y + 48);

    ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('Catch falling sky modules · Align dead-center · Build past 400 km to ISS Orbit', this.width * 0.5, y + 116);

    // 3 quick-rule pills.
    const rules = [
      { title: '1. CATCH', desc: 'A/D, Arrows or Mouse', col: '#38bdf8' },
      { title: '2. ALIGN & DROP', desc: 'Space / Click for x10 Combo', col: '#facc15' },
      { title: '3. STAY STABLE', desc: '3 Lives · Cement Repairs', col: '#34d399' },
    ];
    const pillW = (cardW - 64) / 3;
    rules.forEach((r, idx) => {
      const px = x + 20 + idx * (pillW + 12);
      const py = y + 158;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      roundRectPath(ctx, px, py, pillW, 68, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = '900 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = r.col;
      ctx.fillText(r.title, px + pillW * 0.5, py + 15);
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(r.desc, px + pillW * 0.5, py + 38);
    });

    // Primary launch CTA button.
    const btnW = 310;
    const btnH = 56;
    const bx = (this.width - btnW) * 0.5;
    const by = y + 252;
    const pulse = 0.85 + 0.15 * Math.sin(world.time * 5);
    ctx.save();
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 18 * pulse;
    const btnGrad = ctx.createLinearGradient(bx, by, bx + btnW, by + btnH);
    btnGrad.addColorStop(0, '#f59e0b');
    btnGrad.addColorStop(1, '#facc15');
    ctx.fillStyle = btnGrad;
    roundRectPath(ctx, bx, by, btnW, btnH, 14);
    ctx.fill();
    ctx.restore();

    ctx.font = '900 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';
    ctx.fillText('PLAY  ·  SPACE OR CLICK', this.width * 0.5, by + btnH * 0.5);

    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      `HIGH SCORE ${String(world.bestScore).padStart(6, '0')}   ·   BEST ALTITUDE ${formatAltitude(world.bestAltitude)}`,
      this.width * 0.5,
      y + 328,
    );
    ctx.restore();
  }

  drawPauseOverlay(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 22, 0.62)';
    ctx.fillRect(0, 0, this.width, this.height);
    const w = 360;
    const h = 170;
    const x = (this.width - w) * 0.5;
    const y = (this.height - h) * 0.5;
    ctx.fillStyle = 'rgba(7, 15, 31, 0.94)';
    roundRectPath(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PAUSED', this.width * 0.5, y + 60);
    ctx.font = '700 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('SPACE / P TO RESUME   ·   R TO RESTART', this.width * 0.5, y + 116);
    ctx.restore();
  }

  drawGameOverOverlay(ctx, world) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 9, 20, 0.68)';
    ctx.fillRect(0, 0, this.width, this.height);

    const cardW = Math.min(580, this.width - 48);
    const cardH = 408;
    const x = (this.width - cardW) * 0.5;
    const y = (this.height - cardH) * 0.5 + 22;

    ctx.fillStyle = 'rgba(9, 15, 31, 0.95)';
    roundRectPath(ctx, x, y, cardW, cardH, 22);
    ctx.fill();
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '900 46px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#fb7185';
    ctx.fillText('GAME OVER', this.width * 0.5, y + 22);

    // Clear cause of death badge.
    const reason = world.collapseReason || 'TOWER COLLAPSED';
    ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const rw = Math.min(cardW - 48, ctx.measureText(reason).width + 30);
    ctx.fillStyle = 'rgba(136, 19, 55, 0.72)';
    roundRectPath(ctx, (this.width - rw) * 0.5, y + 76, rw, 28, 14);
    ctx.fill();
    ctx.fillStyle = '#fecdd3';
    ctx.textBaseline = 'middle';
    ctx.fillText(reason, this.width * 0.5, y + 90);

    // Final score hero readout.
    ctx.textBaseline = 'top';
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('FINAL SCORE', this.width * 0.5, y + 118);

    ctx.font = '900 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#facc15';
    ctx.fillText(String(world.score).padStart(6, '0'), this.width * 0.5, y + 134);

    // 4-cell run breakdown.
    const cleared = getHighestClearedLandmark(world.peakAltitude);
    const stats = [
      { label: 'WAVE REACHED', value: `WAVE ${world.wave}` },
      { label: 'PEAK ALTITUDE', value: formatAltitude(world.peakAltitude) },
      { label: 'BEST COMBO', value: `x${Math.max(1, world.bestCombo)}` },
      { label: 'LANDMARK', value: cleared ? cleared.name : 'City Pad' },
    ];
    const cellW = (cardW - 56) / 2;
    const cellH = 54;
    stats.forEach((st, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = x + 22 + col * (cellW + 12);
      const sy = y + 206 + row * (cellH + 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      roundRectPath(ctx, sx, sy, cellW, cellH, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = '800 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(st.label, sx + cellW * 0.5, sy + 10);
      ctx.font = '900 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(st.value, sx + cellW * 0.5, sy + 27);
    });

    // Instant restart button.
    const btnW = 310;
    const btnH = 50;
    const bx = (this.width - btnW) * 0.5;
    const by = y + 340;
    const btnGrad = ctx.createLinearGradient(bx, by, bx + btnW, by + btnH);
    btnGrad.addColorStop(0, '#0ea5e9');
    btnGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = btnGrad;
    roundRectPath(ctx, bx, by, btnW, btnH, 13);
    ctx.fill();
    ctx.font = '900 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#082f49';
    ctx.textBaseline = 'middle';
    ctx.fillText('PLAY AGAIN  ·  SPACE / CLICK', this.width * 0.5, by + btnH * 0.5);
    ctx.restore();
  }
}

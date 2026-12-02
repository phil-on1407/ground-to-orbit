// Pooled VFX particle system for impacts, golden perfect rings, dust plumes, wind streaks, and floating callouts.

export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.callouts = [];
  }

  clear() {
    this.particles.length = 0;
    this.rings.length = 0;
    this.callouts.length = 0;
  }

  emitBurst(x, y, opts = {}) {
    const count = opts.count ?? 14;
    const speed = opts.speed ?? 3.6;
    const color = opts.color ?? '#f8fafc';
    const fxKey = opts.fxKey ?? 'dust';
    const size = opts.size ?? 0.36;
    const life = opts.life ?? 0.65;
    const gravity = opts.gravity ?? -5.2;

    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.5,
        y: y + (Math.random() - 0.5) * 0.18,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.65 + Math.abs(Math.sin(a)) * 1.4,
        size: size * (0.65 + Math.random() * 0.7),
        life,
        maxLife: life,
        color,
        fxKey,
        gravity,
        spin: (Math.random() - 0.5) * 5,
        angle: Math.random() * Math.PI * 2,
      });
    }
  }

  emitRing(x, y, color = '#facc15', maxRadius = 2.8, life = 0.45) {
    this.rings.push({
      x,
      y,
      color,
      radius: 0.35,
      maxRadius,
      life,
      maxLife: life,
    });
  }

  emitCallout(x, y, text, color = '#fde047', subtext = '') {
    this.callouts.push({
      x,
      y,
      vy: 1.5,
      text,
      subtext,
      color,
      life: 1.35,
      maxLife: 1.35,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      r.radius = 0.35 + (r.maxRadius - 0.35) * (1 - Math.pow(1 - progress, 3));
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= 0.96;
    }
  }
}

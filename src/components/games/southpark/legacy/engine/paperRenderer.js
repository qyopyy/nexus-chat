class PaperRenderer {
  constructor() {
    this.paperPattern = null;
  }

  ensurePattern(ctx) {
    if (this.paperPattern) return;
    const off = document.createElement('canvas');
    off.width = 64;
    off.height = 64;
    const octx = off.getContext('2d');
    octx.fillStyle = 'rgba(255,255,255,0.018)';
    octx.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 200; i++) {
      const x = Math.random() * 64;
      const y = Math.random() * 64;
      octx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.038)';
      octx.fillRect(x, y, 2, 1.5);
    }
    this.paperPattern = ctx.createPattern(off, 'repeat');
  }

  paperShape(ctx, drawFn, fill, stroke = 'rgba(0,0,0,0.24)', shadowOffset = 2.6) {
    ctx.save();
    ctx.translate(shadowOffset * 0.55, shadowOffset);
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    drawFn(ctx);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    drawFn(ctx);
    ctx.fill();
    if (this.paperPattern) {
      ctx.fillStyle = this.paperPattern;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Authentic Stick of Truth 8-Bit Retro Canada Sprite Renderer!
  draw8BitCharacter(ctx, opts) {
    const { x, y, id = 'canadian', facing = 1, walkPhase = 0, isMoving = false, scale = 1, hurtFlash = 0 } = opts;
    const hop = isMoving ? (Math.floor(walkPhase * 1.5) % 2) * 5 : 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale * facing, scale);

    // Pixel shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-16, -2, 32, 6);

    ctx.translate(0, -hop);
    const p = 4; // 4px retro pixel blocks
    const colCoat = hurtFlash > 0 ? '#ffffff' : (id === 'dire_wolf' ? '#475569' : id === 'barking_spider' ? '#7c2d12' : '#dc2626');
    const colPants = id === 'dire_wolf' ? '#1e293b' : '#1d4ed8';

    if (id === 'dire_wolf') {
      // 8-Bit Pixel Dire Wolf!
      ctx.fillStyle = colCoat;
      ctx.fillRect(-5 * p, -6 * p, 10 * p, 4 * p); // body
      ctx.fillRect(3 * p, -9 * p, 4 * p, 4 * p);   // head
      ctx.fillRect(6 * p, -8 * p, 2 * p, 2 * p);   // snout
      ctx.fillRect(-6 * p, -8 * p, 2 * p, 3 * p);  // tail
      ctx.fillStyle = colPants;
      ctx.fillRect(-4 * p, -2 * p, 2 * p, 2 * p);
      ctx.fillRect(2 * p, -2 * p, 2 * p, 2 * p);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(5 * p, -8 * p, p, p); // glowing red 8-bit eye
    } else if (id === 'barking_spider') {
      // 8-Bit Canadian Barking Spider!
      ctx.fillStyle = colCoat;
      ctx.fillRect(-4 * p, -6 * p, 8 * p, 4 * p);
      ctx.fillStyle = '#09090b';
      for (let lx = -6; lx <= 5; lx += 3) {
        ctx.fillRect(lx * p, -2 * p, p, 2 * p);
      }
      ctx.fillStyle = '#facc15';
      ctx.fillRect(1 * p, -5 * p, p, p);
      ctx.fillRect(3 * p, -5 * p, p, p);
    } else {
      // 8-Bit Flappy-Head Canadian (Royal Prince / Guard)!
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-3 * p, -p, 2 * p, p);
      ctx.fillRect(1 * p, -p, 2 * p, p);
      ctx.fillStyle = colPants;
      ctx.fillRect(-3 * p, -3 * p, 6 * p, 2 * p);
      ctx.fillStyle = colCoat;
      ctx.fillRect(-4 * p, -8 * p, 8 * p, 5 * p);
      // White 'C' or Royal Crest
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-p, -7 * p, 2 * p, 3 * p);
      // Flapping Split Canadian Head!
      const flap = (Math.floor(performance.now() / 180) % 2) * 3;
      ctx.fillStyle = '#fed7aa';
      ctx.fillRect(-3 * p, -10 * p, 6 * p, 2 * p); // lower jaw
      ctx.fillRect(-3 * p, -13 * p - flap, 6 * p, 3 * p); // flapping top cranium
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-p, -12 * p - flap, p, p);
      ctx.fillRect(2 * p, -12 * p - flap, p, p);
      // Crown
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-3 * p, -14 * p - flap, 6 * p, p);
    }
    ctx.restore();
  }

  drawCharacter(ctx, opts) {
    this.ensurePattern(ctx);
    if (opts.is8Bit || opts.id === 'dire_wolf' || opts.id === 'barking_spider' || opts.id === 'canadian_prince') {
      return this.draw8BitCharacter(ctx, opts);
    }

    const {
      x, y, id = 'newkid', era = 'fantasy', facing = 1,
      walkPhase = 0, isMoving = false, scale = 1,
      hurtFlash = 0, talking = false, statuses = [],
      customColor = '#2563eb', hairColor = '#1e1b18', skinColor = '#fcd5b5'
    } = opts;

    const hop = isMoving ? Math.abs(Math.sin(walkPhase)) * 7 : 0;
    const tilt = isMoving ? Math.sin(walkPhase) * 0.15 : Math.sin(performance.now() * 0.002 + x) * 0.015;
    const isWide = id === 'cartman' || id === 'boss_chaos' || id === 'manbearpig' || id === 'mutant_clone';
    const isAdult = ['randy', 'jimbo', 'lu_kim', 'al_gore', 'big_gay_al', 'father_maxi', 'gerald', 'mephesto'].includes(id);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale * (isAdult ? 1.14 : 1));

    // Ground shadow
    const shadowScale = 1 - hop * 0.018;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 3, (isWide ? 27 : 19) * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Status aura under feet
    if (statuses && statuses.length > 0) {
      const stColors = { burn: '#f97316', bleed: '#dc2626', gross: '#84cc16', shock: '#38bdf8', shield: '#60a5fa', charm: '#f472b6' };
      const c = stColors[statuses[0]] || '#a855f7';
      ctx.strokeStyle = c;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, isWide ? 30 : 23, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.translate(0, -hop);
    ctx.rotate(tilt);
    ctx.scale(facing, 1);

    const styles = this.getCharStyle(id, era, customColor);

    // Back Cape / Kite / Pig Wings
    if (styles.cape) {
      this.paperShape(ctx, (c) => {
        c.moveTo(-14, -32);
        c.lineTo(isWide ? -31 : -24, -2);
        c.lineTo(isWide ? 23 : 17, -2);
        c.lineTo(12, -32);
        c.closePath();
      }, styles.cape);
    }
    if (styles.kite) {
      this.paperShape(ctx, (c) => {
        c.moveTo(0, -68);
        c.lineTo(30, -34);
        c.lineTo(0, -2);
        c.lineTo(-30, -34);
        c.closePath();
      }, '#22c55e', '#14532d');
    }

    // Feet / Shoes
    this.paperShape(ctx, (c) => {
      c.ellipse(-8, 0, isWide ? 10 : 8, 4, 0, 0, Math.PI * 2);
      c.ellipse(8, 0, isWide ? 10 : 8, 4, 0, 0, Math.PI * 2);
    }, '#18181b');

    // Pants
    const bodyW = isWide ? 25 : 17;
    this.paperShape(ctx, (c) => {
      c.rect(-bodyW + 2, -10, (bodyW - 2) * 2, 9);
    }, styles.pants);

    // Torso / Coat
    this.paperShape(ctx, (c) => {
      c.moveTo(-bodyW, -10);
      c.quadraticCurveTo(-bodyW - 2, -28, -bodyW + 4, -33);
      c.lineTo(bodyW - 4, -33);
      c.quadraticCurveTo(bodyW + 2, -28, bodyW, -10);
      c.closePath();
    }, hurtFlash > 0 ? '#ffffff' : styles.coat);

    // Emblem / Tie / Zipper
    if (styles.emblem === 'hero_c') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(2, -21, 5.5, 0, Math.PI * 2); ctx.fill();
    } else if (styles.emblem === 'tie') {
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(1, -31); ctx.lineTo(4, -18); ctx.lineTo(1, -14); ctx.lineTo(-2, -18); ctx.closePath(); ctx.fill();
    } else if (styles.emblem === 'collar') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3, -32, 7, 4);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(1, -29, 2, 17);
    }

    // Extra Mutant Ass for Dr. Mephesto's 6-Assed Experiments!
    if (id === 'mutant_clone') {
      this.paperShape(ctx, (c) => {
        c.arc(-bodyW - 4, -18, 8, 0, Math.PI * 2);
        c.arc(-bodyW - 4, -26, 7, 0, Math.PI * 2);
      }, '#fda4af');
    }

    // Hands / Mittens
    this.paperShape(ctx, (c) => { c.arc(-bodyW + 1, -17, 5, 0, Math.PI * 2); }, styles.gloves);
    this.paperShape(ctx, (c) => { c.arc(bodyW - 1, -17, 5, 0, Math.PI * 2); }, styles.gloves);

    // Held Weapon / Tool
    this.drawHeldItem(ctx, styles.weapon, bodyW);

    // Head
    const headR = isWide ? 21 : 17.5;
    const headY = -47;
    if (styles.parka) {
      this.paperShape(ctx, (c) => { c.arc(0, headY, headR + 3.5, 0, Math.PI * 2); }, styles.parka);
      this.paperShape(ctx, (c) => { c.ellipse(1, headY, 11, 9, 0, 0, Math.PI * 2); }, '#78350f');
      this.paperShape(ctx, (c) => { c.ellipse(1, headY, 8.5, 7, 0, 0, Math.PI * 2); }, styles.skin || skinColor);
    } else {
      this.paperShape(ctx, (c) => {
        c.ellipse(0, headY, headR, isWide ? 18.5 : 17.5, 0, 0, Math.PI * 2);
      }, hurtFlash > 0 ? '#ffffff' : (styles.skin || skinColor));
    }

    // Classic South Park Oversized Tilted Oval Eyes
    const blink = (Math.floor(performance.now() / 160) % 25 === 0);
    if (!blink) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-3.2, headY - 1, 5.2, 6.4, -0.22, 0, Math.PI * 2);
      ctx.ellipse(5.2, headY - 1, 5.2, 6.4, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(-1.8, headY - 1, 1.6, 0, Math.PI * 2);
      ctx.arc(4.0, headY - 1, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-7, headY - 1); ctx.lineTo(9, headY - 1);
      ctx.stroke();
    }

    // Mustache (Randy / Lu Kim / Jimbo) or Pig Snout (ManBearPig)
    if (styles.mustache) {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-6, headY + 5, 14, 3);
    }
    if (id === 'manbearpig') {
      this.paperShape(ctx, (c) => { c.ellipse(3, headY + 6, 7, 5, 0, 0, Math.PI * 2); }, '#f472b6');
      ctx.fillStyle = '#831843';
      ctx.beginPath(); ctx.arc(1, headY + 6, 1.3, 0, Math.PI * 2); ctx.arc(5, headY + 6, 1.3, 0, Math.PI * 2); ctx.fill();
    }

    // Superhero Mask / Visor
    if (styles.mask === 'coon') {
      ctx.fillStyle = 'rgba(24,24,27,0.88)';
      ctx.beginPath();
      ctx.ellipse(-3, headY - 1, 7.5, 4.8, -0.1, 0, Math.PI * 2);
      ctx.ellipse(5, headY - 1, 7.5, 4.8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-3, headY - 1, 4.4, 5.2, -0.2, 0, Math.PI * 2);
      ctx.ellipse(5, headY - 1, 4.4, 5.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(-1.8, headY - 1, 1.4, 0, Math.PI * 2);
      ctx.arc(4.2, headY - 1, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (styles.mask === 'visor') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-11, headY - 6.5, 24, 10, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Mouth
    if (!styles.parka && id !== 'manbearpig') {
      ctx.fillStyle = '#18181b';
      if (talking && Math.floor(performance.now() / 90) % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(-3, headY + 9); c.lineTo?.(5, headY + 9);
        ctx.lineTo(5, headY + 9); ctx.lineTo(1, headY + 13);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-2, headY + 9, 6, 1.8);
      }
    }

    this.drawHeadgear(ctx, styles, headR, headY, hairColor);
    ctx.restore();
  }

  drawHeldItem(ctx, weapon, bodyW) {
    if (!weapon) return;
    ctx.save();
    ctx.translate(bodyW + 2, -18);
    if (weapon === 'stick') {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 6;
      ctx.globalAlpha = 0.38;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(10, -22); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 8); ctx.lineTo(8, -18);
      ctx.moveTo(5, -8); ctx.lineTo(13, -14);
      ctx.stroke();
    } else if (weapon === 'staff') {
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(4, -26); ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(4, -28, 5.5, 0, Math.PI * 2); ctx.fill();
    } else if (weapon === 'sword') {
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(14, -22); ctx.lineTo(17, -19); ctx.lineTo(3, 3); ctx.fill();
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-3, -2, 8, 3);
    } else if (weapon === 'drill') {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-2, -8, 11, 8);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.moveTo(9, -6); ctx.lineTo(19, -4); ctx.lineTo(9, -2); ctx.fill();
    } else if (weapon === 'hammer') {
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(4, -18); ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-3, -24, 15, 9);
    } else if (weapon === 'rifle') {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-3, -3, 12, 5);
      ctx.fillStyle = '#334155';
      ctx.fillRect(7, -4, 15, 3.5);
    } else if (weapon === 'coffee') {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(0, -8, 8, 10);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(1, -7, 6, 3);
    } else if (weapon === 'phone') {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, -9, 7, 11);
    } else if (weapon === 'claws') {
      ctx.strokeStyle = '#e4e4e7';
      ctx.lineWidth = 1.8;
      for (let i = -3; i <= 3; i += 3) {
        ctx.beginPath(); ctx.moveTo(2, i); ctx.lineTo(11, i - 4); ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawHeadgear(ctx, styles, headR, headY, hairColor) {
    if (styles.hat === 'wizard') {
      this.paperShape(ctx, (c) => {
        c.moveTo(-headR - 4, headY - 10); c.lineTo(headR + 4, headY - 10); c.lineTo(-2, headY - 42); c.closePath();
      }, '#7e22ce');
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-12, headY - 15, 24, 4);
    } else if (styles.hat === 'coon_ears') {
      this.paperShape(ctx, (c) => {
        c.arc(-11, headY - 15, 6, 0, Math.PI * 2); c.arc(11, headY - 15, 6, 0, Math.PI * 2);
      }, '#52525b');
      this.paperShape(ctx, (c) => { c.arc(0, headY - 11, headR, Math.PI, 0); }, '#3f3f46');
    } else if (styles.hat === 'ushanka') {
      this.paperShape(ctx, (c) => {
        c.roundRect(-headR - 1, headY - 21, (headR + 1) * 2, 13, 3);
        c.roundRect(-headR - 3, headY - 10, 6, 13, 2);
        c.roundRect(headR - 3, headY - 10, 6, 13, 2);
      }, '#16a34a');
      this.paperShape(ctx, (c) => { c.roundRect(-headR + 3, headY - 17, (headR - 3) * 2, 8, 2); }, '#15803d');
    } else if (styles.hat === 'crown') {
      this.paperShape(ctx, (c) => { c.arc(0, headY - 6, headR + 0.5, Math.PI * 1.05, -0.05); }, hairColor);
      this.paperShape(ctx, (c) => {
        c.moveTo(-13, headY - 14); c.lineTo(-13, headY - 25); c.lineTo(-6, headY - 19);
        c.lineTo(0, headY - 27); c.lineTo(6, headY - 19); c.lineTo(13, headY - 25); c.lineTo(13, headY - 14); c.closePath();
      }, '#facc15');
    } else if (styles.hat === 'hero_hair') {
      this.paperShape(ctx, (c) => {
        c.moveTo(-headR, headY - 7); c.lineTo(-10, headY - 24); c.lineTo(-2, headY - 18);
        c.lineTo(5, headY - 26); c.lineTo(11, headY - 18); c.lineTo(headR + 2, headY - 22); c.lineTo(headR, headY - 6); c.closePath();
      }, styles.hairOverride || hairColor);
    } else if (styles.hat === 'spiky_blonde') {
      this.paperShape(ctx, (c) => {
        c.moveTo(-headR, headY - 6); c.lineTo(-15, headY - 25); c.lineTo(-6, headY - 17);
        c.lineTo(0, headY - 28); c.lineTo(7, headY - 17); c.lineTo(16, headY - 24); c.lineTo(headR, headY - 6); c.closePath();
      }, '#fde047');
    } else if (styles.hat === 'beanie_stan') {
      this.paperShape(ctx, (c) => { c.arc(0, headY - 8, headR, Math.PI, 0); }, '#1d4ed8');
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-headR, headY - 11, headR * 2, 4);
      ctx.beginPath(); ctx.arc(0, headY - 26, 5, 0, Math.PI * 2); ctx.fill();
    } else if (styles.hat === 'chullo_craig') {
      this.paperShape(ctx, (c) => { c.arc(0, headY - 8, headR, Math.PI, 0); }, '#1d4ed8');
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.arc(0, headY - 26, 5, 0, Math.PI * 2); ctx.fill();
    } else if (styles.hat === 'wendy_beret') {
      this.paperShape(ctx, (c) => {
        c.fillRect?.(-headR, headY - 8, 5, 22);
        c.rect(-headR - 1, headY - 8, 5, 22);
        c.rect(headR - 4, headY - 8, 5, 22);
      }, '#09090b');
      this.paperShape(ctx, (c) => { c.ellipse(0, headY - 15, headR + 1, 8, -0.08, 0, Math.PI * 2); }, '#ec4899');
    } else if (styles.hat === 'hunter_orange') {
      this.paperShape(ctx, (c) => { c.roundRect(-headR, headY - 20, headR * 2, 11, 3); }, '#ea580c');
      ctx.fillStyle = '#c2410c';
      ctx.fillRect(0, headY - 12, headR + 5, 3);
    } else if (styles.hat === 'bear_ears') {
      this.paperShape(ctx, (c) => {
        c.arc(-13, headY - 15, 7, 0, Math.PI * 2); c.arc(13, headY - 15, 7, 0, Math.PI * 2);
      }, '#78350f');
    } else if (styles.hat === 'chaos_helm') {
      this.paperShape(ctx, (c) => {
        c.moveTo(-headR - 1, headY - 6); c.lineTo(-headR + 2, headY - 23);
        c.lineTo(0, headY - 28); c.lineTo(headR - 2, headY - 23); c.lineTo(headR + 1, headY - 6); c.closePath();
      }, '#cbd5e1');
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.moveTo(-4, headY - 27); ctx.lineTo(2, headY - 35); ctx.lineTo(7, headY - 26); ctx.fill();
    } else if (styles.hat === 'tiara') {
      this.paperShape(ctx, (c) => {
        c.arc(-14, headY - 2, 5, 0, Math.PI * 2); c.arc(14, headY - 2, 5, 0, Math.PI * 2);
        c.arc(0, headY - 9, headR, Math.PI, 0);
      }, '#fde047');
      this.paperShape(ctx, (c) => {
        c.moveTo(-9, headY - 18); c.lineTo(0, headY - 27); c.lineTo(9, headY - 18); c.closePath();
      }, '#f59e0b');
    } else if (styles.hat === 'mysterion') {
      ctx.fillStyle = '#22c55e';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', 1, headY - 16);
    } else if (styles.hat === 'gnome') {
      this.paperShape(ctx, (c) => {
        c.moveTo(-headR, headY - 9); c.lineTo(headR, headY - 9); c.lineTo(0, headY - 38); c.closePath();
      }, '#dc2626');
    } else if (styles.hat === 'headband') {
      this.paperShape(ctx, (c) => { c.arc(0, headY - 7, headR, Math.PI, 0); }, '#451a03');
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-headR, headY - 12, headR * 2, 4.5);
    } else if (styles.hat === 'black_hair') {
      this.paperShape(ctx, (c) => { c.arc(0, headY - 8, headR, Math.PI, 0); }, '#18181b');
    }
  }

  getCharStyle(id, era, customColor) {
    const isHero = era === 'hero';
    const map = {
      newkid: isHero
        ? { coat: customColor, pants: '#0f172a', gloves: '#38bdf8', cape: '#0ea5e9', mask: 'visor', hat: 'hero_hair', weapon: 'claws', emblem: 'hero_c' }
        : { coat: '#7e22ce', pants: '#1e1b4b', gloves: '#facc15', cape: '#dc2626', hat: 'crown', weapon: 'stick' },
      cartman: isHero
        ? { coat: '#dc2626', pants: '#3f3f46', gloves: '#18181b', cape: '#991b1b', mask: 'coon', hat: 'coon_ears', weapon: 'claws', emblem: 'hero_c' }
        : { coat: '#9333ea', pants: '#581c87', gloves: '#fde047', cape: '#6b21a8', hat: 'wizard', weapon: 'staff' },
      kyle: isHero
        ? { coat: '#0284c7', pants: '#1e3a8a', gloves: '#22c55e', kite: true, mask: 'visor', hat: 'ushanka', weapon: null }
        : { coat: '#ea580c', pants: '#14532d', gloves: '#16a34a', cape: '#15803d', hat: 'ushanka', weapon: 'sword' },
      kenny: isHero
        ? { coat: '#4c1d95', pants: '#1e1b4b', gloves: '#18181b', cape: '#581c87', parka: '#3b0764', hat: 'mysterion', weapon: null }
        : { coat: '#ec4899', pants: '#be185d', gloves: '#fbcfe8', hat: 'tiara', weapon: 'staff' },
      butters: isHero
        ? { coat: '#16a34a', pants: '#14532d', gloves: '#cbd5e1', cape: '#22c55e', hat: 'chaos_helm', weapon: 'hammer' }
        : { coat: '#2dd4bf', pants: '#0f766e', gloves: '#fde047', cape: '#38bdf8', hat: 'chaos_helm', weapon: 'hammer' },
      stan: isHero
        ? { coat: '#92400e', pants: '#1d4ed8', gloves: '#dc2626', mask: 'visor', hat: 'beanie_stan', weapon: 'drill' }
        : { coat: '#78350f', pants: '#1e3a8a', gloves: '#dc2626', cape: '#991b1b', hat: 'beanie_stan', weapon: 'sword' },
      tweek: isHero
        ? { coat: '#0284c7', pants: '#1e3a8a', gloves: '#fde047', cape: '#38bdf8', hat: 'spiky_blonde', weapon: 'coffee' }
        : { coat: '#15803d', pants: '#1e293b', gloves: '#fcd5b5', hat: 'spiky_blonde', weapon: 'coffee' },
      craig: isHero
        ? { coat: '#1d4ed8', pants: '#0f172a', gloves: '#1e3a8a', cape: '#2563eb', hat: 'chullo_craig', weapon: null, emblem: 'hero_c' }
        : { coat: '#1e40af', pants: '#1e293b', gloves: '#eab308', cape: '#1d4ed8', hat: 'chullo_craig', weapon: 'sword' },
      wendy: isHero
        ? { coat: '#db2777', pants: '#1e1b4b', gloves: '#38bdf8', mask: 'visor', hat: 'wendy_beret', weapon: 'phone' }
        : { coat: '#a855f7', pants: '#3b0764', gloves: '#fbcfe8', hat: 'wendy_beret', weapon: 'phone' },

      // Town NPCs & Shopkeepers
      randy: { coat: '#0d9488', pants: '#1e3a8a', gloves: '#fcd5b5', hat: 'black_hair', mustache: true },
      jimbo: { coat: '#65a30d', pants: '#422006', gloves: '#ea580c', hat: 'hunter_orange', weapon: 'rifle' },
      lu_kim: { coat: '#f8fafc', pants: '#1e293b', gloves: '#fcd5b5', hat: 'black_hair', mustache: true, emblem: 'tie' },
      al_gore: { coat: '#1e3a8a', pants: '#0f172a', gloves: '#fcd5b5', cape: '#dc2626', hat: 'black_hair', emblem: 'tie' },
      big_gay_al: { coat: '#ec4899', pants: '#7e22ce', gloves: '#fde047', hat: 'hero_hair', hairOverride: '#78350f' },
      father_maxi: { coat: '#18181b', pants: '#09090b', gloves: '#fcd5b5', hat: 'black_hair', emblem: 'collar' },
      mephesto: { coat: '#f1f5f9', pants: '#334155', gloves: '#94a3b8', hat: 'hunter_orange' },

      // Enemies & Bosses
      sixth_grader: { coat: '#991b1b', pants: '#1e293b', gloves: '#18181b', hat: 'headband', weapon: 'sword' },
      gnome: { coat: '#78350f', pants: '#3f3f46', gloves: '#d6d3d1', hat: 'gnome', weapon: null, skin: '#fed7aa' },
      chaos_minion: { coat: '#15803d', pants: '#1e293b', gloves: '#94a3b8', hat: 'chaos_helm', weapon: 'drill' },
      crab_person: { coat: '#e11d48', pants: '#9f1239', gloves: '#fb7185', hat: 'crown', weapon: 'claws', skin: '#fda4af' },
      raisins_girl: { coat: '#f97316', pants: '#ffffff', gloves: '#fcd5b5', hat: 'wendy_beret', weapon: null },
      vampire_kid: { coat: '#18181b', pants: '#09090b', gloves: '#e2e8f0', cape: '#7f1d1d', hat: 'black_hair', skin: '#e2e8f0' },
      manbearpig: { coat: '#92400e', pants: '#78350f', gloves: '#f472b6', hat: 'bear_ears', weapon: 'claws', skin: '#d97706' },
      mutant_clone: { coat: '#a21caf', pants: '#4a044e', gloves: '#f0abfc', hat: 'spiky_blonde', weapon: 'claws', skin: '#f5d0fe' },
      boss_chaos: { coat: '#4c1d95', pants: '#09090b', gloves: '#facc15', cape: '#dc2626', mask: 'coon', hat: 'wizard', weapon: 'stick', emblem: 'hero_c' }
    };
    return map[id] || map.sixth_grader;
  }

  drawBuilding(ctx, b, is8Bit = false) {
    this.ensurePattern(ctx);
    ctx.save();
    if (is8Bit) {
      // 8-Bit Retro Pixel Castle / House for Canada!
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(b.x + 8, b.y + 8, b.w, b.h);
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // Crenellations
      for (let cx = b.x; cx < b.x + b.w; cx += 28) {
        ctx.fillStyle = b.roofColor || '#991b1b';
        ctx.fillRect(cx, b.y - 16, 18, 16);
      }
      ctx.fillStyle = '#451a03';
      ctx.fillRect(b.x + b.w * 0.5 - 18, b.y + b.h - 46, 36, 46);
      if (b.label) {
        ctx.fillStyle = '#09090b';
        ctx.fillRect(b.x + b.w * 0.5 - 78, b.y + 10, 156, 22);
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, b.x + b.w * 0.5, b.y + 25);
      }
      ctx.restore();
      return;
    }

    // Building Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(b.x + 10, b.y + 12, b.w, b.h);

    // Wall
    this.paperShape(ctx, (c) => { c.rect(b.x, b.y, b.w, b.h); }, b.color);

    // Snow-topped Roof
    this.paperShape(ctx, (c) => {
      c.moveTo(b.x - 14, b.y + 4);
      c.lineTo(b.x + b.w * 0.5, b.y - 46);
      c.lineTo(b.x + b.w + 14, b.y + 4);
      c.closePath();
    }, b.roofColor || '#475569');

    // Snow Layer on Roof
    this.paperShape(ctx, (c) => {
      c.moveTo(b.x - 12, b.y + 1);
      c.lineTo(b.x + b.w * 0.5, b.y - 44);
      c.lineTo(b.x + b.w + 12, b.y + 1);
      c.lineTo(b.x + b.w * 0.5, b.y - 31);
      c.closePath();
    }, '#f8fafc', null, 1);

    // Door
    const doorX = b.x + b.w * 0.5 - 18;
    const doorY = b.y + b.h - 52;
    this.paperShape(ctx, (c) => { c.rect(doorX, doorY, 36, 52); }, '#451a03');
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(doorX + 29, doorY + 28, 3, 0, Math.PI * 2); ctx.fill();

    // Windows
    const winPositions = [b.x + 22, b.x + b.w - 58];
    winPositions.forEach((wx) => {
      if (b.w > 130) {
        this.paperShape(ctx, (c) => { c.rect(wx, b.y + 32, 36, 34); }, '#fef08a');
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(wx, b.y + 32, 36, 34);
        ctx.beginPath();
        ctx.moveTo(wx + 18, b.y + 32); ctx.lineTo(wx + 18, b.y + 66);
        ctx.moveTo(wx, b.y + 49); ctx.lineTo(wx + 36, b.y + 49);
        ctx.stroke();
      }
    });

    // Signboard
    if (b.label) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.beginPath();
      ctx.roundRect(b.x + b.w * 0.5 - 78, b.y + 6, 156, 22, 5);
      ctx.fill();
      ctx.strokeStyle = b.isShop ? '#4ade80' : '#facc15';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = b.isShop ? '#86efac' : '#fef08a';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + 21);
    }
    ctx.restore();
  }

  drawPineTree(ctx, x, y, scale = 1, is8Bit = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (is8Bit) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-6, -16, 12, 16);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(-24, -32, 48, 16);
      ctx.fillRect(-18, -48, 36, 16);
      ctx.fillRect(-10, -62, 20, 14);
      ctx.restore();
      return;
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath(); ctx.ellipse(0, 4, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
    this.paperShape(ctx, (c) => { c.rect(-6, -18, 12, 20); }, '#5c2d0c');
    const tiers = [
      { y: -14, w: 34, h: 32, col: '#14532d' },
      { y: -34, w: 27, h: 28, col: '#166534' },
      { y: -52, w: 19, h: 24, col: '#15803d' }
    ];
    tiers.forEach((t) => {
      this.paperShape(ctx, (c) => {
        c.moveTo(-t.w, t.y); c.lineTo(t.w, t.y); c.lineTo(0, t.y - t.h); c.closePath();
      }, t.col);
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.moveTo(-t.w * 0.45, t.y - t.h * 0.55);
      ctx.lineTo(t.w * 0.45, t.y - t.h * 0.55);
      ctx.lineTo(0, t.y - t.h);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }
}

window.PaperArt = new PaperRenderer();

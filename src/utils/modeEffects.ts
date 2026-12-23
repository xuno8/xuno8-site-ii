// Both effects cover the entire viewport at 0.5, including when a drag reverses.
const TAU = Math.PI * 2;
type Point = [number, number];
type Color = [number, number, number];
const ice: Color = [122, 207, 255];
const honey: Color = [255, 185, 116];

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (x: number, a: number, b: number) => clamp((x - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out = (x: number) => 1 - (1 - x) ** 3;
const rgba = (color: Color, alpha = 1) => 'rgba(' + color.join(',') + ',' + clamp(alpha) + ')';

function blend(a: Color, b: Color, t: number): Color {
  return [0, 1, 2].map((i) => Math.round(mix(a[i], b[i], t))) as Color;
}

export function getCover(t: number, iris: boolean) {
  if (iris)
    return t <= 0.5 ? smooth(between(t, 0.112, 0.468)) : 1 - smooth(between(t, 0.524, 0.984));
  return t <= 0.5 ? ease(between(t, 0.01, 0.356)) : 1 - out(between(t, 0.613, 1));
}

export function createModeEffects(ctx: CanvasRenderingContext2D) {
  const canvas = ctx.canvas;
  let w = 0,
    h = 0,
    cx = 0,
    cy = 0,
    rmax = 0;
  let grain: CanvasPattern | null = null;

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    cx = w / 2;
    cy = h / 2;
    rmax = Math.hypot(cx, cy);
    // Bound the canvas work on high-DPI monitors.
    const scale = Math.min(window.devicePixelRatio || 1, 2, 2020 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }
  function gradient(x: number, y: number, endX: number, endY: number, stops: [number, string][]) {
    const g = ctx.createLinearGradient(x, y, endX, endY);
    stops.forEach(([at, col]) => g.addColorStop(at, col));
    return g;
  }
  function fill(
    x: number,
    y: number,
    width: number,
    height: number,
    color: string | CanvasGradient | CanvasPattern,
  ) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }
  function outline(x1: number, y1: number, x2: number, y2: number, color: string, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function glow(x: number, y: number, rx: number, ry: number, color: string, strength = 1) {
    if (rx < 0.25 || ry < 0.25 || strength <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    ctx.globalAlpha *= clamp(strength);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    fill(-1, -1, 2, 2, g);
    ctx.restore();
  }
  function circle(x: number, y: number, r: number, color: string, thickness = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
  }

  function clear() {
    ctx.clearRect(0, 0, w, h);
  }
  function preview(isCamera: boolean, amount: number) {
    clear();
    if (isCamera) drawFocus(amount, amount);
    else {
      outline(cx - 34 * amount, cy, cx + 34 * amount, cy, rgba(honey, 0.76 * amount), 1);
      glow(cx, cy, 56, 6, rgba(honey, 0.22), amount);
    }
  }

  function drawFocus(v: number, alpha: number) {
    if (alpha < 0.004) return;
    const sz = Math.min(67, Math.max(35, Math.min(w, h) * 0.068)),
      d = sz * mix(1.63, 1, v);
    const color = rgba(
      blend([219, 236, 255], [159, 241, 217], smooth(between(v, 0.76, 0.98))),
      0.93,
    );
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = clamp(alpha);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let n = 0; n < 4; n++) {
      const l = 0.29 * d;
      ctx.beginPath();
      ctx.moveTo(-d, -d + l);
      ctx.lineTo(-d, -d + 3);
      ctx.quadraticCurveTo(-d, -d, -d + 3, -d);
      ctx.lineTo(-d + l, -d);
      ctx.stroke();
      outline(0, -d, 0, -d + 5, color, 0.85);
      ctx.rotate(TAU / 4);
    }
    circle(0, 0, 4 + 6 * (1 - v), color, 1.15);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 1.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  function drawIris(t: number, shut: number, held: number) {
    const fade = smooth(between(t, 0.305, 0.65)),
      steel = blend([66, 79, 99], [89, 82, 76], fade);
    const bladeCount = 9,
      step = TAU / bladeCount,
      spin = 0.06 + shut * 0.79 + Math.sin((t - 0.5) * Math.PI) * 0.14;
    const radius = ((rmax + 4) / Math.cos(step / 2)) * (1 - shut);
    const tint = blend(ice, honey, fade);
    if (shut > 0) {
      grainTexture();
      // Adjacent blades share a curved seam from each inner vertex to its outer tip.
      const vertices: Point[] = [],
        tips: Point[] = [],
        controls: Point[] = [],
        rims: Point[] = [],
        directions: number[] = [];
      for (let k = 0; k < bladeCount; k++) {
        const b = spin + k * step,
          dir = b + Math.PI / 2 - step / 2 + 0.148;
        const x = cx + radius * Math.cos(b),
          y = cy + radius * Math.sin(b);
        vertices.push([x, y]);
        directions.push(dir);
        controls.push([x + Math.cos(dir) * rmax * 0.59, y + Math.sin(dir) * rmax * 0.59]);
        tips.push([x + Math.cos(dir + 0.25) * rmax * 1.93, y + Math.sin(dir + 0.25) * rmax * 1.93]);
        const inside = b + step / 2;
        rims.push([cx + radius * 0.985 * Math.cos(inside), cy + radius * 0.985 * Math.sin(inside)]);
      }
      ctx.save();
      // An even-odd diaphragm masks the entire previous scene before the next one is made visible.
      const backing = new Path2D();
      backing.rect(-2, -2, w + 4, h + 4);
      backing.moveTo(...vertices[0]);
      for (let k = 0; k < bladeCount; k++)
        backing.quadraticCurveTo(...rims[k], ...vertices[(k + 1) % bladeCount]);
      backing.closePath();
      ctx.fillStyle = '#0b0c11';
      ctx.fill(backing, 'evenodd');
      // Shade the overlapping faces before drawing their edges.
      for (let k = 0; k < bladeCount; k++) {
        const j = (k + 1) % bladeCount,
          [x, y] = vertices[k],
          [nextX, nextY] = vertices[j],
          dir = directions[k];
        const depth = rmax * 0.52,
          dx = -Math.sin(dir) * depth,
          dy = Math.cos(dir) * depth;
        const g = gradient(x, y, x + dx, y + dy, [
          [0, '#080a0e'],
          [0.033, '#14161b'],
          [0.16, rgba(steel, 0.52)],
          [0.68, rgba(steel, 0.29)],
          [1, '#0c0e13'],
        ]);
        const slice = new Path2D();
        slice.moveTo(x, y);
        slice.quadraticCurveTo(...rims[k], nextX, nextY);
        slice.quadraticCurveTo(...controls[j], ...tips[j]);
        slice.lineTo(...tips[k]);
        slice.quadraticCurveTo(...controls[k], x, y);
        slice.closePath();
        ctx.fillStyle = g;
        ctx.fill(slice);
        const lambert = 0.5 + 0.5 * Math.cos(dir + 1.63);
        const g2 = gradient(
          x + dx * 0.35,
          y + dy * 0.35,
          x + dx * 0.35 + Math.cos(dir) * rmax * 0.99,
          y + dy * 0.35 + Math.sin(dir) * rmax * 0.99,
          [
            [0, rgba(steel, 0.13 + 0.22 * lambert)],
            [0.2, rgba(steel, 0.24 * lambert)],
            [1, '#00000064'],
          ],
        );
        ctx.fillStyle = g2;
        ctx.fill(slice);
        // The neighboring leaf casts a thin, tapering shadow all along its curved edge.
        ctx.save();
        ctx.clip(slice);
        const edge = new Path2D();
        edge.moveTo(x, y);
        edge.quadraticCurveTo(...controls[k], ...tips[k]);
        for (const [s, a] of [
          [26, 0.08],
          [13, 0.14],
          [6, 0.27],
          [2, 0.45],
        ]) {
          ctx.lineWidth = s;
          ctx.strokeStyle = 'rgba(0,0,0,' + a + ')';
          ctx.stroke(edge);
        }
        ctx.restore();
      }
      for (let k = 0; k < bladeCount; k++) {
        const j = (k + 1) % bladeCount,
          [x, y] = vertices[k],
          [nextX, nextY] = vertices[j],
          dir = directions[k];
        const seam = new Path2D();
        seam.moveTo(x, y);
        seam.quadraticCurveTo(...controls[k], ...tips[k]);
        ctx.lineWidth = 1.65;
        ctx.strokeStyle = '#03060a';
        ctx.stroke(seam);
        ctx.save();
        ctx.translate(1.31 * Math.sin(dir), -1.31 * Math.cos(dir));
        const a = 0.5 + 0.5 * Math.cos(dir + 1.1);
        ctx.lineWidth = 1.05;
        ctx.strokeStyle = gradient(x, y, ...tips[k], [
          [0, rgba(tint, 0.09 + a * 0.32)],
          [0.095, rgba([232, 238, 255], 0.13 + a * 0.34)],
          [0.48, rgba(tint, 0.045 + a * 0.1)],
          [1, rgba(tint, 0)],
        ]);
        ctx.stroke(seam);
        ctx.restore();
        if (radius > 1) {
          const rim = new Path2D();
          rim.moveTo(x, y);
          rim.quadraticCurveTo(...rims[k], nextX, nextY);
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#04080dba';
          ctx.stroke(rim);
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = gradient(x, y, nextX, nextY, [
            [0, rgba(tint, 0.35)],
            [0.34, rgba([251, 251, 254], 0.68)],
            [1, rgba(tint, 0.14 + 0.42 * a)],
          ]);
          ctx.stroke(rim);
        }
      }
      ctx.save();
      ctx.clip(backing, 'evenodd');
      const shade = ctx.createRadialGradient(cx, cy, 0, cx, cy, rmax);
      shade.addColorStop(0, '#03050a28');
      shade.addColorStop(0.42, '#03050a12');
      shade.addColorStop(1, '#000209a3');
      fill(0, 0, w, h, shade);
      // Faint machining marks catch the rim light as it turns.
      const offset = rmax * 0.021;
      for (let i = 0; i < 4; i++)
        circle(cx, cy, radius + offset + i * 2.35, rgba(tint, 0.038 + 0.016 * (i % 2)), 0.9);
      const specAngle = spin * 1.14 + 2.97;
      glow(
        cx + Math.cos(specAngle) * rmax * 0.54,
        cy + Math.sin(specAngle) * rmax * 0.5,
        rmax * 0.55,
        rmax * 0.47,
        rgba(tint, 0.088),
        shut,
      );
      if (grain) {
        ctx.globalAlpha = 0.037;
        fill(0, 0, w, h, grain);
      }
      ctx.restore();
      ctx.restore();
    }

    drawFocus(
      mix(held, 1, out(between(t, 0, 0.186))),
      mix(held, 1, between(t, 0, 0.078)) * (1 - between(t, 0.234, 0.36)),
    );
    if (t > 0.515 && t < 0.96) {
      const v = Math.sin(Math.PI * between(t, 0.52, 0.96));
      glow(
        cx - radius * 0.48,
        cy - radius * 0.32,
        Math.min(w * 0.43, radius * 0.85),
        Math.min(h * 0.37, radius * 0.7),
        '#ffe0ab36',
        v,
      );
    }
  }

  function grainTexture() {
    if (grain) return;
    const sample = document.createElement('canvas');
    sample.width = sample.height = 144;
    const g = sample.getContext('2d');
    if (!g) return;
    const pixels = g.createImageData(144, 144);
    let state = 14;
    for (let i = 0; i < pixels.data.length; i += 4) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const luminance = state >>> 24;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = luminance;
      pixels.data[i + 3] = 255;
    }
    g.putImageData(pixels, 0, 0);
    grain = ctx.createPattern(sample, 'repeat');
  }
  function drawCrt(t: number, height: number) {
    const width = t > 0.5 ? out(between(t, 0.506, 0.667)) : 1 - smooth(between(t, 0.331, 0.491));
    const pulse = Math.sin(Math.PI * t) ** 2;
    const vivid = clamp(Math.min(between(t, 0, 0.145), 1 - between(t, 0.795, 1)));
    const tone = blend(honey, ice, smooth(between(t, 0.435, 0.565)));
    const rx = cx * width,
      ry = cy * height;
    const black = '#030508';
    const bend = Math.min(ry * 0.25, 7 * vivid);
    if (height > 0) {
      ctx.save();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, cy + side * (cy + 1));
        ctx.lineTo(0, cy + side * (ry - bend));
        ctx.quadraticCurveTo(cx, cy + side * (ry + bend), w, cy + side * (ry - bend));
        ctx.lineTo(w, cy + side * (cy + 1));
        ctx.closePath();
        ctx.fillStyle = black;
        ctx.fill();
      }
      ctx.restore();
      if (vivid > 0.01) {
        const shift = (t * 150) % 3.5;
        for (let y = cy - ry + shift; y < cy + ry; y += 3.5)
          fill(0, y, w, 0.98, 'rgba(2,6,11,' + vivid * 0.38 + ')');
        const shade = ctx.createRadialGradient(cx, cy, 0, cx, cy, rmax);
        shade.addColorStop(0, rgba(tone, 0.035 * vivid));
        shade.addColorStop(1, 'rgba(0,0,0,' + 0.67 * vivid + ')');
        fill(0, cy - ry, w, 2 * ry, shade);
      }
    } else fill(0, 0, w, h, black);
    if (vivid <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = vivid;
    const x = cx - rx,
      endX = cx + rx,
      strength = Math.pow(1 - height, 4);
    if (rx > 0.1) {
      // The front and back edges merge into one line before contracting to a dot.
      const edges = ry < 1.4 ? [0] : [-1, 1];
      for (const side of edges) {
        const y = cy + side * ry,
          b = side * bend;
        const stripe = new Path2D();
        stripe.moveTo(x, y - b);
        stripe.quadraticCurveTo(cx, y + b, endX, y - b);
        for (const [size, a] of [
          [33, 0.045],
          [14, 0.082],
          [5, 0.28],
          [2, 0.84],
          [0.9, 1],
        ]) {
          ctx.lineWidth = size;
          ctx.strokeStyle = gradient(x, y, endX, y, [
            [0, rgba(tone, a * 0.18)],
            [0.08, rgba(tone, a * 0.44)],
            [0.5, rgba(size <= 1 ? [241, 249, 255] : tone, a)],
            [0.92, rgba(tone, a * 0.44)],
            [1, rgba(tone, a * 0.18)],
          ]);
          ctx.stroke(stripe);
        }
        if (bend > 0.4) {
          ctx.save();
          ctx.translate(0, side * 2.4);
          ctx.lineWidth = 0.75;
          ctx.strokeStyle = rgba(side < 0 ? [172, 104, 246] : [82, 198, 237], 0.52);
          ctx.stroke(stripe);
          ctx.restore();
        }
      }
    }
    glow(cx, cy, rx * 0.92, 19 + 12 * pulse, rgba(tone, 0.33), strength);
    const pinch = 1 - smooth(clamp(Math.abs(t - 0.5) / 0.133));
    glow(cx, cy, Math.min(185, w * 0.32), 5, rgba(tone, 0.88), pinch);
    glow(cx, cy, 41, 37, rgba(tone, 0.78), pinch);
    glow(cx, cy, 13, 12, '#ffffff', pinch);
    if (pinch > 0.01) {
      ctx.fillStyle = rgba([247, 253, 255], pinch);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 5 * pinch, 2.1 * pinch, 0, 0, TAU);
      ctx.fill();
    }
    if (t > 0.73) {
      const s = between(t, 0.73, 1),
        y = h * s;
      fill(
        0,
        y - 90,
        w,
        90,
        gradient(0, y - 90, 0, y, [
          [0, rgba(ice, 0)],
          [1, rgba(ice, 0.06 * (1 - s))],
        ]),
      );
      outline(0, y, w, y, rgba(ice, 0.23 * (1 - s)));
    }
    ctx.restore();
  }

  function render(progress: number, iris: boolean, cover: number, held: number) {
    clear();
    if (iris) drawIris(progress, cover, held);
    else drawCrt(progress, 1 - cover);
  }
  return { resize, preview, render };
}

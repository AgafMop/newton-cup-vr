// Boards for the stages: a choice board (rows of chips + a big button) at a fixed spot left of the lane, the task
// card, the scoreboard, toasts, the "eyes on the teacher" curtain. One action at a time: what to press glows.
import * as THREE from 'three';

export const BOARD_POS = new THREE.Vector3(-0.64, 1.3, 0.08);      // front-left of the player, within ~35° of the lane
const LOOK_AT = new THREE.Vector3(0, 1.55, 1.15);
const VIEW = 1.2, PPM = 950;

/** A choice board: title, rows of chips (single or multi choice), one submit button. */
export function choiceBoard(ctx, { title, rows = [], submit = 'אישור', onSubmit, width = 0.92 }) {
  const { ui, engine } = ctx;
  const group = new THREE.Group(); group.name = 'board';
  const parts = [];
  const values = rows.map(r => (r.multi ? new Set(r.value || []) : r.value ?? null));
  const chipH = 0.085, gap = 0.018, titleH = 0.1, labelH = 0.05;
  let y = 0;

  const head = ui.panel({
    w: width, h: titleH, ppm: PPM, viewDist: VIEW, name: `boardTitle:${title}`,
    draw(g, W, H) { g.fillStyle = '#ffffff'; ui.fitText(g, title, { x: W * 0.03, y: 4, w: W * 0.94, h: H - 8, maxPx: 52, minPx: ui.minPx(PPM, VIEW), font: ui.FONT, weight: 800 }); },
  });
  head.mesh.position.set(0, y - titleH / 2, 0.003); group.add(head.mesh); parts.push(head);
  y -= titleH + gap;

  const btn = ui.button3d(submit, () => {
    if (!ready()) return;
    ctx.sound?.click?.();
    onSubmit?.(rows.map((r, i) => (r.multi ? [...values[i]] : values[i])));
  }, { w: 0.34, h: 0.085, viewDist: VIEW });

  const ready = () => rows.every((r, i) => (r.multi ? values[i].size >= (r.min ?? 1) : values[i] !== null));
  const refreshBtn = () => btn.setEnabled(ready());

  rows.forEach((r, i) => {
    if (r.label) {
      const lab = ui.panel({
        w: width, h: labelH, ppm: PPM, viewDist: VIEW, name: `boardLabel:${r.label}`,
        draw(g, W, H) { g.fillStyle = '#b9b0d8'; ui.fitText(g, r.label, { x: W * 0.03, y: 2, w: W * 0.94, h: H - 4, maxPx: 34, minPx: ui.minPx(PPM, VIEW), font: ui.FONT, weight: 600, align: 'right' }); },
      });
      lab.mesh.position.set(0, y - labelH / 2, 0.003); group.add(lab.mesh); parts.push(lab);
      y -= labelH + 0.006;
    }
    const n = r.options.length, perRow = r.perRow || Math.min(n, 4);
    const cw = (width - gap * (perRow - 1)) / perRow;
    const chips = [];
    r.options.forEach((o, k) => {
      const col = k % perRow, line = Math.floor(k / perRow);
      const c = ui.card({
        w: cw, h: chipH, label: o.label, icon: o.icon, viewDist: VIEW, name: `chip:${r.id || i}`,
        onSelect: () => {
          if (r.multi) { values[i].has(o.id) ? values[i].delete(o.id) : values[i].add(o.id); }
          else values[i] = o.id;
          chips.forEach(({ card, id }) => card.setState((r.multi ? values[i].has(id) : values[i] === id) ? 'sel' : 'idle'));
          ctx.sound?.click?.();
          refreshBtn();
        },
      });
      // RTL: the first option on the right
      c.mesh.position.set(width / 2 - cw / 2 - col * (cw + gap), y - chipH / 2 - line * (chipH + gap), 0.003);
      group.add(c.mesh); parts.push(c); chips.push({ card: c, id: o.id });
      if (r.multi ? values[i].has(o.id) : values[i] === o.id) c.setState('sel');
    });
    y -= Math.ceil(n / perRow) * (chipH + gap) + gap;
  });

  btn.mesh.position.set(0, y - 0.05, 0.003); group.add(btn.mesh); parts.push(btn);
  y -= 0.1 + gap;
  refreshBtn();

  const h = -y + 0.04;
  const bg = ui.panel({          // the backing slab, made once the height is known (no stretched corners)
    w: width + 0.06, h, ppm: 300, viewDist: VIEW, name: 'boardBg', realWorld: true,
    draw(g, W, H) { ui.rr(g, 2, 2, W - 4, H - 4, 18); g.fillStyle = '#100b26'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#2ff3e0'; g.stroke(); },
  });
  bg.mesh.material.transparent = false;
  bg.mesh.position.set(0, -h / 2 + 0.02, 0);
  group.add(bg.mesh);
  group.position.copy(BOARD_POS); group.position.y += h / 2 - 0.25;
  group.lookAt(LOOK_AT.x, group.position.y, LOOK_AT.z);
  engine.scene.add(group);
  ctx.tourPending = (ctx.tourPending || 0) + 1;
  return {
    group, button: btn,
    /** Tests: pick options by id per row, then press the button. */
    auto(choice) { choice.forEach((v, i) => { values[i] = rows[i].multi ? new Set(v) : v; }); refreshBtn(); btn.mesh && onSubmit?.(rows.map((r, i) => (r.multi ? [...values[i]] : values[i]))); },
    dispose() { parts.forEach(p => p.dispose()); bg.dispose(); group.removeFromParent(); },
  };
}

/** A read-only board at the same spot (a table, a message). draw(g, W, H). */
export function infoBoard(ctx, { name, w = 0.92, h = 0.62, draw, pos = BOARD_POS, ppm = PPM }) {
  const { ui, engine } = ctx;
  const p = ui.panel({ w, h, ppm, viewDist: VIEW, name, draw(g, W, H, ...a) { ui.rr(g, 3, 3, W - 6, H - 6, 22); g.fillStyle = '#100b26'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#2ff3e0'; g.stroke(); draw(g, W, H, ...a); } });
  p.mesh.material.transparent = false; p.mesh.material.alphaTest = 0.5;
  p.mesh.position.copy(pos);
  p.mesh.lookAt(LOOK_AT.x, pos.y, LOOK_AT.z);
  engine.scene.add(p.mesh);
  return p;
}

/** A big action button (the machine, "ready"), at the board spot. */
export function bigButton(ctx, label, onPress, { pos = BOARD_POS, w = 0.5, h = 0.12 } = {}) {
  const b = ctx.ui.button3d(label, () => { ctx.sound?.click?.(); onPress(); }, { w, h, viewDist: VIEW });
  b.mesh.position.copy(pos);
  b.mesh.lookAt(LOOK_AT.x, pos.y, LOOK_AT.z);
  ctx.engine.scene.add(b.mesh);
  return b;
}

export const num = v => `⁦${v}⁩`;

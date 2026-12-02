// The teacher screen: lanes, the stage's task card and what to tell the class, the class graph, the controls.
import { STAGE_NAMES, TEACHER_TIPS, taskCard } from '/src/game/taskCards.js';

const $ = id => document.getElementById(id);
const socket = window.io({ transports: ['websocket'] });
let lanes = [], eyes = false;

function login(key) {
  socket.emit('host:hello', key, res => {
    if (!res?.ok) { $('loginErr').hidden = false; return; }
    try { sessionStorage.setItem('nc.hostKey', key); } catch { /* private window */ }
    $('login').hidden = true; $('app').hidden = false; $('controls').hidden = false;
    lanes = res.lanes; render();
  });
}
$('loginForm').addEventListener('submit', e => { e.preventDefault(); login($('key').value); });
// a one-click link may carry the key in the #fragment (never sent to a server, never logged); it is cleared at once
const urlKey = new URLSearchParams(location.hash.slice(1)).get('key');
if (urlKey) history.replaceState(null, '', location.pathname);
let stored = null; try { stored = sessionStorage.getItem('nc.hostKey'); } catch { /* */ }
socket.on('connect', () => { const k = urlKey || stored; if (k) login(k); });
socket.on('host:state', l => { lanes = l; render(); });

$('next').addEventListener('click', () => socket.emit('host:cmd', { cmd: 'next' }));
$('eyes').addEventListener('click', () => { eyes = !eyes; document.body.classList.toggle('eyes', eyes); socket.emit('host:cmd', { cmd: 'eyes', arg: eyes }); });
$('restart').addEventListener('click', () => { if (confirm('להתחיל את המשחק מההתחלה בכל המסלולים?')) socket.emit('host:cmd', { cmd: 'restart' }); });

function commonStage() {
  const count = {};
  for (const l of lanes) count[l.stage] = (count[l.stage] || 0) + 1;
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || 'lobby';
}

function render() {
  const stage = commonStage();
  $('stageName').textContent = STAGE_NAMES[stage] || '';
  const card = taskCard({ stage, [stage]: null }, null);
  $('task').replaceChildren();
  for (const [cls, text] of [['what', card.what], ['how', card.how], ['why', card.why], ['tip', `למורה: ${TEACHER_TIPS[stage] || ''}`]]) {
    const d = document.createElement('div'); d.className = cls; d.textContent = text; $('task').append(d);
  }
  $('lanes').replaceChildren(...lanes.map(l => {
    const el = document.createElement('article'); el.className = 'lane';
    const h = document.createElement('h3'); h.textContent = `מסלול ${l.lane}`;
    const sm = document.createElement('small'); sm.textContent = STAGE_NAMES[l.stage] || ''; h.append(sm);
    const ol = document.createElement('ol');
    for (const p of [...l.players].sort((a, b) => b.score - a.score)) {
      const li = document.createElement('li'); if (!p.connected) li.className = 'off';
      const n = document.createElement('span'); n.className = 'n';
      const dot = document.createElement('i'); dot.className = 'dot'; dot.style.background = p.color;
      n.append(dot, document.createTextNode(p.name + (p.bot ? ' 🤖' : '')));
      const b = document.createElement('b'); b.textContent = String(p.score);
      li.append(n, b); ol.append(li);
    }
    el.append(h, ol); return el;
  }));
  drawGraph(stage);
}

function drawGraph(stage) {
  const c = $('graph'), g = c.getContext('2d'), W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  const pad = { l: 70, r: 24, t: 20, b: 56 };
  const axes = (xl, yl, xmax, ymax, xticks) => {
    g.strokeStyle = '#5b4f8a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(pad.l, pad.t); g.lineTo(pad.l, H - pad.b); g.lineTo(W - pad.r, H - pad.b); g.stroke();
    g.fillStyle = '#b9b0d8'; g.font = '600 18px Heebo'; g.textAlign = 'center';
    g.fillText(xl, (W + pad.l) / 2, H - 12);
    g.save(); g.translate(20, (H - pad.b) / 2); g.rotate(-Math.PI / 2); g.fillText(yl, 0, 0); g.restore();
    for (const [v, label] of xticks) g.fillText(label, X(v, xmax), H - pad.b + 24);
    for (let k = 0; k <= 4; k++) { const v = (ymax * k) / 4; g.fillText(v.toFixed(0), pad.l - 30, Y(v, ymax) + 6); }
  };
  const X = (v, max) => pad.l + (v / max) * (W - pad.l - pad.r);       // x grows to the right, even in RTL
  const Y = (v, max) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  if (stage === 'lab2') {
    $('graphTitle').textContent = 'מעבדה 2: מהירות ליד הפינים לפי משטח (מ׳/ש׳)';
    const order = ['ice', 'oil', 'dry', 'carpet'], names = { ice: 'קרח', oil: 'שמן', dry: 'עץ יבש', carpet: 'שטיח' };
    const rows = lanes.flatMap(l => l.lab2);
    axes('משטח', 'מהירות ליד הפינים', 5, 7, order.map((s, i) => [i + 1, names[s]]));
    order.forEach((s, i) => {
      const v = rows.filter(r => r.surface === s).map(r => r.g2);
      if (!v.length) return;
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      g.fillStyle = '#2ff3e0'; g.fillRect(X(i + 1, 5) - 30, Y(m, 7), 60, Y(0, 7) - Y(m, 7));
    });
    return;
  }
  if (stage === 'lab3') {
    $('graphTitle').textContent = 'מעבדה 3: כמה הכדור סטה מהקו אחרי הפגיעה (מעלות)';
    axes('מסת הכדור (ק״ג)', 'סטייה', 10, 20, [2, 4, 6, 8].map(m => [m, String(m)]));
    for (const r of lanes.flatMap(l => l.lab3)) { g.fillStyle = '#ffb43a'; g.beginPath(); g.arc(X(r.mass, 10), Y(Math.min(20, r.deflection), 20), 7, 0, Math.PI * 2); g.fill(); }
    return;
  }
  $('graphTitle').textContent = 'מעבדה 1: מהירות לפי מסה, באותה דחיפה (כל הכיתה)';
  axes('מסת הכדור (ק״ג)', 'מהירות (מ׳/ש׳)', 10, 14, [2, 4, 6, 8].map(m => [m, String(m)]));
  const runs = lanes.flatMap(l => l.lab1);
  for (const r of runs) {
    g.fillStyle = r.struck ? 'rgba(255,180,58,.35)' : '#ff3fa4';
    g.beginPath(); g.arc(X(r.mass, 10), Y(Math.min(14, r.v), 14), r.struck ? 5 : 7, 0, Math.PI * 2); g.fill();
  }
  if (runs.length > 6) {          // the model curve v = 24 / m appears once there is data
    g.strokeStyle = 'rgba(47,243,224,.8)'; g.lineWidth = 3; g.beginPath();
    for (let m = 1.8; m <= 9.5; m += 0.1) { const x = X(m, 10), y = Y(Math.min(14, 24 / m), 14); if (m === 1.8) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
  }
}

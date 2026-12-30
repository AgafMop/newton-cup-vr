// What each stage shows and asks, in the headset. Each view: { update(state), dispose() }.
// Everything to read is on the TV over the lane; a board near the player opens only to answer a question.
// Boards are rebuilt only when what they ask changes (a "slot" per spot). Under ?auto every board answers itself.
import { choiceBoard, bigButton, num } from './kit.js';
import { LAB_MASSES, lab1Means } from '../game/stages/lab1.js';
import { SURFACE_ORDER } from '../game/stages/lab2.js';
import { CARDS } from '../game/stages/tournament.js';
import { BALLS } from '../game/model.js';
import { createChannels } from '../world/channels.js';
import { labShot } from '../play/labShot.js';
import { askMood } from '../ui/smileysLab.js';

const SURF_NAME = { ice: 'קרח', oil: 'שמן', dry: 'עץ יבש', carpet: 'שטיח' };
const BALL_NAME = Object.fromEntries(BALLS.map(b => [b.id, `${b.label} · ${b.mass} ק״ג`]));
const CONF = { id: 'conf', label: 'כמה אתם בטוחים?', options: [{ id: 'sure', label: 'בטוח/ה' }, { id: 'think', label: 'חושב/ת' }, { id: 'guess', label: 'מנחש/ת' }] };

function slot() {
  let key = null, obj = null;
  return {
    set(k, make) { if (k === key) return obj; obj?.dispose?.(); key = k; obj = make ? make() : null; return obj; },
    dispose() { obj?.dispose?.(); obj = null; key = null; },
  };
}

// small line icons for graph choices
const graphIcon = kind => (g, x, y, w, h) => {
  g.strokeStyle = '#b9b0d8'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(x + w * 0.15, y + h * 0.1); g.lineTo(x + w * 0.15, y + h * 0.9); g.lineTo(x + w * 0.9, y + h * 0.9); g.stroke();
  g.strokeStyle = '#ff3fa4'; g.lineWidth = 7; g.beginPath();
  if (kind === 'down') { g.moveTo(x + w * 0.2, y + h * 0.15); g.quadraticCurveTo(x + w * 0.35, y + h * 0.75, x + w * 0.88, y + h * 0.8); }
  if (kind === 'up') { g.moveTo(x + w * 0.2, y + h * 0.82); g.lineTo(x + w * 0.88, y + h * 0.18); }
  if (kind === 'flat') { g.moveTo(x + w * 0.2, y + h * 0.5); g.lineTo(x + w * 0.88, y + h * 0.5); }
  g.stroke();
};

/** Ask with a board; under ?auto answer it after a beat. */
function ask(ctx, opts, autoChoice) {
  const b = choiceBoard(ctx, opts);
  if (ctx.auto && autoChoice) setTimeout(() => b.auto(autoChoice), 350);
  return b;
}

/** A message (waiting, a result, a stage's last word): the top of the TV. */
const note = (ctx, _name, lines) => ctx.tv.note(lines);

// ---------------------------------------------------------------- lobby
function lobby(ctx, session) {
  const s = slot();
  return {
    update(st) {
      const me = session.mine;
      if (!me) return;
      if (me.ready) s.set('wait', () => note(ctx, 'lobbyWait', ['מחכים לשאר השחקנים…', 'בינתיים אפשר לזרוק כדור לאימון']));
      else s.set('ready', () => ask(ctx, { title: 'מוכנים לשחק?', rows: [], submit: 'מוכנים!', onSubmit: () => session.act({ type: 'ready' }) }, []));
    },
    dispose() { s.dispose(); },
  };
}

// ---------------------------------------------------------------- warm-up & tournament (turns + bets)
function turnView(stage) {
  return (ctx, session) => {
    const s = slot(), banner = slot();
    let myTurnKey = null;
    return {
      update(st) {
        const t = st[stage]; if (!t) return;
        const me = session.me;
        if (stage === 'tournament') {
          const card = CARDS[t.cards[t.round]];
          ctx.setLaneConfig?.(card ? { surface: card.surface || 'oil', g: card.g || 9.8, pinMass: card.pinMass || 1.53 } : {});
          banner.set(`card:${t.round}`, () => card && ctx.tv.strip(`קלף ${card.title}: ${card.line}`));
        }
        if (t.phase === 'reflect') {
          if (t.reflect?.[me]) return s.set('reflected', () => note(ctx, 'reflected', ['נרשם!', 'זריקה אחת יכולה להטעות: צריך כמה מדידות']));
          return s.set('reflect', () => ask(ctx, {
            title: 'סטרייק אחד מוכיח שהכדור הזה הכי טוב?',
            rows: [{ id: 'a', options: [{ id: 'one-proves', label: 'כן, ראינו!' }, { id: 'need-more', label: 'לא, צריך עוד זריקות' }], perRow: 2 }],
            submit: 'זו התשובה שלי', onSubmit: ([answer]) => session.act({ type: 'reflect', answer }),
          }, ['need-more']));
        }
        if (t.phase === 'done') return s.set('done', () => note(ctx, 'turnsDone', ['כל הכבוד!', 'מחכים לשלב הבא']));
        if (t.phase === 'result' && t.last) {
          const who = session.player(t.last.by)?.name || '';
          const mine = t.last.bets?.[me];
          return s.set(`res:${st.version}`, () => note(ctx, 'turnResult', [
            `${who}: ${num(t.last.pins)} פינים`,
            mine ? (mine.right ? `ההימור שלך צדק! ${num(mine.points > 0 ? '+' + mine.points : mine.points)}` : 'ההימור שלך לא צדק הפעם') : (t.last.by === me ? 'הזריקה שלך' : 'לא הימרת'),
          ]));
        }
        if (t.phase === 'bet' || t.phase === 'rolling') {
          if (t.turn === me) {
            s.set('myturn'); // the task screen already explains the throw, keep the lane clear
            const key = `${stage}:${st.version}`;
            if (ctx.auto && t.phase === 'bet' && myTurnKey !== `${stage}:${t.turn}:${Object.keys(t.thrown || t.done || {}).length}`) {
              myTurnKey = `${stage}:${t.turn}:${Object.keys(t.thrown || t.done || {}).length}`;
              // the lane may still be resetting from the last throw: try again until it's thrown
              const attempt = async () => {
                const now = session.state[stage];
                if (session.state.stage !== stage || now?.turn !== me || now.phase !== 'bet') return;
                const r = await ctx.throws.throwPower(0.8, 'heavy-small', 0);
                if (r?.kind === 'busy' || r?.kind === 'refused') setTimeout(attempt, 800);
              };
              setTimeout(attempt, 400);
            }
            return key;
          }
          if (t.bets?.[me]) {
            const b = t.bets[me];
            return s.set('betdone', () => note(ctx, 'betDone', ['ההימור נרשם', `${{ low: '0–3', mid: '4–7', high: '8–10' }[b.band]} פינים · ${{ sure: 'בטוח/ה', think: 'חושב/ת', guess: 'מנחש/ת' }[b.conf]}`]));
          }
          if (t.phase === 'bet') {
            const who = session.player(t.turn)?.name || '';
            return s.set(`bet:${t.turn}`, () => ask(ctx, {
              title: `כמה פינים יפיל/תפיל ${who}?`,
              rows: [{ id: 'band', options: [{ id: 'low', label: '0–3' }, { id: 'mid', label: '4–7' }, { id: 'high', label: '8–10' }] }, CONF],
              submit: 'הימור!', onSubmit: ([band, conf]) => session.act({ type: 'bet', band, conf }),
            }, ['high', 'think']));
          }
          return s.set('rolling', () => note(ctx, 'rolling', ['צופים בזריקה…']));
        }
        return null;
      },
      dispose() { s.dispose(); banner.dispose(); ctx.setLaneConfig?.({}); },
    };
  };
}

// ---------------------------------------------------------------- tables
function lab1Table(ctx, st) {
  const runs = st.lab1?.runs || [], means = lab1Means(st);
  return ctx.tv.table({
    cols: [150, 395, 395, 395, 225],
    head: ['ק״ג', 'מדידה 1', 'מדידה 2', 'מדידה 3', 'ממוצע'],
    rows: LAB_MASSES.map(m => {
      const rows = runs.filter(x => x.mass === m).sort((a, b) => a.rep - b.rep || a.id - b.id).slice(-4);
      const cells = [num(m), '', '', '', means[m] && rows.length >= 3 ? { t: num(means[m].toFixed(2)), color: '#72fbe7' } : ''];
      for (const x of rows.filter(q => !q.redo || !rows.some(o => o.rep === q.rep && o.struck))) {
        cells[Math.min(3, x.rep)] = { t: `#${x.id} ${num(x.v.toFixed(2))}`, color: x.struck ? '#8d84ad' : x.bar < 5 ? '#ffbd59' : '#ffffff', strike: x.struck };
      }
      return cells;
    }),
  });
}

// ---------------------------------------------------------------- lab 1
function lab1(ctx, session) {
  const s = slot(), table = slot(), ch = createChannels(ctx);
  ch.open();
  let seen = 0;
  const slotOf = id => { if (id === session.me) return 2; const others = session.state.players.filter(p => p.id !== session.me).map(p => p.id); return [1, 3, 0, 4][others.indexOf(id) % 4] ?? 0; };
  return {
    update(st) {
      const L = st.lab1; if (!L) return;
      const me = session.me;
      // new runs roll down their channels
      for (const r of L.runs.slice(seen)) {
        if (r.owner === me) ch.setBar(r.bar);
        ch.roll(slotOf(r.owner), { v0: r.v, mass: r.mass, g1: r.v, bar: r.bar, mine: r.owner === me });
      }
      seen = L.runs.length;
      table.set(`t:${L.runs.length}:${L.runs.filter(r => r.struck).length}`, () => (L.phase === 'hypothesis' ? null : lab1Table(ctx, st)));
      if (L.phase === 'hypothesis') {
        if (L.hyp[me]) return s.set('wait', () => note(ctx, 'hypWait', ['ההשערה נרשמה', 'מחכים לשאר הקבוצה…']));
        return s.set('hyp', () => ask(ctx, {
          title: 'כשמסת הכדור גדלה (אותה דחיפה), המהירות…',
          rows: [
            { id: 'dir', options: [{ id: 'up', label: 'תגדל' }, { id: 'down', label: 'תקטן' }, { id: 'same', label: 'לא תשתנה' }] },
            { id: 'graph', label: 'איזה גרף מתאים להשערה שלך?', options: [{ id: 'up', icon: graphIcon('up') }, { id: 'down', icon: graphIcon('down') }, { id: 'flat', icon: graphIcon('flat') }].map(o => ({ ...o, label: '' })) },
            { id: 'fair', label: 'מבחן הוגן: מה חייב להישאר זהה? (כמה תשובות)', multi: true, options: [{ id: 'force', label: 'כוח הדחיפה' }, { id: 'time', label: 'זמן הדחיפה' }, { id: 'lane', label: 'המסלול' }, { id: 'color', label: 'צבע הכדור' }] },
            CONF,
          ],
          submit: 'זו ההשערה שלי',
          onSubmit: async ([dir, graph, fair, conf]) => { await session.act({ type: 'hypothesis', dir, graph, conf }); await session.act({ type: 'fairTest', picks: fair }); },
        }, ['down', 'down', ['force', 'time', 'lane'], 'think']));
      }
      if (L.phase === 'measure') {
        const mine = (L.assign[me] || []).map(m => ({ m, n: L.runs.filter(r => r.owner === me && r.mass === m && !r.redo).length })).find(x => x.n < 3);
        if (!mine) return s.set('mwait', () => note(ctx, 'measureWait', ['סיימת את המדידות שלך!', 'מחכים לשאר הקבוצה…']));
        const key = `m:${mine.m}:${mine.n}`;
        return s.set(key, () => {
          const b = bigButton(ctx, `הפעלת המכונה · כדור ${mine.m} ק״ג · מדידה ${mine.n + 1} מתוך 3`, () => { b.setEnabled(false); session.act({ type: 'machineRun' }).then(r => { if (!r?.ok) b.setEnabled(true); }); }, { w: 0.8, h: 0.13 });
          if (ctx.auto) setTimeout(() => session.act({ type: 'machineRun' }), 250);
          return b;
        });
      }
      if (L.phase === 'review') {
        if (L.decisions[me]) return s.set('rwait', () => note(ctx, 'reviewWait', ['ההחלטה נרשמה', 'מחכים לשאר הקבוצה…']));
        const rowOpts = [{ id: 0, label: 'הכול תקין' }, ...L.runs.map(r => ({ id: r.id, label: `#${r.id}` }))];
        const bad = L.runs.find(r => r.glitch);
        return s.set('review', () => ask(ctx, {
          title: 'יש מדידה שצריך לפסול? בדקו גם את הלחץ במכונה',
          rows: [
            { id: 'row', label: 'איזו שורה?', options: rowOpts, perRow: 7 },
            { id: 'why', label: 'למה?', options: [{ id: 'pressure', label: 'הלחץ במכונה ירד' }, { id: 'dislike', label: 'לא מתאים לי' }, { id: 'small', label: 'המספר קטן' }, { id: 'none', label: 'לא פוסלים' }] },
          ],
          submit: 'החלטתי',
          onSubmit: ([row, why]) => session.act(row && why !== 'none' ? { type: 'strike', row, reason: why } : { type: 'keep' }),
        }, [bad?.id ?? 0, 'pressure']));
      }
      if (L.phase === 'conclude') {
        if (L.conclusions[me]) return s.set('cwait', () => note(ctx, 'concludeWait', ['המסקנה נרשמה', 'מחכים לשאר הקבוצה…']));
        return s.set('conclude', () => ask(ctx, {
          title: 'כשהמסה גדלה פי 2 (אותה דחיפה), המהירות…',
          rows: [
            { id: 'c', options: [{ id: 'half', label: 'קטנה לחצי' }, { id: 'same', label: 'נשארת אותו דבר' }, { id: 'double', label: 'גדלה פי 2' }] },
            { id: 'ev', label: 'אילו שתי שורות בטבלה מוכיחות? (בחרו 2)', multi: true, min: 2, options: LAB_MASSES.map(m => ({ id: m, label: `${m} ק״ג` })) },
          ],
          submit: 'זו המסקנה', onSubmit: ([choice, ev]) => session.act({ type: 'conclude', choice, evidence: ev.slice(0, 2) }),
        }, ['half', [2, 4]]));
      }
      return s.set('done', () => note(ctx, 'lab1Done', ['מעבדה 1 הושלמה!', 'אותה דחיפה: פי 2 במסה ← חצי מהמהירות (חוק 2)']));
    },
    dispose() { s.dispose(); table.dispose(); ch.close(); },
  };
}

// ---------------------------------------------------------------- lab 2
function lab2(ctx, session) {
  const s = slot(), table = slot(), ch = createChannels(ctx);
  ch.open([null, ...SURFACE_ORDER]);
  const chOf = surface => SURFACE_ORDER.indexOf(surface) + 1;     // channels 1..4 carry ice, oil, dry, carpet
  let seen = 0;
  return {
    update(st) {
      const L = st.lab2; if (!L) return;
      const me = session.me;
      for (const r of L.runs.slice(seen)) ch.roll(chOf(r.surface), {
        v0: r.v0, surface: r.surface, mass: 4, g1: r.g1, g2: r.g2 || null,
        surfaceName: SURF_NAME[r.surface], mine: L.assign[me]?.includes(r.surface),
      });
      seen = L.runs.length;
      table.set(`t:${L.runs.length}`, () => (L.runs.length ? ctx.tv.table({
        cols: [270, 300, 310, 340, 340],
        head: ['משטח', 'ב-2 מ׳', 'ב-16 מ׳', 'הגיע עד', 'עיקום'],
        rows: SURFACE_ORDER.map(sf => {
          const x = L.runs.find(q => q.surface === sf);
          return x ? [SURF_NAME[sf], num(x.g1.toFixed(2)), x.g2 ? num(x.g2.toFixed(2)) : 'נעצר', num(`${x.reach.toFixed(1)} מ׳`), num(`${Math.round(x.drift * 100)} ס״מ`)] : [SURF_NAME[sf]];
        }),
      }) : null));
      if (L.phase === 'hypothesis') {
        if (L.hyp[me]) return s.set('wait', () => note(ctx, 'hypWait2', ['ההשערה נרשמה', 'מחכים לשאר הקבוצה…']));
        return s.set('hyp', () => ask(ctx, {
          title: 'כדור מתגלגל על המסלול ומאט. למה?',
          rows: [{ id: 'why', options: [{ id: 'runs-out', label: 'נגמר לו הכוח' }, { id: 'friction', label: 'החיכוך עם המסלול' }, { id: 'air', label: 'האוויר עוצר אותו' }] }, CONF],
          submit: 'זו ההשערה שלי', onSubmit: ([why, conf]) => session.act({ type: 'hypothesis', why, conf }),
        }, ['runs-out', 'guess']));
      }
      if (L.phase === 'measure') {
        const mine = (L.assign[me] || []).find(sf => !L.runs.some(r => r.surface === sf));
        if (!mine) return s.set('mwait', () => note(ctx, 'measureWait2', ['המשטח שלך נמדד!', 'מחכים לשאר הקבוצה…']));
        return s.set(`m:${mine}`, () => {
          const b = bigButton(ctx, `הפעלת המכונה על ${SURF_NAME[mine]}`, () => { b.setEnabled(false); session.act({ type: 'surfaceRun' }).then(r => { if (!r?.ok) b.setEnabled(true); }); }, { w: 0.7, h: 0.13 });
          if (ctx.auto) setTimeout(() => session.act({ type: 'surfaceRun' }), 250);
          return b;
        });
      }
      if (L.phase === 'conclude') {
        if (L.conclusions[me]) return s.set('cwait', () => note(ctx, 'concludeWait2', ['המסקנה נרשמה', 'מחכים לשאר הקבוצה…']));
        return s.set('conclude', () => ask(ctx, {
          title: 'מה האט את הכדור? ולמה הספין לא עיקם על הקרח?',
          rows: [
            { id: 'why', label: 'מה האט אותו?', options: [{ id: 'runs-out', label: 'נגמר לו הכוח' }, { id: 'friction', label: 'כוח החיכוך' }, { id: 'air', label: 'האוויר' }] },
            { id: 'spin', label: 'הספין על הקרח:', options: [{ id: 'no-friction', label: 'אין חיכוך שידחוף הצידה' }, { id: 'too-fast', label: 'הכדור מהיר מדי' }], perRow: 2 },
          ],
          submit: 'זו המסקנה', onSubmit: ([why, spin]) => session.act({ type: 'conclude', why, spin }),
        }, ['friction', 'no-friction']));
      }
      return s.set('done', () => note(ctx, 'lab2Done', ['מעבדה 2 הושלמה!', 'לכדור לא "נגמר הכוח": החיכוך האט אותו (חוק 1)']));
    },
    dispose() { s.dispose(); table.dispose(); ch.close(); },
  };
}

// ---------------------------------------------------------------- lab 3
function lab3(ctx, session) {
  const s = slot(), table = slot();
  let seen = 0, shooting = false;
  return {
    update(st) {
      const L = st.lab3; if (!L) return;
      const me = session.me;
      // spectators: replay each new result locally (visual only)
      for (const r of L.results.slice(seen)) if (r.by !== me && !(session.host === me && session.player(r.by)?.bot)) labShot(ctx, r.mass);
      seen = L.results.length;
      table.set(`t:${L.results.length}`, () => (L.results.length ? ctx.tv.table({
        cols: [400, 560, 400],
        head: ['מסת הכדור', 'סטייה מהקו', 'פינים'],
        rows: L.results.map(r => [`${num(r.mass)} ק״ג`, num(`${r.deflection.toFixed(1)}°`), num(r.pins)]),
      }) : null));
      if (L.phase === 'predict') {
        if (L.predictions[me]) return s.set('wait', () => note(ctx, 'predWait', ['הניבוי נרשם', 'מחכים לשאר הקבוצה…']));
        return s.set('pred', () => ask(ctx, {
          title: 'הכדור פוגע בפין. מי דוחף חזק יותר?',
          rows: [{ id: 'who', options: [{ id: 'ball', label: 'הכדור דוחף חזק יותר' }, { id: 'same', label: 'אותו כוח בדיוק' }, { id: 'pin', label: 'הפין דוחף חזק יותר' }], perRow: 3 }, CONF],
          submit: 'זה הניבוי שלי', onSubmit: ([who, conf]) => session.act({ type: 'predict', who, conf }),
        }, ['ball', 'think']));
      }
      if (L.phase === 'measure') {
        const mass = LAB_MASSES[L.idx];
        const turnBot = session.player(L.turn)?.bot;
        const shoot = async as => {
          if (shooting) return; shooting = true;
          const r = await labShot(ctx, mass, { slowmo: true });
          shooting = false;
          const res = await session.act({ type: 'lab3Result', mass, deflection: r.deflection, pins: r.pins, ...(as ? { as } : {}) });
          return res;
        };
        if (L.turn === me) {
          return s.set(`shoot:${L.idx}`, () => {
            const b = bigButton(ctx, `שיגור כדור ${mass} ק״ג אל הפינים`, () => { b.setEnabled(false); shoot().then(r => { if (!r?.ok) b.setEnabled(true); }); }, { w: 0.7, h: 0.13 });
            if (ctx.auto) setTimeout(() => shoot(), 300);
            return b;
          });
        }
        if (turnBot && session.host === me) return s.set(`bot:${L.idx}`, () => { setTimeout(() => shoot(L.turn), ctx.auto ? 300 : 1500); return note(ctx, 'botShot', [`${session.player(L.turn).name} משגר/ת כדור ${mass} ק״ג`]); });
        return s.set(`watch:${L.idx}`, () => note(ctx, 'watchShot', [`${session.player(L.turn)?.name || ''} משגר/ת כדור ${mass} ק״ג`, 'שימו לב לחיצים בהילוך האיטי']));
      }
      if (L.phase === 'conclude') {
        if (L.conclusions[me]) return s.set('cwait', () => note(ctx, 'concludeWait3', ['המסקנה נרשמה', 'מחכים לשאר הקבוצה…']));
        return s.set('conclude', () => ask(ctx, {
          title: 'הכוחות שווים. איזה כדור שומר על הכיוון שלו?',
          rows: [{ id: 'k', options: [{ id: 'heavy', label: 'הכבד' }, { id: 'light', label: 'הקל' }, { id: 'same', label: 'שניהם אותו דבר' }] }],
          submit: 'זו המסקנה', onSubmit: ([keeps]) => session.act({ type: 'conclude', keeps }),
        }, ['heavy']));
      }
      return s.set('done', () => note(ctx, 'lab3Done', ['מעבדה 3 הושלמה!', 'אותו כוח על שניהם. הקל משנה תנועה יותר (חוק 3 + חוק 2)']));
    },
    dispose() { s.dispose(); table.dispose(); },
  };
}

// ---------------------------------------------------------------- duel (the duel module draws the duel itself)
function duel(ctx, session) {
  const s = slot();
  return {
    update(st) {
      const d = st.duel; if (!d) return;
      const me = session.me, pair = d.pairs[d.idx] || [];
      const name = id => session.player(id)?.name || '';
      ctx.duel?.update(st);
      if (d.phase === 'done') return s.set('done', () => note(ctx, 'duelDone', ['הדו-קרב נגמר!', 'עוברים לסיכום']));
      if (d.phase === 'result') {
        const r = d.results[d.results.length - 1];
        return s.set(`r:${d.idx}`, () => note(ctx, 'duelResult', [r.winner === 'tie' ? 'תיקו!' : `${name(r.winner)} ניצח/ה!`, `${name(r.pair[0])}: ${num(r.pinsA)} · ${name(r.pair[1])}: ${num(r.pinsB)}${r.collided ? ' · הכדורים התנגשו!' : ''}`]));
      }
      if (pair.includes(me)) {
        if (d.phase === 'pick' && !d.picks[me]) {
          return s.set(`pick:${d.idx}`, () => ask(ctx, {
            title: `דו-קרב נגד ${name(pair.find(x => x !== me))}! בחרו כדור`,
            rows: [{ id: 'ball', options: BALLS.map(b => ({ id: b.id, label: BALL_NAME[b.id] })), perRow: 2 }],
            submit: 'זה הכדור שלי', onSubmit: ([ball]) => session.act({ type: 'pick', ball }),
          }, ['heavy-small']));
        }
        return s.set(`ready:${d.idx}:${d.phase}`, () => note(ctx, 'duelReady', ['שניכם זורקים יחד!', 'חכו ל"זרוק!" על המסך הגדול']));
      }
      if (!d.bets[me] && ['pick', 'ready'].includes(d.phase)) {
        return s.set(`bet:${d.idx}`, () => ask(ctx, {
          title: `מי ינצח? ${name(pair[0])} או ${name(pair[1])}`,
          rows: [{ id: 'w', options: pair.map(id => ({ id, label: name(id) })), perRow: 2 }, CONF],
          submit: 'הימור!', onSubmit: ([winner, conf]) => session.act({ type: 'bet', winner, conf }),
        }, [pair[0], 'guess']));
      }
      return s.set(`watch:${d.idx}`, () => note(ctx, 'duelWatch', [`${name(pair[0])} נגד ${name(pair[1])}`, 'צופים בדו-קרב']));
    },
    dispose() { s.dispose(); ctx.duel?.reset?.(); },
  };
}

// ---------------------------------------------------------------- summary
function summary(ctx, session) {
  const s = slot();
  let mood = 0, last = null;                 // 0 not asked, 1 the smileys are up, 2 answered
  const undo = []; const scope = { add: f => { undo.push(f); return f; }, guard: p => p };
  return {
    update(st) {
      last = st;
      const me = session.me, p = session.mine;
      if (st.summary?.answers?.[me] && mood < 2) {      // how was it? five bowling balls, asked before the score
        if (mood === 0) {
          mood = 1; s.set('mood');
          // first the points for the sentence go by, then the smileys
          new Promise(r => setTimeout(r, ctx.auto ? 0 : 2800)).then(() => last && askMood(ctx, 'ball', { scope, sound: k => (k === 'pick' ? ctx.sound?.strike?.() : ctx.sound?.click?.()) })).catch(console.error).then(() => { mood = 2; if (last) this.update(last); });
        }
        return;
      }
      if (st.summary?.answers?.[me]) {
        const throws = [...(st.warmup?.throws || []), ...(st.tournament?.throws || [])].filter(t => t.by === me);
        const best = Math.max(0, ...throws.map(t => t.release || 0));
        const BADGES = { 'fair-judge': 'שופט/ת הוגן/ת', physicist: 'פיזיקאי/ת', astronaut: 'אסטרונאוט/ית' };
        return s.set('card', () => note(ctx, 'personal', [
          `${p?.name}: ${num(p?.score ?? 0)} נקודות`,
          best ? `הזריקה הכי מהירה שלך: ${num(best.toFixed(1))} מ׳/ש׳` : 'תודה ששיחקת!',
          (p?.badges || []).length ? `תגים: ${p.badges.map(b => BADGES[b] || b).join(' · ')}` : 'נתראה בגביע הבא!',
        ]));
      }
      return s.set('sentence', () => ask(ctx, {
        title: 'משפט הסיכום: בחרו את החלקים הנכונים',
        rows: [
          { id: 'law1', label: 'הכדור ממשיך להתגלגל כי…', options: [{ id: 'nothing-needed', label: 'לא צריך כוח כדי להמשיך' }, { id: 'force-runs-out', label: 'יש בו כוח, עד שנגמר' }], perRow: 2 },
          { id: 'law2', label: 'אותה דחיפה נותנת…', options: [{ id: 'lighter-faster', label: 'לכדור הקל מהירות גדולה יותר' }, { id: 'heavier-faster', label: 'לכדור הכבד מהירות גדולה יותר' }], perRow: 2 },
          { id: 'law3', label: 'כשהכדור פוגע בפין…', options: [{ id: 'same-force', label: 'הם דוחפים זה את זה באותו כוח' }, { id: 'ball-stronger', label: 'הכדור דוחף חזק יותר' }], perRow: 2 },
          { id: 's1', label: '"הכדור של 2 ק״ג יצא מהמכונה מהר יותר" — זה…', options: [{ id: 'saw', label: 'מה שראינו' }, { id: 'inferred', label: 'מה שהסקנו' }], perRow: 2 },
          { id: 's2', label: '"אותה דחיפה נותנת לגוף קל יותר מהירות גדולה יותר" — זה…', options: [{ id: 'saw', label: 'מה שראינו' }, { id: 'inferred', label: 'מה שהסקנו' }], perRow: 2 },
        ],
        submit: 'זה המשפט שלי',
        onSubmit: ([law1, law2, law3, s1, s2]) => session.act({ type: 'sentence', parts: { law1, law2, law3 }, kinds: { s1, s2 } }),
      }, ['nothing-needed', 'lighter-faster', 'same-force', 'saw', 'inferred']));
    },
    dispose() { last = null; undo.forEach(f => f()); s.dispose(); },
  };
}

const VIEWS = { lobby, warmup: turnView('warmup'), tournament: turnView('tournament'), lab1, lab2, lab3, duel, summary };

/** Show the current stage; swap views when the stage changes. */
export function createStages(ctx, session) {
  let cur = null;
  const update = st => {
    if (!st) return;
    if (cur?.stage !== st.stage) {
      cur?.view.dispose();
      ctx.lane.rack.visible = !['lab1', 'lab2', 'lab3'].includes(st.stage);
      ctx.radar.clear();
      if (st.stage === 'lab1') ctx.radar.lab(['הדחיפה במכונה', 'נשנה את המסה', 'ונמדוד מהירות']);
      if (st.stage === 'lab2') ctx.radar.lab(['שני שערי מדידה', 'אחרי ⁦2⁩ מטרים', 'ואחרי ⁦16⁩ מטרים']);
      if (st.stage === 'lab3') ctx.radar.lab(['ברגע הפגיעה', 'מי מפעיל', 'כוח גדול יותר?']);
      cur = { stage: st.stage, view: (VIEWS[st.stage] || lobby)(ctx, session) };
    }
    try { cur.view.update(st); } catch (e) { console.error(e); }
  };
  session.onChange(update);
  update(session.state);
  return { get stage() { return cur?.stage; } };
}

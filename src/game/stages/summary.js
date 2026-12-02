// Summary: build the closing sentence (the three laws) by choosing, and see your own numbers.
export const SENTENCE = {
  law1: { right: 'nothing-needed', options: ['nothing-needed', 'force-runs-out'] },
  law2: { right: 'lighter-faster', options: ['lighter-faster', 'heavier-faster'] },
  law3: { right: 'same-force', options: ['same-force', 'ball-stronger'] },
};

export const summary = {
  enter(state) { state.summary = { answers: {}, phase: 'open' }; },
  act(state, ctx, a) {
    const st = state.summary; if (!st) return false;
    if (a.type !== 'sentence' || st.phase !== 'open') return false;
    const p = ctx.player(a.by); if (!p || p.bot || st.answers[a.by] || !a.parts) return false;
    const parts = {};
    for (const [k, def] of Object.entries(SENTENCE)) {
      if (!def.options.includes(a.parts[k])) return false;
      parts[k] = a.parts[k];
      if (parts[k] === def.right) ctx.award(a.by, 10, `sentence ${k}`);
    }
    st.answers[a.by] = parts;
    if (Object.values(parts).every((v, i) => v === Object.values(SENTENCE)[i].right)) ctx.badge(a.by, 'physicist');
    if (ctx.humans().every(h => st.answers[h.id])) st.phase = 'done';
    return true;
  },
  isDone: state => state.summary?.phase === 'done',
};

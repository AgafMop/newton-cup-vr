// The hint after a minute without progress (pure; Node-tested). waitingFor() says what the lane is waiting for from THIS
// player, or null: whoever has answered, or is watching someone else's turn, is never hurried.
export const HINT_AFTER = 60;          // seconds; before the driver moves a stalled group on (DELAYS.idle, 90 s)

export function waitingFor(state, me) {
  const st = state?.[state.stage];
  if (state?.eyes) return null;                                  // the teacher is talking
  if (state?.stage === 'lobby') return state.players.find(p => p.id === me)?.ready ? null : 'ready';
  if (!st) return null;
  switch (state.stage) {
    case 'warmup': case 'tournament':
      if (st.phase === 'bet') return st.turn === me ? 'throw' : st.bets[me] ? null : 'bet';
      if (st.phase === 'reflect') return st.reflect?.[me] ? null : 'reflect';
      return null;
    case 'lab1':
      if (st.phase === 'hypothesis') return !st.hyp[me] ? 'lab1_hyp' : !st.fair[me] ? 'lab1_fair' : null;
      if (st.phase === 'measure') return (st.assign[me] || []).some(m => st.runs.filter(x => x.owner === me && x.mass === m && !x.redo).length < 3) ? 'machine' : null;
      if (st.phase === 'review') return st.decisions[me] ? null : 'lab1_review';
      if (st.phase === 'conclude') return st.conclusions[me] ? null : 'lab1_conclude';
      return null;
    case 'lab2':
      if (st.phase === 'hypothesis') return st.hyp[me] ? null : 'lab2_hyp';
      if (st.phase === 'measure') return (st.assign[me] || []).some(s => !st.runs.some(x => x.surface === s)) ? 'machine' : null;
      if (st.phase === 'conclude') return st.conclusions[me] ? null : 'lab2_conclude';
      return null;
    case 'lab3':
      if (st.phase === 'predict') return st.predictions[me] ? null : 'lab3_predict';
      if (st.phase === 'measure') return st.turn === me ? 'machine' : null;
      if (st.phase === 'conclude') return st.conclusions[me] ? null : 'lab3_conclude';
      return null;
    case 'duel': {
      const pair = st.pairs?.[st.idx]; if (!pair) return null;
      if (pair.includes(me)) return st.phase === 'pick' ? (st.picks[me] ? null : 'duel_pick') : null;
      return ['pick', 'ready'].includes(st.phase) && !st.bets[me] ? 'duel_bet' : null;
    }
    case 'summary': return st.phase === 'open' && !st.answers[me] ? 'summary' : null;
    default: return null;
  }
}

/** A direction, never the answer. ≤ 15 words. */
export const HINTS = {
  ready: 'לחצו על הכפתור ״מוכנים״ שמשמאל כדי להתחיל.',
  throw: 'בחרו כדור מהמדף שמימין, כוונו אל הפינים, וזרקו.',
  bet: 'בחרו כמה פינים ייפלו וכמה אתם בטוחים, ולחצו על הכפתור.',
  reflect: 'חשבו: אם תזרקו שוב, האם בטוח שתקבלו אותה תוצאה?',
  lab1_hyp: 'דמיינו אותה דחיפה לכדור קל ולכדור כבד. מי יוצא מהר יותר?',
  lab1_fair: 'במבחן הוגן משנים דבר אחד. מה חייב להישאר זהה?',
  machine: 'לחצו על הכפתור הגדול שמשמאל, והמכונה תשגר את הכדור.',
  lab1_review: 'השוו את שלוש המדידות של כל כדור. האם אחת שונה מהאחרות?',
  lab1_conclude: 'בחרו שני כדורים שאחד כבד פי 2, והשוו את המהירויות בטבלה.',
  lab2_hyp: 'חשבו: מה נוגע בכדור בזמן שהוא מתגלגל?',
  lab2_conclude: 'השוו בטבלה: באיזה משטח הכדור האט הכי הרבה, ובאיזה הכי מעט?',
  lab3_predict: 'זה ניבוי. בחרו מה שנראה לכם, ומיד נבדוק.',
  lab3_conclude: 'חפשו בטבלה: איזה כדור סטה הכי מעט מהכיוון שלו?',
  duel_pick: 'חשבו: כדור כבד, קל, קטן או גדול? בחרו אחד בלוח.',
  duel_bet: 'השוו את הכדורים שבחרו השניים, והמרו על אחד מהם.',
  summary: 'בכל שורה בחרו את החלק שמתאים למה שמדדתם במעבדות.',
};

// "The task now": one card per stage/phase — what to do (one verb), how (one button), why (one line).
// The headset shows the player's own card; the teacher screen shows the stage card and what to say to the class.

export const STAGE_NAMES = {
  lobby: 'כניסה לאולם', warmup: 'חימום: היד מרגישה', lab1: 'מעבדה 1: אותה דחיפה', lab2: 'מעבדה 2: מה מאט את הכדור?',
  lab3: 'מעבדה 3: מי דוחף את מי?', tournament: 'טורניר: קלפי אתגר', duel: 'דו־קרב', summary: 'סיכום',
};

export const TEACHER_TIPS = {
  lobby: 'הסבירו: עומדים במקום, מניפים יד קדימה. כולם לוחצים "מוכנים".',
  warmup: 'שאלו: האם סטרייק אחד מוכיח שהכדור הזה הכי טוב? (זריקה אחת יכולה להטעות.)',
  lab1: 'שאלו: למה מודדים במכונה ולא ביד? ולמה פסלנו מדידה אחת?',
  lab2: 'שאלו: האם לכדור "נגמר הכוח"? מי האט אותו?',
  lab3: 'שאלו: אם הכוחות שווים, למה הכדור הקל עף יותר?',
  tournament: 'שאלו: איזה כדור הכי טוב לקלף הזה? למה אין כדור אחד שמנצח תמיד?',
  duel: 'שאלו: כשהכדורים התנגשו, מי דחף חזק יותר?',
  summary: 'בקשו מכמה תלמידים להקריא את משפט הסיכום שלהם.',
};

const card = (what, how, why) => ({ what, how, why });

/** The card for player `me` in the lane's state. */
export function taskCard(state, me) {
  const st = state[state.stage];
  const mine = id => id === me;
  switch (state.stage) {
    case 'lobby':
      return card('מתכוננים', 'לחצו "מוכנים"', 'עומדים במקום. רק היד זזה.');
    case 'warmup': case 'tournament':
      if (!st || st.phase === 'done') return card('מחכים לשלב הבא', '—', 'כל הכבוד!');
      if (st.phase === 'reflect') return card('שאלה: סטרייק אחד מוכיח שהכדור הכי טוב?', 'בחרו תשובה', 'זריקה אחת יכולה להטעות.');
      if (st.phase === 'result') return card('רואים מה קרה', '—', 'ההימור נבדק מול התוצאה.');
      if (mine(st.turn)) return card('תורך לזרוק!', 'אחיזה: grip והנפה · או לחיצה על כדור', state.stage === 'tournament' ? 'בחרו כדור שמתאים לקלף.' : 'הרגישו: הכבד נגרר אחרי היד.');
      return card('מהמרים לפני הזריקה', 'בחרו כמה פינים, וכמה אתם בטוחים', 'ניבוי לפני הראיה. אי אפשר לשנות אחרי.');
    case 'lab1':
      if (!st) break;
      if (st.phase === 'hypothesis') return card('השערה: מה יקרה למהירות?', 'בחרו במשפט, בגרף ובמבחן ההוגן', 'קודם מנבאים, אחר כך מודדים.');
      if (st.phase === 'measure') return card('מודדים במכונה', 'לחצו על הכפתור הגדול, 3 פעמים לכל כדור', 'אותה דחיפה לכל כדור: מבחן הוגן.');
      if (st.phase === 'review') return card('בודקים את הטבלה', 'האם יש מדידה לפסול? ולמה?', 'פוסלים רק עם סיבה שנמדדה.');
      if (st.phase === 'conclude') return card('מסקנה מהנתונים', 'בחרו מה קורה כשהמסה פי 2, ואילו שורות מוכיחות', 'המסקנה נשענת על הטבלה.');
      return card('סיימנו את מעבדה 1', '—', 'אותה דחיפה: כדור קל יוצא מהר יותר.');
    case 'lab2':
      if (!st) break;
      if (st.phase === 'hypothesis') return card('השערה: למה הכדור מאט?', 'בחרו תשובה, וכמה אתם בטוחים', 'נבדוק על ארבעה משטחים.');
      if (st.phase === 'measure') return card('מודדים על המשטח שלכם', 'לחצו על כפתור המכונה', 'אותו כדור, אותה מהירות, משטח אחר.');
      if (st.phase === 'conclude') return card('מסקנה', 'מה האט את הכדור? ולמה הספין לא עיקם על הקרח?', 'החיכוך הוא הכוח שפועל על הכדור.');
      return card('סיימנו את מעבדה 2', '—', 'בלי חיכוך הכדור ממשיך כמעט באותה מהירות.');
    case 'lab3':
      if (!st) break;
      if (st.phase === 'predict') return card('ניבוי: מי דוחף חזק יותר?', 'הכדור, הפין, או שווה?', 'קודם מנבאים.');
      if (st.phase === 'measure') return mine(st.turn)
        ? card('תורך להפעיל את המכונה', 'לחצו על הכפתור', 'צופים בהילוך איטי בחצי הכוחות.')
        : card('צופים בפגיעה', '—', 'שימו לב לגודל החצים.');
      if (st.phase === 'conclude') return card('מסקנה', 'איזה כדור שומר על הכיוון?', 'אותו כוח, מסה שונה.');
      return card('סיימנו את מעבדה 3', '—', 'הכוחות שווים. הקל משנה תנועה יותר.');
    case 'duel': {
      if (!st || st.phase === 'done') return card('הדו־קרב נגמר', '—', 'כל הכבוד!');
      const pair = st.pairs[st.idx] || [];
      if (pair.includes(me)) return st.phase === 'pick' ? card('בחרו כדור לדו־קרב', 'לחצו על כדור במדף', 'שניכם זורקים יחד לאותם פינים.')
        : card('זורקים יחד!', 'חכו ל"זרוק!" וזרקו', 'מי שמפיל יותר פינים מנצח.');
      return card('מהמרים מי ינצח', 'בחרו את המנצח', 'כבד? מהיר? מדויק?');
    }
    case 'summary':
      return card('משפט הסיכום', 'בחרו את החלקים הנכונים', 'מה למדנו על שלושת החוקים?');
    default: break;
  }
  return card(STAGE_NAMES[state.stage] || '', '—', '');
}

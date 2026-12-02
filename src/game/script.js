// Pinbot's lines (text bubbles only: no narration in this version). ≤ 12 words each.
export const SPEAKERS = {
  pinbot: { name: 'פינבוט', color: '#3CC4BC' },
};

const p = text => ({ speaker: 'pinbot', text });

export const LINES = {
  welcome: p('ברוכים הבאים לנתיבי ניוטון! קחו כדור מהמדף.'),
  heavy: p('מרגישים? הכבד נגרר אחרי היד. קשה יותר להזיז אותו.'),
  drop: p('זה לא נחשב. אפשר לקחת את הכדור שוב.'),
  lofted: p('הכדור עף באוויר! אחרי השחרור היד כבר לא דוחפת.'),
  busy: p('מישהו זורק עכשיו, רגע…'),
  wait: p('עוד לא תורך. מהמרים בינתיים!'),
  strike: p('סטרייק!'),
};


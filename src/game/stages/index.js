// Stage definitions: { enter, act, onJoin, onLeave, isDone, skipFill } — each optional.
import { warmup } from './warmup.js';
import { lab1 } from './lab1.js';
import { lab2 } from './lab2.js';
import { lab3 } from './lab3.js';
import { tournament } from './tournament.js';
import { duel } from './duel.js';
import { summary } from './summary.js';

export const STAGE_DEFS = {
  lobby: { isDone: () => false },
  warmup, lab1, lab2, lab3, tournament, duel, summary,
};

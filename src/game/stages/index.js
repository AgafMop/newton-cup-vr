// Stage definitions: { enter, act, onJoin, onLeave, isDone, skipFill } — each optional.
import { warmup } from './warmup.js';
import { lab1 } from './lab1.js';

export const STAGE_DEFS = {
  lobby: { isDone: () => false },
  warmup,
  lab1,
};

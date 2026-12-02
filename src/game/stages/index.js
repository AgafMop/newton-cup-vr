// Stage definitions: { enter, act, onJoin, onLeave, isDone, skipFill } — each optional.
import { warmup } from './warmup.js';

export const STAGE_DEFS = {
  lobby: { isDone: () => false },
  warmup,
};

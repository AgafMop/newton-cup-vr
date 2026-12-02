// Who is on which lane, and who is throwing (pure, no sockets).
import { MAX_LANES, MAX_PER_LANE } from '../src/net/protocol.js';

export function createLanes({ maxLanes = MAX_LANES, maxPerLane = MAX_PER_LANE } = {}) {
  const lanes = new Map();          // lane -> { members: Map(id -> member), thrower: {id, throwId} | null }
  const where = new Map();          // id -> lane
  const lane = n => {
    if (!lanes.has(n)) lanes.set(n, { members: new Map(), thrower: null });
    return lanes.get(n);
  };

  return {
    join(n, member) {
      if (!Number.isInteger(n) || n < 1 || n > maxLanes) return { ok: false, reason: 'lane' };
      const L = lane(n);
      if (!L.members.has(member.id) && L.members.size >= maxPerLane) return { ok: false, reason: 'full' };
      L.members.set(member.id, member);
      where.set(member.id, n);
      return { ok: true };
    },
    leave(id) {
      const n = where.get(id);
      if (n === undefined) return { lane: null, cancelledThrow: null };
      const L = lane(n);
      L.members.delete(id); where.delete(id);
      let cancelledThrow = null;
      if (L.thrower?.id === id) { cancelledThrow = L.thrower.throwId; L.thrower = null; }
      return { lane: n, cancelledThrow };
    },
    laneOf: id => where.get(id) ?? null,
    peers: n => [...lane(n).members.values()],
    tryStartThrow(n, id, throwId) {
      const L = lane(n);
      if (L.thrower || !L.members.has(id)) return false;
      L.thrower = { id, throwId };
      return true;
    },
    isThrowing: (n, id, throwId) => lane(n).thrower?.id === id && lane(n).thrower.throwId === throwId,
    endThrow(n, id, throwId) {
      const L = lane(n);
      if (L.thrower?.id !== id || L.thrower.throwId !== throwId) return false;
      L.thrower = null;
      return true;
    },
    throwerOf: n => lane(n).thrower?.id ?? null,
  };
}

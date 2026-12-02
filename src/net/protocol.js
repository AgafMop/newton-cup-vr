// Shared by the browser and the server (pure). One frame = ball (x,y,z,qx,qy,qz,qw) + 10 pins × 7, in id order.
export const FRAME_LEN = 77;
export const DUEL_FRAME_LEN = 84;    // a duel frame carries the second ball after the pins
export const POSE_LEN = 21;          // head, left hand, right hand: (x,y,z,qx,qy,qz,qw) each
export const MAX_LANES = 8, MAX_PER_LANE = 5;

export const EV = {
  JOIN: 'lane:join', PEERS: 'lane:peers', POSE: 'pose', PEER_POSE: 'peer:pose',
  T_START: 'throw:start', T_FRAME: 'throw:frame', T_END: 'throw:end', T_CANCEL: 'throw:cancel',
  GAME_ACT: 'game:act', GAME_STATE: 'game:state', DUEL_RELEASE: 'duel:release',
  HOST_HELLO: 'host:hello', HOST_CMD: 'host:cmd', HOST_STATE: 'host:state',
};

const finiteArray = (a, n) => Array.isArray(a) && a.length === n && a.every(v => typeof v === 'number' && Number.isFinite(v));
export const validPose = a => finiteArray(a, POSE_LEN);
export const validFrame = a => finiteArray(a, FRAME_LEN) || finiteArray(a, DUEL_FRAME_LEN);
export const validJoin = j => !!j && Number.isInteger(j.lane) && j.lane >= 1 && j.lane <= MAX_LANES
  && typeof j.name === 'string' && j.name.trim().length >= 1 && j.name.length <= 20
  && typeof j.color === 'string' && /^#[0-9a-f]{6}$/i.test(j.color);
export const validThrowId = id => typeof id === 'string' && id.length >= 1 && id.length <= 40;
/** A player id the client keeps across reconnects (sessionStorage). */
export const validPid = id => typeof id === 'string' && /^[A-Za-z0-9-]{6,40}$/.test(id);

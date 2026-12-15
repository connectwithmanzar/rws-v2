type Tick = (dt: number, time: number) => boolean | void;

const subscribers = new Set<Tick>();
let frame = 0;
let last = 0;

function loop(time: number): void {
  const dt = Math.min(1 / 30, last === 0 ? 1 / 60 : (time - last) / 1000);
  last = time;
  for (const tick of subscribers) {
    if (tick(dt, time) === false) subscribers.delete(tick);
  }
  frame = subscribers.size > 0 ? requestAnimationFrame(loop) : 0;
  if (frame === 0) last = 0;
}

export function subscribeTicker(tick: Tick): () => void {
  subscribers.add(tick);
  if (frame === 0 && typeof requestAnimationFrame === 'function') {
    frame = requestAnimationFrame(loop);
  }
  return () => {
    subscribers.delete(tick);
  };
}

export function tickerIsRunning(): boolean {
  return frame !== 0;
}

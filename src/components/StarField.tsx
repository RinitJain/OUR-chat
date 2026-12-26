import { useMemo } from "react";

// Deterministic pseudo-random, so the sky doesn't reshuffle on every render.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function StarField({ count = 70 }: { count?: number }) {
  const stars = useMemo(() => {
    const rand = mulberry32(14);
    return Array.from({ length: count }, (_, i) => ({
      key: i,
      left: rand() * 100,
      top: rand() * 70,
      size: rand() < 0.85 ? 1 + rand() * 1.2 : 2 + rand() * 1.5,
      delay: rand() * 4,
      duration: 2.5 + rand() * 3,
    }));
  }, [count]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {stars.map((s) => (
        <span
          key={s.key}
          className="animate-twinkle absolute rounded-full bg-white"
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            animationDelay: `${s.delay}s`,
            animationDuration: `${s.duration}s`,
            boxShadow: s.size > 2 ? "0 0 6px rgba(255,255,255,0.8)" : undefined,
          }}
        />
      ))}
      {/* crescent moon */}
      <svg
        className="absolute right-[5%] top-[2.5%] h-10 w-10 sm:right-[10%] sm:top-[8%] sm:h-20 sm:w-20"
        viewBox="0 0 100 100"
        style={{ filter: "drop-shadow(0 0 22px rgba(255, 228, 196, 0.45))" }}
      >
        <defs>
          <radialGradient id="moon-fill" cx="35%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#fff8ec" />
            <stop offset="100%" stopColor="#f1d6a8" />
          </radialGradient>
          <mask id="moon-cut">
            <rect width="100" height="100" fill="white" />
            <circle cx="66" cy="36" r="36" fill="black" />
          </mask>
        </defs>
        <circle cx="50" cy="50" r="38" fill="url(#moon-fill)" mask="url(#moon-cut)" />
      </svg>
    </div>
  );
}

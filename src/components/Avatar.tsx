export function Avatar({ name, size = 40, ring = false }: { name: string; size?: number; ring?: boolean }) {
  const initial = (name.trim()[0] ?? "♥").toUpperCase();
  const inner = (
    <div
      className="flex items-center justify-center rounded-full bg-surface-2 font-serif font-semibold text-fg"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
  if (!ring) return inner;
  return (
    <div className="ring-story rounded-full p-[2.5px]">
      <div className="rounded-full bg-bg p-[2px]">{inner}</div>
    </div>
  );
}

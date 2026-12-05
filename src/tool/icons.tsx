const PATHS = {
  ok: "M3.5 8.5l3 3 6-7",
  warn: "M8 3.5v5.5M8 12.5v.01",
  bad: "M4.5 4.5l7 7M11.5 4.5l-7 7",
};

export type IconKind = keyof typeof PATHS;

export function Icon({ kind }: { kind: IconKind }) {
  return (
    <svg viewBox="0 0 16 16" className="icon" aria-hidden="true">
      <path d={PATHS[kind]} />
    </svg>
  );
}

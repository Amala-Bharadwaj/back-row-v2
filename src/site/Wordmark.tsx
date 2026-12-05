export function Wordmark({ href = "./" }: { href?: string }) {
  return (
    <a className="wordmark" href={href}>
      <svg viewBox="0 0 40 28" aria-hidden="true">
        <rect x="9" y="1" width="22" height="12" rx="1.5" fill="currentColor" />
        <rect x="6" y="17" width="28" height="3.5" rx="1.75" fill="var(--color-tungsten)" />
        <rect x="2" y="23.5" width="36" height="3.5" rx="1.75" fill="var(--color-velvet-bright)" />
      </svg>
      Back Row
    </a>
  );
}

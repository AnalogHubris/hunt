export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 2.5 29.5 16 16 29.5 2.5 16Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16 7.5v4.2M16 20.3V24.5M7.5 16h4.2M20.3 16H24.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
      <circle cx="16" cy="16" r="2.3" fill="currentColor" />
    </svg>
  );
}

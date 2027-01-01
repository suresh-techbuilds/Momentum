export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid meet"
    >
      <path d="M4 52L18 26H29L15 52H4Z" fill="#F7FBFF" />
      <path d="M22 52L39 16H50L33 52H22Z" fill="#F7FBFF" />
      <path d="M40 52L57 5H64V52H53V29L45 52H40Z" fill="#08C4E8" />
    </svg>
  );
}

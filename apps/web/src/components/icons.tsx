/** Icons from the approved mockup. Decorative: the text next to them carries the meaning. */
const base = { fill: 'none', stroke: 'currentColor', 'aria-hidden': true } as const;

export const Logo = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" {...base} stroke="#FF6A1A" strokeWidth="2">
    <path d="M14 3 L25 23 H3 Z" />
    <circle cx="14" cy="16" r="3.2" />
  </svg>
);
export const Plus = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" {...base} strokeWidth="1.6">
    <path d="M8 3v10M3 8h10" />
  </svg>
);
export const Pulse = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" {...base} stroke="#FF6A1A" strokeWidth="1.6">
    <path d="M2 9h3l2-5 4 10 2-5h3" />
  </svg>
);
export const Chevron = ({ open }: { open: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" {...base} strokeWidth="1.6" className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}>
    <path d="M4 6l4 4 4-4" />
  </svg>
);
export const Check = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" {...base} stroke="#FFB547" strokeWidth="2">
    <path d="M3 7.5l2.5 2.5L11 4.5" />
  </svg>
);
export const Cross = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" {...base} stroke="#FF8A47" strokeWidth="2">
    <path d="M4 4l6 6M10 4l-6 6" />
  </svg>
);
export const Info = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" {...base} stroke="#FFB547" strokeWidth="1.6" className="mt-0.5 flex-none">
    <circle cx="9" cy="9" r="7" />
    <path d="M9 5.5v4M9 12.2v.3" />
  </svg>
);
export const StopSquare = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <rect x="1" y="1" width="10" height="10" rx="2" fill="#FF6A1A" />
  </svg>
);
export const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" {...base} strokeWidth="2">
    <path d="M3 9h11M10 4.5L14.5 9 10 13.5" />
  </svg>
);

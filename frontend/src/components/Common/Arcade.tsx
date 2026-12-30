import type { CSSProperties, ReactNode } from 'react';

const icons = {
  camera: 'M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm12 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  solo: 'M8 6h8c3 0 4 2 5 6l1 5a2.7 2.7 0 0 1-4.6 2L14 16h-4l-3.4 3A2.7 2.7 0 0 1 2 17l1-5C4 8 5 6 8 6ZM6 11h4m-2-2v4m7-1h.1m2.5-2h.1',
  people:
    'M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2M9.5 10a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7ZM16 3.5a3.5 3.5 0 0 1 0 6.5m2 3.5a5 5 0 0 1 3 4.5v2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  prev: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  sound: 'M11 4 6 9H3v6h3l5 5ZM15 8a6 6 0 0 1 0 8M18.5 5a10 10 0 0 1 0 14',
  mute: 'M11 4 6 9H3v6h3l5 5Zm5 5 6 6m0-6-6 6',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  trophy: 'M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2v1q0 6 5 6m11-7h4v1q0 6-5 6m-5 3v5m-5 1h10',
  medal: 'm5 3 4 7m10-7-4 7M9 3l3 5 3-5m-3 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0 5v2',
  settings:
    'M10 2h4l.6 2.5 2 .9L19 4.2l2 3.5-1.9 1.8v4.7L21 16l-2 3.5-2.4-1.1-2 .9L14 22h-4l-.6-2.7-2-.9L5 19.5 3 16l1.9-1.8V9.5L3 7.7l2-3.5 2.4 1.2 2-.9ZM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
  play: 'M6 4v16l13-8Z',
  radar: 'M12 2A10 10 0 1 0 22 12M12 7a5 5 0 1 0 5 5m-5 0 8-8',
  pause: 'M8 5v14m8-14v14',
  reset: 'M4 4v6h6m-6 0a8.5 8.5 0 1 1 1 7',
};
export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}

export function Mark() {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" aria-hidden fill="currentColor">
      <path
        fillRule="evenodd"
        d="M7 12 17 4h20l8 8-5 6-12-2-3-4h-6l-3 3 3 3h13l8 8-3 10-11 8H11l-7-8 1-10 6 7 5 3h8l5-4-1-4H15L5 19Zm24-3 3 4h5l-4-4Z"
      />
    </svg>
  );
}

export function IconButton({
  label,
  icon,
  onClick,
  children,
  style,
}: {
  label: string;
  icon: keyof typeof icons;
  onClick: () => void;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={style}
    >
      <Icon name={icon} />
      {children}
    </button>
  );
}

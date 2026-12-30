import type { CSSProperties, ReactNode } from "react";

export type IconName =
  | "pen"
  | "select"
  | "erase"
  | "pan"
  | "undo"
  | "redo"
  | "plus"
  | "minus"
  | "trash"
  | "check"
  | "alert"
  | "info"
  | "x"
  | "download"
  | "upload"
  | "grid"
  | "eye"
  | "play"
  | "shield"
  | "file"
  | "globe"
  | "arrowLeft"
  | "arrowRight"
  | "arrowUp"
  | "arrowDown"
  | "flipH"
  | "flipV"
  | "rotateLeft"
  | "rotateRight"
  | "zoomIn"
  | "zoomOut"
  | "fit"
  | "search"
  | "layers"
  | "sparkle"
  | "chevronDown"
  | "chevronRight"
  | "book"
  | "code"
  | "external"
  | "type"
  | "move"
  | "percent"
  | "menu"
  | "save"
  | "keyboard";

const shapes: Record<IconName, ReactNode> = {
  pen: (
    <>
      <path d="M12 19l7-7 3 3-7 7-3-3z" />
      <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
      <path d="M2 2l7.586 7.586" />
      <circle cx="11" cy="11" r="2" />
    </>
  ),
  select: <path d="M4 3l7.5 17 2.2-6.6L20 11.2 4 3z" />,
  erase: (
    <>
      <path d="M7 21l-4-4a2 2 0 010-3L13 4a2 2 0 013 0l5 5a2 2 0 010 3L11 21H7z" />
      <path d="M9 12l6 6" />
      <path d="M4 21h17" />
    </>
  ),
  pan: (
    <>
      <path d="M8 13V5.5a1.5 1.5 0 013 0V12" />
      <path d="M11 11.5V4a1.5 1.5 0 013 0v7.5" />
      <path d="M14 11.5V6a1.5 1.5 0 013 0v8" />
      <path d="M17 13.5V9a1.5 1.5 0 013 0v6.5a7 7 0 01-7 7h-1.5a6 6 0 01-4.8-2.4L4 15.5a1.6 1.6 0 012.4-2.1L8 15" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h9a7 7 0 010 14h-2" />
    </>
  ),
  redo: (
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9h-9a7 7 0 000 14h2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: (
    <>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  check: <path d="M4 12.5l5 5L20 6.5" />,
  alert: (
    <>
      <path d="M12 3.5l9.5 17h-19l9.5-17z" />
      <path d="M12 9v5M12 17.2v.2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.2v.2" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
  download: (
    <>
      <path d="M12 3v12M7 11l5 5 5-5" />
      <path d="M4 20h16" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4M7 8l5-5 5 5" />
      <path d="M4 20h16" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  play: <path d="M7 4l13 8-13 8V4z" />,
  shield: <path d="M12 3l8 3v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6l8-3z" />,
  file: (
    <>
      <path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6z" />
      <path d="M14 3v6h6M8 13h8M8 17h5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.7 3 4 6 4 9s-1.3 6-4 9c-2.7-3-4-6-4-9s1.3-6 4-9z" />
    </>
  ),
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  flipH: (
    <>
      <path d="M12 3v18M4 8l5 4-5 4V8zM20 8l-5 4 5 4V8z" />
    </>
  ),
  flipV: (
    <>
      <path d="M3 12h18M8 4l4 5 4-5H8zM8 20l4-5 4 5H8z" />
    </>
  ),
  rotateLeft: (
    <>
      <path d="M4 9a8 8 0 111.5 8.5" />
      <path d="M4 4v5h5" />
    </>
  ),
  rotateRight: (
    <>
      <path d="M20 9a8 8 0 10-1.5 8.5" />
      <path d="M20 4v5h-5" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3M8 11h6M11 8v6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3M8 11h6" />
    </>
  ),
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </>
  ),
  layers: <path d="M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  book: <path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 000 4h13M4 5v14" />,
  code: <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 4l-4 16" />,
  external: <path d="M14 4h6v6M10 14L20 4M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" />,
  type: <path d="M4 6V4h16v2M12 4v16M9 20h6" />,
  move: <path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3" />,
  percent: (
    <>
      <path d="M19 5L5 19" />
      <circle cx="7.5" cy="7.5" r="2.5" />
      <circle cx="16.5" cy="16.5" r="2.5" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  save: (
    <>
      <path d="M5 3h11l3 3v15H5V3z" />
      <path d="M8 3v6h8V3M8 21v-7h8v7" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6" />
    </>
  ),
};

export interface IconProps {
  name: IconName;
  className?: string;
  size?: number;
  strokeWidth?: number;
  style?: CSSProperties;
  "aria-hidden"?: boolean;
}

export function Icon({ name, className, size = 18, strokeWidth = 1.7, style, ...rest }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden={rest["aria-hidden"] ?? true}
      focusable="false"
    >
      {shapes[name]}
    </svg>
  );
}

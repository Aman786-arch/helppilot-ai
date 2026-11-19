const paths = {
  settings: "M9 3h6l1 4 4 1v8l-4 1-1 4H9l-1-4-4-1V8l4-1 1-4Zm6 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  home: "m3 10 9-7 9 7v11h-7v-7h-4v7H3V10Z",
  arrow: "M5 12h14m-6-6 6 6-6 6", "arrow-down": "M12 4v16m-6-6 6 6 6-6", back: "M19 12H5m6-6-6 6 6 6",
  inbox: "M4 4h16l2 11v5H2v-5L4 4ZM2 14h6l2 3h4l2-3h6", search: "m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  check: "m5 12 4 4L19 6", chevron: "m9 5 7 7-7 7",
  sparkles: "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3ZM20 2v4m-2-2h4",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M13 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  book: "M12 5v16M12 5C9 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-2-1-7-2-10 1Z", chart: "M4 3v18h17M8 16v-5m5 5V7m5 9V3",
  mail: "M3 5h18v14H3V5Zm0 1 9 7 9-7", send: "m22 2-7 20-4-9-9-4L22 2Zm0 0L11 13", clock: "M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  globe: "M2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20Zm10 10a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z", flag: "M4 22V3c6-5 10 5 16 0v11c-6 5-10-5-16 0",
  menu: "M4 6h16M4 12h16M4 18h16", close: "m6 6 12 12M6 18 18 6", info: "M12 11v6m0-10h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z", reset: "M3 10a9 9 0 1 1 2 8M3 3v7h7",
} as const;
export type IconName = keyof typeof paths;
export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d={paths[name]} /></svg>;
}

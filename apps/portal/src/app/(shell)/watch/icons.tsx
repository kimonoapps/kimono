/*
 * 墨 Watch's icons: line drawings on the 24 box, brushed like every line icon
 * in Kimono (the ink filter in globals.css), and the same drawings the phone
 * and TV use (watchShared's Icons.kt). Where Kimono has the icon these are
 * its paths; the rest are drawn to match.
 */
const paths = {
  play: "M8 5.5v13l10.5-6.5z",
  pause: "M9 5.5v13M15 5.5v13",
  back: "M19 12H5M11 6l-6 6 6 6",
  rw: "M5 12.5a7.5 7.5 0 1 0 2.2-5.3M5.5 3.5v4h4",
  ff: "M19 12.5a7.5 7.5 0 1 1-2.2-5.3M18.5 3.5v4h-4",
  add: "M12 5v14M5 12h14",
  check: "m5 12.5 4.5 4.5L19 7.5",
  up: "M7.5 10.5v9h-3v-9zM7.5 10.5L11 3.8a1.8 1.8 0 0 1 3.3 1.2l-.8 4.5h5a1.6 1.6 0 0 1 1.6 1.9l-1.4 6.6a1.8 1.8 0 0 1-1.8 1.5H7.5",
  down: "M7.5 13.5v-9h-3v9zM7.5 13.5L11 20.2a1.8 1.8 0 0 0 3.3-1.2l-.8-4.5h5a1.6 1.6 0 0 0 1.6-1.9l-1.4-6.6a1.8 1.8 0 0 0-1.8-1.5H7.5",
  love: "M12 19.5s-7-4.3-7-9.6a4 4 0 0 1 7-2.6a4 4 0 0 1 7 2.6c0 5.3-7 9.6-7 9.6z",
  info: "M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0zM12 11v5.5M12 7.8v.01",
  search: "M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0zM16 16l4 4",
  film: "M4 5h16v14H4zM4 9.5h16M4 14.5h16M8.5 5v4.5M15.5 5v4.5M8.5 14.5V19M15.5 14.5V19",
  bell: "M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10 20.5h4",
  dl: "M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  dldone: "M4.5 19.5h15M6.5 11l3.5 3.5 7.5-8",
  vol: "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a8 8 0 0 1 0 11",
  mute: "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5",
  fs: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  fsx: "M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5",
  eps: "M8 4.5h11.5v11H8zM4.5 8v11.5H16M12.5 7.5v5l3.5-2.5z",
  cc: "M3.5 5.5h17v13h-17zM10.5 10.2a2.4 2.4 0 1 0 0 3.6M17 10.2a2.4 2.4 0 1 0 0 3.6",
  speed: "M4.3 17.5a8.5 8.5 0 1 1 15.4 0M12 14.5l4.5-5.5",
  hd: "M3.5 5.5h17v13h-17zM7 9.5v5M10.5 9.5v5M7 12h3.5M13.5 9.5v5h1.5a2.5 2.5 0 0 0 0-5z",
  next: "M6.5 6v12l8.5-6zM17.5 6v12",
  close: "M6 6l12 12M18 6 6 18",
  more: "m6 9 6 6 6-6",
  dots: "M5.4 12a.6.6 0 1 0 1.2 0a.6.6 0 1 0-1.2 0zM11.4 12a.6.6 0 1 0 1.2 0a.6.6 0 1 0-1.2 0zM17.4 12a.6.6 0 1 0 1.2 0a.6.6 0 1 0-1.2 0z",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  home: "M4 11 12 4l8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
  hot: "M12 20.5c-3.4 0-5.8-2.4-5.8-5.6 0-3.5 2.6-5.4 3.9-8.6 1 1.7 1.2 3 1 4.5 1.6-.8 2.6-2.6 2.6-5.3 2.6 2 4.1 5.2 4.1 9 0 3.6-2.4 6-5.8 6z",
  bookmark: "M6.5 4h11v16.5L12 16.5l-5.5 4z",
  group: "M12.5 8.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM2.5 19.5c.8-3.3 3.4-5 6.5-5s5.7 1.7 6.5 5M19.6 9.5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0zM16.5 14.6c2.5.1 4.3 1.6 5 4.4",
  chat: "M4 5.5h16v10H10l-4.5 3.5v-3.5H4z",
  mood: "M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0zM8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2M9 9.5v.01M15 9.5v.01",
  link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
  send: "M4 4.5 20.5 12 4 19.5l2.5-7.5zM6.5 12h6",
  list: "M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.5M4.5 12h.5M4.5 17.5h.5",
  gear: "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0zM10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.9l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.9L4.3 8.8 6 5.9l2.2.8 1.6-.9z",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "kw-ic" }: { name: IconName; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

/** The back and forward ten-second marks, with the number inside. */
export function SeekIcon({ name }: { name: "rw" | "ff" }) {
  return <span className="kw-seek-ic"><Icon name={name} /><small>10</small></span>;
}

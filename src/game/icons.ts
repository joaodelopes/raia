import type { Corps } from '../sim/corps';
import type { Resource } from '../sim/data';

const svg = (body: string) => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" width="24" height="24">${body}</svg>`;
const line = (d: string) => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
const grain = (x: number, y: number, r: number) => `<ellipse cx="${x}" cy="${y}" rx="1.9" ry="3.1" transform="rotate(${r} ${x} ${y})"/>`;

/** Recursos: desenhos a cores, os mesmos na interface e nos balões por cima das oficinas. */
export const RES_ICON: Record<Resource | 'soldado', string> = {
  madeira: svg('<rect x="5" y="4.5" width="13" height="7" rx="3.5" fill="#a8652f"/><circle cx="17.5" cy="8" r="3.5" fill="#f0c388"/><circle cx="17.5" cy="8" r="1.6" fill="none" stroke="#b97a3f" stroke-width="1.1"/><rect x="2" y="12" width="15" height="7.6" rx="3.8" fill="#8a4f22"/><path d="M6 14.6h5M8 17h5" stroke="#6b3a16" stroke-width="1.1" stroke-linecap="round"/><circle cx="16.8" cy="15.8" r="3.8" fill="#f0c388"/><circle cx="16.8" cy="15.8" r="1.8" fill="none" stroke="#b97a3f" stroke-width="1.1"/>'),
  pedra: svg('<path d="M3 18.5 5 10l6-4.5 7 2 3.5 6.5-1.5 4.5Z" fill="#a9a59b"/><path d="m5 10 6-4.5 1.5 5.5-4 3.5Z" fill="#d6d2c7"/><path d="m12.5 11 5.5-3.5 3.5 6.5-5 1Z" fill="#c0bcb0"/><path d="m8.5 14.5 4-3.5 4 4-1 3.5H8Z" fill="#8f8b81"/>'),
  cereal: svg(`<path d="M12 22c0-5 .2-9 0-13" stroke="#c98a1b" stroke-width="1.7" stroke-linecap="round" fill="none"/><g fill="#f4b92e">${grain(12, 5, 0)}${grain(8.7, 8.4, -35)}${grain(15.3, 8.4, 35)}${grain(8.5, 12.8, -35)}${grain(15.5, 12.8, 35)}</g><g fill="#ffd970">${grain(11.5, 4.6, 0)}</g>`),
  pao: svg('<path d="M2.5 14.5c0-5 4.5-8.5 9.5-8.5s9.5 3.5 9.5 8.5c0 3-2 4-4 4h-11c-2 0-4-1-4-4Z" fill="#c9782f"/><path d="M4.5 12.5C5.5 9 8.5 7.5 12 7.5s6.5 1.5 7.5 5c-2.5-2-5-2.7-7.5-2.7s-5 .7-7.5 2.7Z" fill="#eba655"/><path d="m8 9.5 1.7 3.5M12 8.8v3.7M16 9.5 14.3 13" stroke="#fbe0b0" stroke-width="1.5" stroke-linecap="round"/>'),
  queijo: svg('<path d="M2.5 13.5 14 5.5c4 .6 7 3.5 7.5 8Z" fill="#ffe08a"/><path d="M2.5 13.5h19V19a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 19Z" fill="#f7bd35"/><path d="M2.5 13.5h19V15h-19Z" fill="#e09a1d"/><g fill="#d18d17"><circle cx="8" cy="17.600" r="1.5"/><circle cx="16.5" cy="18" r="1.200"/><circle cx="12.5" cy="16.700" r=".8"/></g><ellipse cx="14.5" cy="9.800" rx="1.600" ry="1" fill="#eebb45"/>'),
  enchidos: svg('<path d="M4 3.5h16" stroke="#8a5a34" stroke-width="2.200" stroke-linecap="round"/><path d="M7 4v2M12.5 4v2M17.5 4v2" stroke="#e8dcc0" stroke-width="1.300"/><path d="M7 6c-3.5 4-3.5 11 0 15 3-1 3.200-4 2-7.5S8.5 8 7 6Z" fill="#a83226"/><path d="M12.5 6c-2.5 4-2.5 10 .5 13.5 2.800-1 3-4 1.800-7S13.800 8 12.5 6Z" fill="#c2452f"/><path d="M17.5 6c-2 4-1.800 9 .8 12.5 2.700-1 2.700-3.700 1.5-6.5S18.700 8 17.5 6Z" fill="#8f2a22"/><path d="M6 9.5c-1 2.5-1 5 0 7.5M12 9c-.7 2-.7 4.5.2 6.800M17.200 9c-.5 2-.3 4 .5 6" stroke="#ec9a7e" stroke-width="1.100" stroke-linecap="round" fill="none"/>'),
  vinho: svg('<path d="M7 3h7l-.8 3c2.800 1.5 4.300 4.5 4.300 7.5 0 4.5-3 8-7 8s-7-3.5-7-8c0-3 1.5-6 4.300-7.5Z" fill="#c8743c"/><path d="M13.200 6c2.800 1.5 4.300 4.5 4.300 7.5 0 4.5-3 8-7 8 3.5-2.5 5-10 2.700-15.5Z" fill="#9c5326"/><path d="M6.5 2.5h8" stroke="#e8a36a" stroke-width="1.800" stroke-linecap="round"/><path d="M14.5 12h7c.3 3.5-1 5-3.5 5s-3.800-1.5-3.5-5Z" fill="#8e1f3c"/><path d="M14.5 12h7l-.1-1.5h-6.800Z" fill="#f2d8df"/><path d="M18 17v3.5M16 21h4" stroke="#f2d8df" stroke-width="1.5" stroke-linecap="round"/>'),
  cortica: svg('<path d="M5 6.5C5 4 19 4 19 6.5L17.5 19c0 2.3-11 2.3-11 0Z" fill="#c1814a"/><ellipse cx="12" cy="6.4" rx="7" ry="2.3" fill="#e5b07c"/><g fill="#8f5627"><circle cx="9.5" cy="12" r=".9"/><circle cx="13.5" cy="10.8" r=".7"/><circle cx="14.5" cy="15" r="1"/><circle cx="10.5" cy="16.5" r=".7"/><circle cx="8" cy="14.8" r=".5"/></g>'),
  moeda: svg('<circle cx="12" cy="12.6" r="9" fill="#c98a1b"/><circle cx="12" cy="11.6" r="9" fill="#ffc93c"/><circle cx="12" cy="11.6" r="6.6" fill="none" stroke="#d99a1f" stroke-width="1.3"/><path d="M12 7.6v8M8.3 10.3h7.4" stroke="#b97a12" stroke-width="2.2" stroke-linecap="round"/>'),
  armas: svg('<path d="M20.5 3.5 19.5 8l-9 9-3.5-3.5 9-9Z" fill="#dfe6ec"/><path d="m20.5 3.5-1 4.5-9 9-1.7-1.7Z" fill="#a9b6c2"/><path d="m4.8 12.3 6.9 6.9" stroke="#e0a02c" stroke-width="2.6" stroke-linecap="round"/><path d="m7 17-3 3" stroke="#7a4320" stroke-width="3" stroke-linecap="round"/><circle cx="3.5" cy="20.5" r="1.6" fill="#e0a02c"/>'),
  azeite: svg('<path d="M9.5 3h5v4c0 1.6 3.8 3.4 3.8 7.6V19a3 3 0 0 1-3 3H8.7a3 3 0 0 1-3-3v-4.4C5.7 10.4 9.5 8.6 9.5 7Z" fill="#c6d64a"/><path d="M14.5 7c0 1.6 3.8 3.4 3.8 7.6V19a3 3 0 0 1-3 3h-2.2c3.4-2.6 3.5-11 .4-15Z" fill="#9aae28"/><rect x="8.6" y="2" width="6.8" height="2.6" rx="1.2" fill="#a8652f"/><path d="M9 13.5c0-1.8 1-2.8 1.6-3.6" stroke="#f1f7b0" stroke-width="1.5" stroke-linecap="round" fill="none"/><circle cx="19" cy="6" r="2.3" fill="#5c7a22"/>'),
  polvora: svg('<path d="M5 6.5c-1.6 3.5-1.6 8.5 0 12.5h14c1.6-4 1.6-9 0-12.5Z" fill="#a4502a"/><path d="M15.5 6.5c1.4 4 1.4 9 0 12.5H19c1.6-4 1.6-9 0-12.5Z" fill="#7d3819"/><path d="M4.3 9.2h15.4M4.3 16.2h15.4" stroke="#3a3f47" stroke-width="1.9"/><ellipse cx="12" cy="6.5" rx="7" ry="2.5" fill="#d98a55"/><ellipse cx="12" cy="6.4" rx="5" ry="1.6" fill="#23262b"/><path d="M12 6c0-2.5 2-3 3.5-4" stroke="#e8d9b0" stroke-width="1.3" fill="none" stroke-linecap="round"/><circle cx="16" cy="1.9" r="1.5" fill="#ffb02e"/>'),
  canhao: svg('<path d="M3 9.5 17.5 5l3 .3 1 3.2-2.3 1.8L6 15.5c-2.5.6-4.5-4.5-3-6Z" fill="#d79a3c"/><path d="m4.3 14.6 14.9-4.3 2.3-1.8-.5-1.6L4 12.5Z" fill="#a86f1f"/><path d="M8 13.5 3 20" stroke="#7a4320" stroke-width="2.6" stroke-linecap="round"/><circle cx="11" cy="16.5" r="4.7" fill="#5b3216"/><circle cx="11" cy="16.5" r="3" fill="#c98a55"/><path d="M11 12.5v8M7 16.5h8" stroke="#5b3216" stroke-width="1.3"/><circle cx="11" cy="16.5" r="1.2" fill="#3a3f47"/>'),
  soldado: svg('<path d="M12 2.5 20 5v6.5c0 5-3.5 8.3-8 10-4.5-1.7-8-5-8-10V5Z" fill="#2f63c4"/><path d="M12 2.5 20 5v6.5c0 5-3.5 8.3-8 10Z" fill="#234fa3"/><path d="M12 6v11M7.5 10h9" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>')
};

/** Os três tipos de tropa: a lança, a besta (depois, a arma de fogo) e o cavalo. */
export const CORPS_ICON: Record<Corps, string> = {
  lanca: svg('<path d="M4 20.5 16.5 8" stroke="#b9793f" stroke-width="2.400" stroke-linecap="round"/><path d="M20.800 3.200 19.600 10l-2.300-1.300L14 5.800Z" fill="#dfe6ec"/><path d="M20.800 3.200 14 5.800l3.300 2.900Z" fill="#a9b6c2"/><path d="m13.300 8.200 3 3-2.600 1.5-1.900-1.900Z" fill="#e24b34"/>'),
  besta: svg('<path d="M4.5 19.5 17 7" stroke="#b9793f" stroke-width="3" stroke-linecap="round"/><path d="M9 3.800c5-.6 10.700 5 11.300 11.200" stroke="#8fa0ad" stroke-width="2.600" stroke-linecap="round" fill="none"/><path d="M9 3.800 10.700 13.300 20.300 15" stroke="#f6e7c4" stroke-width="1.100" fill="none" stroke-linejoin="round"/><path d="m21.5 2.5-1.300 4.200-2.900-2.900Z" fill="#ffc93c"/><path d="m11 13 8-8" stroke="#ffc93c" stroke-width="1.5"/>'),
  cavalo: svg('<path d="M6.5 21c-.6-5 .3-9.5 3.400-12.800L9.700 3.5l3.5 2.300c4 .4 6.300 3.200 7.600 7.600.4 1.5-.8 2.700-2.300 2.400l-3.300-.8c-1.300-.3-1.700.6-1.300 1.700.6 1.5 1.200 2.700 1.100 4.300Z" fill="#c98a52"/><path d="M6.5 21c-.6-5 .3-9.5 3.400-12.800L9.700 3.5l1.700 1.100c-3.300 4-4 9.5-2.600 16.400Z" fill="#6e4326"/><circle cx="14.600" cy="9.600" r="1" fill="#2b1a10"/><path d="m15.5 15.100 4.800-3.200" stroke="#7c2a1c" stroke-width="1.300"/>')
};

/** Símbolos da interface (herdam a cor do texto). */
export const UI = {
  pull: line('M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4'),
  square: line('M4 6.500h16v11H4ZM4 6.500v-2h3v2M17 6.500v-2h3v2'),
  door: line('M4 21V4h16v17M8.500 21v-7a3.500 3.500 0 0 1 7 0v7'),
  people: line('M8.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2 20c0-3.5 2.8-6 6.5-6s6.5 2.5 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2.4.7 4 2.8 4 5.5'),
  shield: line('M12 3 19.5 5.5V11c0 4.8-3.3 8-7.5 9.8C7.8 19 4.5 15.8 4.5 11V5.5Z'),
  swords: line('m4 4 11 11M4 4v3l9.5 9.5M20 4 9 15M20 4v3l-9.5 9.5M13 18l5-5M11 18l-5-5M17 17l3.5 3.5M7 17l-3.5 3.5'),
  bell: line('M5 17h14l-1.8-2.6V10a5.2 5.2 0 0 0-10.4 0v4.4ZM12 4.8V3M9.8 19.6a2.3 2.3 0 0 0 4.4 0M2.6 9.5A9.5 9.5 0 0 1 5 4.6M21.4 9.5A9.5 9.5 0 0 0 19 4.600'),
  sack: line('M9 7.5C5.5 10 3.5 21 7 21h10c3.5 0 1.5-11-2-13.5ZM8.5 7.5h7M9.5 7.5 8 3.5c1.5.9 2.5.9 4 0 1.5.9 2.5.9 4 0l-1.5 4M9.5 14.5l1.800 1.800 3.400-3.600'),
  hammer: line('m13 8 7.5 7.5a2 2 0 0 1-2.8 2.8L10.2 10.8M7 12.5 13.5 6c-2-2.5-5-3.3-8-2.5l3 3-1 2.5-2.5 1Z'),
  gear: line('M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM19 12c0-.5 0-1-.1-1.4l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2.4-1.4L13.9 3h-3.8l-.3 2.3a7 7 0 0 0-2.4 1.4l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.8l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2.4 1.4l.3 2.3h3.8l.3-2.3a7 7 0 0 0 2.4-1.4l2.3 1 2-3.4-2-1.5c.1-.4.1-.9.1-1.4Z'),
  menu: line('M4 6.5h16M4 12h16M4 17.5h16'),
  home: line('M3.5 11.5 12 4l8.5 7.5M6 9.8V20h12V9.8M10 20v-5.5h4V20'),
  plus: line('M12 5v14M5 12h14'),
  minus: line('M5 12h14'),
  rotL: line('M4 5v5h5M4.6 10A8 8 0 1 1 4 13.5'),
  rotR: line('M20 5v5h-5M19.4 10A8 8 0 1 0 20 13.5'),
  close: line('M6 6l12 12M18 6 6 18'),
  check: line('m5 12.5 4.5 4.5L19 7'),
  trash: line('M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5'),
  crown: line('M4 18h16M4.5 18 3 8l5 4 4-7 4 7 5-4-1.5 10'),
  lock: line('M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3'),
  flag: line('M6 21V4M6 4.5c4-2 7 2 12 0v9c-5 2-8-2-12 0'),
  chevron: line('m6 9 6 6 6-6'),
  arrow: line('M4 12h15M13 6l6 6-6 6'),
  warn: line('M12 4 2.5 20h19ZM12 10v4.5M12 17.3v.2'),
  road: line('M7 21 9.5 3M17 21 14.5 3M12 4.5v2.5M12 10.5v3M12 17v3'),
  wall: line('M3 21V8h3v2.5h3V8h6v2.5h3V8h3v13ZM3 14.5h18M9 14.5V21M15 14.5V21'),
  hands: line('M2.5 8.5 7 6l4 1.5M21.5 8.5 17 6l-4.5 1L8.8 10.4c.8 1.6 2.6 1.6 4 .4l1.2-.8 5 4.6c.9.9-.4 2.4-1.5 1.6M2.5 15.5l3 .5 4.6 3.6c1 .7 2.2-.2 1.8-1.2 1.2.6 2.6-.4 2-1.6 1.3.4 2.4-.9 1.8-2'),
  again: line('M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5'),
  gift: line('M4 11h16v9.5H4ZM3 7.5h18V11H3ZM12 7.5v13M12 7.5C8 7.5 7 3 9.5 3S12 7.5 12 7.5 12 3 14.5 3s1.5 4.5-2.5 4.5'),
  mouse: line('M12 3a6 6 0 0 0-6 6v6a6 6 0 0 0 12 0V9a6 6 0 0 0-6-6ZM12 3v7M6 10h12'),
  expand: line('M9 4H4v5M4 4l6 6M15 20h5v-5M20 20l-6-6'),
  map: line('M3 6.5 9 4l6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20ZM9 4v13.5M15 6.5V20'),
  time: line('M6.5 3.5h11M6.5 20.5h11M8 3.5V7c0 2.5 4 3 4 5s-4 2.5-4 5v3.5M16 3.5V7c0 2.5-4 3-4 5s4 2.5 4 5v3.5'),
  undo: line('M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-4'),
  move: line('M12 3v18M3 12h18M9 5.5 12 3l3 2.5M9 18.5l3 2.5 3-2.5M5.5 9 3 12l2.5 3M18.5 9l2.5 3-2.5 3'),
  up: line('M12 20V5M5.5 11.5 12 5l6.5 6.5'),
  book: line('M12 6.5C9.5 4.5 6.5 4 3 4.5v14c3.5-.5 6.5 0 9 2 2.5-2 5.5-2.5 9-2v-14c-3.5-.5-6.5 0-9 2ZM12 6.5v14'),
  eye: line('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z'),
  back: line('M20 12H5M11 6l-6 6 6 6'),
  meal: line('M3.5 12h17a8.5 8.5 0 0 1-5.5 7.5h-6A8.5 8.5 0 0 1 3.5 12ZM8 8.5c-1-1.5 1-2.5 0-4M12 8.5c-1-1.5 1-2.5 0-4M16 8.5c-1-1.5 1-2.5 0-4'),
  heart: line('M12 20.500C5 15.500 3 12 3 8.800A4.600 4.600 0 0 1 12 6.700a4.600 4.600 0 0 1 9 2.100c0 3.200-2 6.700-9 11.700Z'),
  help: line('M9 9a3 3 0 1 1 4.300 2.700c-.9.5-1.300 1-1.300 2.100M12 17.300v.2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'),
  helm: line('M5 20v-8a7 7 0 0 1 14 0v8h-4.5v-5.5h-5V20ZM12 5V2.5M9.5 14.5h5'),
  pick: line('M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9l7 3-3 1-1 3Z'),
  /** Coroa de louros: o prestígio. */
  laurel: svg('<path d="M10.6 21C6 19.7 3.4 15.8 3.6 10.6M13.4 21c4.6-1.3 7.2-5.2 7-10.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><g fill="currentColor"><ellipse cx="4.3" cy="5.6" rx="1.5" ry="3" transform="rotate(18 4.3 5.6)"/><ellipse cx="7" cy="9.2" rx="1.5" ry="3" transform="rotate(38 7 9.2)"/><ellipse cx="8" cy="13.4" rx="1.5" ry="3" transform="rotate(48 8 13.4)"/><ellipse cx="10" cy="17.2" rx="1.4" ry="2.7" transform="rotate(64 10 17.2)"/><ellipse cx="19.7" cy="5.6" rx="1.5" ry="3" transform="rotate(-18 19.7 5.6)"/><ellipse cx="17" cy="9.2" rx="1.5" ry="3" transform="rotate(-38 17 9.2)"/><ellipse cx="16" cy="13.4" rx="1.5" ry="3" transform="rotate(-48 16 13.4)"/><ellipse cx="14" cy="17.2" rx="1.4" ry="2.7" transform="rotate(-64 14 17.2)"/></g>'),
  star: svg('<path d="m12 3 2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7Z" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1.3" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.3" fill="currentColor"/>'),
  play: svg('<path d="M7.5 5.2v13.6c0 .8.9 1.3 1.6.8l10-6.8c.6-.4.6-1.2 0-1.6l-10-6.8c-.7-.5-1.6 0-1.6.8Z" fill="currentColor"/>')
};

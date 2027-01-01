// Avatar pemain: gambar kartun benda saja. Tanpa wajah, hewan, atau manusia.
// Data murni (tanpa DOM) supaya bisa dipakai juga oleh aturan permainan dan tes.

const INK = '#171a4d';
const PAPER = '#fffdf6';

/** Garis tebal berkontur: kontur gelap di bawah, warna di atas. */
const line = (d, color, w) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 4}"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`;

export const AVATARS = [
  { id: 'roket', name: 'Roket', bg: '#7cc7ff', art: () => `
    <g transform="rotate(40 32 32)">
      <path d="M24 33 L15 46 L24 43Z M40 33 L49 46 L40 43Z" fill="#ff5a43"/>
      <path d="M32 8 C43 17 44 32 41 44 L23 44 C20 32 21 17 32 8Z" fill="${PAPER}"/>
      <path d="M32 8 C37 12 40 17 40.8 23 L23.2 23 C24 17 27 12 32 8Z" fill="#ff5a43"/>
      <circle cx="32" cy="31" r="5" fill="#7cc7ff"/>
      <path d="M26.5 44 Q32 62 37.5 44Z" fill="#ffc83d"/>
    </g>` },
  { id: 'pizza', name: 'Pizza', bg: '#ffa56b', art: () => `
    <path d="M11 21 Q32 11 53 21 L32 56Z" fill="#ffc83d"/>
    <path d="M9.5 19 Q32 7 54.5 19 Q56 25 52 23 Q32 14 12 23 Q8 25 9.5 19Z" fill="#e8923a"/>
    <circle cx="23" cy="27" r="3.6" fill="#ff5a43"/><circle cx="35" cy="32" r="4.2" fill="#ff5a43"/>
    <circle cx="40" cy="25" r="2.8" fill="#ff5a43"/><circle cx="30" cy="44" r="2.6" fill="#ff5a43"/>` },
  { id: 'payung', name: 'Payung', bg: '#b9a8ff', art: () => `
    <path d="M32 33 V50 Q32 56 26.5 56 Q22.5 56 22.5 52" fill="none" stroke="${INK}" stroke-width="6.5"/>
    <path d="M32 33 V50 Q32 56 26.5 56 Q22.5 56 22.5 52" fill="none" stroke="#fffdf6" stroke-width="2.6"/>
    <path d="M7 33 C7 18 19 10 32 10 C45 10 57 18 57 33 Q50.5 28.5 44.5 33 Q38 28.5 32 33 Q26 28.5 19.5 33 Q13.5 28.5 7 33Z" fill="#ff5a43"/>
    <path d="M32 10 C26.5 15 24.5 25 26 30.5 Q29 29.5 32 33 Q35 29.5 38 30.5 C39.5 25 37.5 15 32 10Z" fill="${PAPER}"/>
    <path d="M32 10 V5" stroke="${INK}" stroke-width="2.6"/>` },
  { id: 'bohlam', name: 'Bohlam', bg: '#4fd1c5', art: () => `
    <path d="M32 7 C21 7 14.5 15 14.5 24 C14.5 31 19 34.5 22 39 L22 43 L42 43 L42 39 C45 34.5 49.5 31 49.5 24 C49.5 15 43 7 32 7Z" fill="#ffe36e"/>
    <path d="M26 31 L29 22 L32 31 L35 22 L38 31" fill="none" stroke="#e8923a" stroke-width="2.4"/>
    <rect x="22" y="43" width="20" height="6" rx="2" fill="#c7cbe8"/><rect x="25" y="49" width="14" height="6" rx="3" fill="#8f94bd"/>
    <path d="M21 21 Q23 14 29 11.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` },
  { id: 'kaktus', name: 'Kaktus', bg: '#ffe08a', art: () => `
    ${line('M26 33 H21 Q18 33 18 30 V24', '#35d09a', 6)}
    ${line('M38 29 H43 Q46 29 46 26 V20', '#35d09a', 6)}
    <rect x="25.5" y="10" width="13" height="38" rx="6.5" fill="#35d09a"/>
    <circle cx="32" cy="9" r="3.4" fill="#ff7eb6"/>
    <path d="M32 18 v3 M32 28 v3 M32 38 v3 M29 23 v2 M35 33 v2" stroke="${INK}" stroke-width="1.6" fill="none"/>
    <path d="M17 44 H47 L43 58 H21Z" fill="#ff8a5b"/><rect x="15.5" y="41" width="33" height="6" rx="2.5" fill="#ff9d73"/>` },
  { id: 'cupcake', name: 'Cupcake', bg: '#8fe3b8', art: () => `
    <path d="M17 36 H47 L43 57 H21Z" fill="#ff7eb6"/>
    <path d="M26 37 L27 56 M32 37 V56 M38 37 L37 56" stroke="#fff" stroke-width="1.8" opacity=".7" fill="none"/>
    <path d="M14 36 C10 35 11 27 18 27.5 C17 19 26 14 32 19 C38 14 47 19 46 27.5 C53 27 54 35 50 36Z" fill="${PAPER}"/>
    <circle cx="32" cy="13" r="4.2" fill="#ff5a43"/><path d="M33 9 Q36 5 40 5" fill="none" stroke="${INK}" stroke-width="2"/>
    <path d="M21 29 l3 -2 M30 25 l3 1 M39 28 l-1 -3 M45 31 l-3 1" stroke="#35d09a" stroke-width="2.4" stroke-linecap="round"/>` },
  { id: 'kunci', name: 'Kunci', bg: '#ff8fc0', art: () => `
    ${line('M30 30 L52 52', '#ffc83d', 6)}
    ${line('M44.5 44.5 L39.5 49.5', '#ffc83d', 3.6)}
    ${line('M50 50 L45 55', '#ffc83d', 3.6)}
    <circle cx="23" cy="23" r="13" fill="#ffc83d"/><circle cx="23" cy="23" r="5" fill="#ff8fc0"/>` },
  { id: 'perahu', name: 'Perahu layar', bg: '#ffd166', art: () => `
    <path d="M33 13 Q50 25 51 41 H33Z" fill="${PAPER}"/><path d="M29 20 Q16 30 13 41 H29Z" fill="#ff5a43"/>
    <path d="M31 9 V43" stroke="${INK}" stroke-width="3"/><path d="M31 9 L40 11.5 L31 14Z" fill="#35d09a"/>
    <path d="M8 43 H56 L48 56 H16Z" fill="#2b32b2"/><path d="M12 47.5 H52" stroke="#ffc83d" stroke-width="2.4"/>` },
  { id: 'balon', name: 'Balon udara', bg: '#b6e35a', art: () => `
    <path d="M32 6 C13 6 9 23 19 37 L45 37 C55 23 51 6 32 6Z" fill="#ff5a43"/>
    <path d="M32 6 C25.5 14 24 27 26 37 H38 C40 27 38.5 14 32 6Z" fill="#ffc83d"/>
    <path d="M22 39 L26.5 49 M42 39 L37.5 49" stroke="${INK}" stroke-width="2.2" fill="none"/>
    <rect x="25" y="49" width="14" height="9" rx="2" fill="#c98a4b"/><path d="M25 53.5 H39" stroke="${INK}" stroke-width="1.8"/>` },
  { id: 'teko', name: 'Teko', bg: '#ff8c8c', art: () => `
    ${line('M14 31 Q4 31 5.5 41 Q7.5 50 15 46', '#fffdf6', 3.5)}
    <path d="M45 35 Q57 31 57 20 L52.5 20.5 Q52 28 43 30Z" fill="${PAPER}"/>
    <ellipse cx="30" cy="39" rx="19" ry="14.5" fill="${PAPER}"/>
    <path d="M18 29 Q30 14 42 29Z" fill="#7cc7ff"/><circle cx="30" cy="15.5" r="3.4" fill="#7cc7ff"/>
    <path d="M12 41 Q30 47 48 41" fill="none" stroke="#2b32b2" stroke-width="2.6"/>
    <rect x="20" y="52" width="20" height="4" rx="2" fill="#c7cbe8"/>` },
  { id: 'kamera', name: 'Kamera', bg: '#d9a3ff', art: () => `
    <rect x="21" y="13" width="15" height="9" rx="2.5" fill="#c7cbe8"/>
    <rect x="7" y="19" width="50" height="35" rx="7" fill="${PAPER}"/>
    <path d="M7 29 H57 V26 A7 7 0 0 0 50 19 H14 A7 7 0 0 0 7 26Z" fill="#ff5a43"/>
    <circle cx="32" cy="40" r="11.5" fill="${INK}"/><circle cx="32" cy="40" r="7" fill="#7cc7ff"/>
    <circle cx="29.5" cy="37.5" r="2.2" fill="#fff" stroke="none"/><rect x="46" y="22" width="6" height="3.6" rx="1" fill="#ffc83d" stroke-width="1.6"/>` },
  { id: 'eskrim', name: 'Es krim', bg: '#8be3d8', art: () => `
    <path d="M21 31 H43 L32 59Z" fill="#e8a35a"/>
    <path d="M24.5 36 L40 43 M28 45 L37 50 M37.5 33 L26 39 M33 46 L24.5 41" stroke="#b8732c" stroke-width="1.7" fill="none"/>
    <path d="M18 32 C13 20 22 11 32 11 C42 11 51 20 46 32 Q43 35.5 40 32 Q36 36 32 32 Q28 36 24 32 Q21 35.5 18 32Z" fill="#ff7eb6"/>
    <circle cx="32" cy="9" r="4.2" fill="#ff5a43"/>
    <path d="M24 21 l3 2 M35 19 l3 -1 M30 27 l2 -2 M40 25 l-2 2" stroke="#fffdf6" stroke-width="2.4" stroke-linecap="round"/>` },
  { id: 'awan', name: 'Awan', bg: '#5a67e8', art: () => `
    <path d="M18 42 C8 42 6 30 15 28 C14 18 25 13 31 19 C35 10 50 13 49.5 24 C59 24 60 42 49 42Z" fill="${PAPER}"/>
    <path d="M21 48 L18.5 55 M32 48 L29.5 55 M43 48 L40.5 55" stroke="#7cc7ff" stroke-width="3.6" stroke-linecap="round"/>` },
  { id: 'planet', name: 'Planet', bg: '#ffb86b', art: () => `
    <g transform="rotate(-22 32 32)">
      <path d="M5 32 A27 9 0 0 1 59 32" fill="none" stroke="${INK}" stroke-width="7.5"/><path d="M5 32 A27 9 0 0 1 59 32" fill="none" stroke="#ff7eb6" stroke-width="3.5"/>
      <circle cx="32" cy="32" r="14" fill="#7a5cff"/>
      <path d="M19 28 Q32 33 45 26 M19.5 37 Q32 42 44.5 36" fill="none" stroke="#b9a8ff" stroke-width="2.8"/>
      <path d="M5 32 A27 9 0 0 0 59 32" fill="none" stroke="${INK}" stroke-width="7.5"/><path d="M5 32 A27 9 0 0 0 59 32" fill="none" stroke="#ff7eb6" stroke-width="3.5"/>
    </g>` },
  { id: 'kado', name: 'Kado', bg: '#ffc2a0', art: () => `
    <rect x="12" y="31" width="40" height="24" rx="2.5" fill="#ff5a43"/>
    <rect x="9" y="23" width="46" height="10" rx="2.5" fill="#ff7a66"/>
    <rect x="28" y="23" width="8" height="32" fill="#ffc83d"/>
    <path d="M32 23 C22 7 11 15 23 23Z M32 23 C42 7 53 15 41 23Z" fill="#ffc83d"/>` },
  { id: 'jangkar', name: 'Jangkar', bg: '#4f6bf0', art: () => `
    ${line('M32 17 V54', PAPER, 4.5)}${line('M24 24 H40', PAPER, 4.5)}
    ${line('M12 40 Q15 54 32 54 Q49 54 52 40', PAPER, 4.5)}
    <path d="M7.5 43 L13.5 33 L21 43Z M56.5 43 L50.5 33 L43 43Z" fill="${PAPER}"/>
    <circle cx="32" cy="12" r="5" fill="none" stroke="${INK}" stroke-width="7.5"/><circle cx="32" cy="12" r="5" fill="none" stroke="${PAPER}" stroke-width="3.5"/>` },
];

export const AVATAR_IDS = AVATARS.map((a) => a.id);
export const avatarOf = (id) => AVATARS.find((a) => a.id === id) || AVATARS[0];
export const validAvatar = (id) => AVATAR_IDS.includes(id);

/** Menghasilkan SVG avatar (lingkaran penuh). Ukuran diatur lewat CSS. */
export function avatarSvg(id) {
  const a = avatarOf(id);
  return `<svg class="avt" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" fill="${a.bg}"/><g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${a.art()}</g></svg>`;
}

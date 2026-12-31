// View-orientation icons: a little isometric cube with the face you look at filled in,
// and flat car drawings. Original artwork; currentColor only.
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' };
const F = { fill: 'currentColor', fillOpacity: 0.85, stroke: 'none' };

// the cube's three faces: top, front (left), side (right)
const TOP = 'M10 2l6.9 4L10 10 3.1 6z';
const FRONT = 'M3.1 6L10 10v8l-6.9-4z';
const SIDE = 'M10 10l6.9-4v8L10 18z';
const OUTLINE = 'M10 2l6.9 4v8L10 18l-6.9-4V6zM3.1 6L10 10l6.9-4M10 10v8';

const cube = (face) => (
  <>
    <path d={face} {...F} />
    <path d={OUTLINE} {...S} />
  </>
);

const ARROW_LEFT = 'M16 3.5H4.5M7 1.5L4.5 3.5l2.5 2';

const ICONS = {
  iso: (
    <>
      <path d={TOP} fill="currentColor" fillOpacity="0.5" stroke="none" />
      <path d={FRONT} fill="currentColor" fillOpacity="0.3" stroke="none" />
      <path d={SIDE} fill="currentColor" fillOpacity="0.14" stroke="none" />
      <path d={OUTLINE} {...S} />
    </>
  ),
  front: cube(FRONT),
  side: cube(SIDE),
  top: cube(TOP),
  // two wheels in side view, the roll axis sloping above them
  axis: (
    <>
      <circle cx="5" cy="13.8" r="4.2" {...S} />
      <circle cx="15" cy="13.8" r="4.2" {...S} />
      <path d="M1.2 8l17.6-4" {...S} strokeLinecap="butt" strokeDasharray="2.8 2.2" />
    </>
  ),
  // front suspension seen from ahead: tires, double wishbone links, a hollow center box
  'front-front': (
    <>
      <rect x="1.4" y="4" width="2.8" height="12" rx="1" {...S} />
      <rect x="15.8" y="4" width="2.8" height="12" rx="1" {...S} />
      <rect x="8.2" y="7.6" width="3.6" height="4.8" rx="0.6" {...S} />
      <path d="M4.2 5.2L8.2 7.9M4.2 14.8L8.2 12.1M15.8 5.2L11.8 7.9M15.8 14.8L11.8 12.1" {...S} />
    </>
  ),
  // rear: the same, with a filled differential and a drive shaft out to each hub
  'rear-front': (
    <>
      <rect x="1.4" y="4" width="2.8" height="12" rx="1" {...S} />
      <rect x="15.8" y="4" width="2.8" height="12" rx="1" {...S} />
      <path d="M4.2 5.2L8.2 7.9M4.2 14.8L8.2 12.1M15.8 5.2L11.8 7.9M15.8 14.8L11.8 12.1" {...S} />
      <path d="M4.2 10h4M11.8 10h4" {...S} strokeWidth="2" strokeLinecap="butt" />
      <rect x="8.2" y="7.6" width="3.6" height="4.8" rx="0.6" {...F} />
    </>
  ),
  // one corner from the side: wheel, A-arm triangle, arrow toward the front (left)
  'front-side': (
    <>
      <circle cx="7.5" cy="12.8" r="5.2" {...S} />
      <path d="M7.5 12.8L18 9.8v6z" {...S} />
      <circle cx="7.5" cy="12.8" r="1" {...F} />
      <path d={ARROW_LEFT} {...S} />
    </>
  ),
  'rear-side': (
    <>
      <circle cx="7.5" cy="12.8" r="5.2" {...S} />
      <path d="M7.5 12.8L18 9.8v6z" {...S} />
      <circle cx="7.5" cy="12.8" r="2.6" {...F} />
      <path d={ARROW_LEFT} {...S} />
    </>
  ),
  expand: <path d="M12.5 3H17v4.5M17 3l-5.5 5.5M7.5 17H3v-4.5M3 17l5.5-5.5" {...S} />,
  collapse: <path d="M12 3.5V8h4.5M17 3l-5 5M8 16.5V12H3.5M3 17l5-5" {...S} />,
};

export function ViewIcon({ name }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      {ICONS[name] ?? ICONS.iso}
    </svg>
  );
}

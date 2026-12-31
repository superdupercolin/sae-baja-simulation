const PATHS = {
  play: <path d="M5 3.2v9.6l7.6-4.8z" fill="currentColor" />,
  pause: <path d="M4.3 3.2h2.6v9.6H4.3zM9.1 3.2h2.6v9.6H9.1z" fill="currentColor" />,
  reset: (
    <>
      <path d="M3.3 8.6A4.8 4.8 0 1 0 4.8 4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M4.9 1.9v2.7H2.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  close: <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  sun: (
    <>
      <circle cx="8" cy="8" r="2.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M3.5 12.5l1.1-1.1M11.4 4.6l1.1-1.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  moon: <path d="M13 9.6A5.4 5.4 0 0 1 6.4 3a5.4 5.4 0 1 0 6.6 6.6z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />,
  auto: (
    <>
      <circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor" />
    </>
  ),
  chevronLeft: <path d="M9.8 3.6L5.4 8l4.4 4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  chevronRight: <path d="M6.2 3.6L10.6 8l-4.4 4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  plus: <path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  minus: <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  undo: <path d="M5.5 3.5L2.5 6.5l3 3M2.8 6.5h6.7a3.5 3.5 0 0 1 0 7H7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  redo: <path d="M10.5 3.5l3 3-3 3M13.2 6.5H6.5a3.5 3.5 0 0 0 0 7H9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  settings: (
    <>
      <path d="M13.27 6.82L14.92 6.95L14.92 9.05L13.27 9.18L12.56 10.89L13.63 12.15L12.15 13.63L10.89 12.56L9.18 13.27L9.05 14.92L6.95 14.92L6.82 13.27L5.11 12.56L3.85 13.63L2.37 12.15L3.44 10.89L2.73 9.18L1.08 9.05L1.08 6.95L2.73 6.82L3.44 5.11L2.37 3.85L3.85 2.37L5.11 3.44L6.82 2.73L6.95 1.08L9.05 1.08L9.18 2.73L10.89 3.44L12.15 2.37L13.63 3.85L12.56 5.11Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </>
  ),
  // a box seen from a corner: the view menu
  view: <path d="M8 1.9l5.4 3v6.2L8 14.1l-5.4-3V4.9zM2.8 5L8 7.9 13.2 5M8 7.9v6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />,
  fit: <path d="M2.8 6V2.8H6M10 2.8h3.2V6M13.2 10v3.2H10M6 13.2H2.8V10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  download: <path d="M8 2.6v7.4M4.9 7.1L8 10.2l3.1-3.1M3 13.3h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  upload: <path d="M8 10.2V2.8M4.9 5.9L8 2.8l3.1 3.1M3 13.3h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  trash: <path d="M2.8 4.6h10.4M6.3 4.6V3h3.4v1.6M4.2 4.6l.6 8.5h6.4l.6-8.5M6.7 7.3v3.3M9.3 7.3v3.3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />,
  // this car (solid) with another drawn behind it (dashed), as the charts and drawings show a comparison
  compare: (
    <>
      <rect x="5.6" y="5.6" width="8" height="8" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.3 10.2a1.8 1.8 0 0 1-.9-1.6V4.2a1.8 1.8 0 0 1 1.8-1.8h4.4a1.8 1.8 0 0 1 1.6.9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="0.1 2.6" />
    </>
  ),
};

export function Icon({ name }) {
  return <svg viewBox="0 0 16 16" aria-hidden="true">{PATHS[name]}</svg>;
}

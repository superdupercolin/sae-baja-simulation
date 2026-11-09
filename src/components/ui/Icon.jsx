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
  plus: <path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  minus: <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  fit: <path d="M2.8 6V2.8H6M10 2.8h3.2V6M13.2 10v3.2H10M6 13.2H2.8V10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
};

export function Icon({ name }) {
  return <svg viewBox="0 0 16 16" aria-hidden="true">{PATHS[name]}</svg>;
}

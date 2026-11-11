// App navbar: brand, links between the engineering pages, theme switch, and an optional second row for the
// current page's own navigation. Sticky glass bar at the top of the window.
import { SettingsButton } from '../../features/vehicle/VehicleSetup.jsx';
import { useThemePreference } from '../../hooks/useTheme.js';
import { Icon } from '../ui/Icon.jsx';
import { Segmented } from '../ui/Segmented.jsx';

const THEMES = [
  { value: 'system', label: <Icon name="auto" />, ariaLabel: 'Match system theme', title: 'Match system theme' },
  { value: 'light', label: <Icon name="sun" />, ariaLabel: 'Light theme', title: 'Light theme' },
  { value: 'dark', label: <Icon name="moon" />, ariaLabel: 'Dark theme', title: 'Dark theme' },
];

function BrandMark() {
  return (
    <svg className="navbar__mark" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
      <path d="M12 9.4V4.5M14.3 13.3l4.2 2.4M9.7 13.3l-4.2 2.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// pages: [{ href, label, short?, current }] (short is shown on phones); tools: app-wide controls before the Settings
// gear (the Profiles menu); the gear is the one way to open Settings on every page; children: the current page's second row (optional).
export function Navbar({ pages, tools, children }) {
  const [theme, setTheme] = useThemePreference();
  return (
    <div className="navbar-wrap">
      <header className="navbar glass">
        <div className="navbar__main">
          <a className="navbar__brand" href={pages[0]?.href || '#'}>
            <BrandMark />
            <span>Baja SAE</span>
            <small>Design tools</small>
          </a>
          <nav className="navbar__links" aria-label="Engineering pages">
            {pages.map((p) => (
              <a key={p.href} href={p.href} aria-current={p.current ? 'page' : undefined} aria-label={p.short ? p.label : undefined}>
                {p.short ? <><span className="navbar__long">{p.label}</span><span className="navbar__short" aria-hidden="true">{p.short}</span></> : p.label}
              </a>
            ))}
          </nav>
          <div className="navbar__end">
            {tools}
            <SettingsButton />
            <Segmented className="navbar__theme" label="Color theme" options={THEMES} value={theme} onChange={setTheme} />
          </div>
        </div>
        {children && <div className="navbar__sub">{children}</div>}
      </header>
    </div>
  );
}

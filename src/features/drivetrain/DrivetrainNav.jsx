// The Drivetrain page's sections, as the navbar's second row links them.
import { HAS_STUDY } from './caseStudy.js';

export const DRIVE_SECTIONS = [['drive-gears', 'Gearbox'], ...(HAS_STUDY ? [['drive-case', 'Case stress']] : []), ['drive-performance', 'Performance'], ['drive-shafts', 'Shafts'], ['drive-tradeoffs', 'Tradeoffs']];
export function DrivetrainNav() {
  return <nav className="subnav subnav__links" aria-label="Drivetrain sections">
    {DRIVE_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </nav>;
}

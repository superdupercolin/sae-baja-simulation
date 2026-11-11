import { NumberField, SelectField } from '../../components/ui/fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { KeyValues, Message } from '../../components/ui/display.jsx';
import { SettingGroup } from '../vehicle/SettingGroup.jsx';
import { useDrive } from './DriveWorkspace.jsx';
import { SIZING_LIMITS } from '../../lib/gearSizing.js';
import { plural } from '../../lib/format.js';

export function GearSizing() {
  const { base: c, target, setTarget, search, stale, preview, setSelected } = useDrive();
  const result = search?.result;
  // limits: lib/gearSizing SIZING_LIMITS, shared with the size_gears study tool
  const number = (key, label, unit, step = 1, [min, max] = SIZING_LIMITS[key]) => <NumberField row key={key} label={label} unit={unit}
    min={min} max={max} step={step} value={target[key]} onCommit={value => {
      if (!Number.isFinite(value) || value < min || value > max) return `Enter ${min}–${max}.`;
      setTarget(t => ({ ...t, [key]: value }));
    }} />;
  return <div className="drive-settings">
    <SettingGroup title="Performance targets" hint="Search integer tooth counts and standard modules using the current engine, CVT, tires and strength settings. Candidates are ranked by a gear blank volume proxy.">
      <SelectField row label="Search architecture" value={target.architecture} options={[["both", "Single and double"], ["1", "Single reduction"], ["2", "Double reduction"]]} onChange={value => setTarget(t => ({ ...t, architecture: value }))} />
      {number('speed', 'Minimum top speed', 'mph')}
      {c.cvt && <>{number('launch', 'Minimum launch force', 'N')}{number('grade', 'Starting grade', '%')}</>}
      {!c.cvt && <p className="note">Launch and grade targets require a clutch model and are omitted in fixed mode.</p>}
    </SettingGroup>
    <SettingGroup title="Packaging and strength" hint="The bounded search uses 18–30 pinion teeth in steps of 2, up to 240 gear teeth, five ratio splits and standard modules from 1–10 mm. Widths round to whole millimeters. Shaft span assumes collinear shafts.">
      {number('maxDiameter', 'Maximum gear outside Ø', 'mm')}
      {number('maxCenter', 'Maximum centers / stage', 'mm')}
      {number('maxSpan', 'Maximum shaft span', 'mm')}
      {number('maxFace', 'Maximum face width', 'mm')}
      {number('margin', 'Minimum bending margin', '×', .1)}
    </SettingGroup>
    {result && <>
      <Message>{stale ? 'Inputs changed. Find candidates again before previewing a design.' : result.reason || `${result.candidates.length} candidates. Preview one to inspect its layout and performance.`}</Message>
      {!stale && result.candidates.map((candidate, index) => <SettingGroup key={candidate.key} title={`Candidate ${index + 1}`} current={preview?.key === candidate.key} tag={plural(candidate.design.stages, 'stage')}>
        <KeyValues items={[
          ['Pinion / gear teeth', candidate.box.gears.map(g => `${g.p} / ${g.g}`).join(' → ')],
          ['Module / face width', candidate.box.gears.map(g => `${g.module} / ${g.face} mm`).join(' · ')],
          ['Reduction', `${candidate.box.ratio.toFixed(2)}:1`],
          ['Predicted top speed', `${candidate.top.toFixed(1)} mph`],
          ['Minimum bending margin', `${Math.min(...candidate.box.gears.map(g => g.safety)).toFixed(2)}×`],
        ]} />
        <div className="setting-group__action"><Button size="sm" aria-pressed={preview?.key === candidate.key} onClick={() => setSelected(candidate.key)}>{preview?.key === candidate.key ? 'Previewing' : 'Preview design'}</Button></div>
      </SettingGroup>)}
    </>}
  </div>;
}

export function GearSizingActions() {
  const { search, stale, preview, runSearch, applyPreview, discardPreview, notice } = useDrive();
  return <footer className="vehicle-drawer__actions">
    <Message>{preview ? 'Preview on the page. Apply to save this gear design.' : stale ? 'Inputs changed. Run the search again.' : notice || (search?.result.candidates.length ? 'Choose a candidate to preview.' : 'Find gears for the current vehicle and engine.')}</Message>
    <div className="actions">
      {preview ? <><Button variant="primary" onClick={applyPreview}>Apply design</Button><Button onClick={discardPreview}>Discard preview</Button></> : <Button variant="primary" onClick={runSearch}>Find candidates</Button>}
    </div>
  </footer>;
}

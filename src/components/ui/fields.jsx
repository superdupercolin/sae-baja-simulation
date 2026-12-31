// Form controls: label + control field, number input with unit and stepper, text input, select, switch, checkbox,
// range slider.
import { useEffect, useId, useRef, useState } from 'react';
import { cx } from '../../lib/format.js';

const show = (v) => (Number.isFinite(v) ? String(+v.toFixed(4)) : '');

// Label above a control, or beside it with `row` (label left, control right: settings lists).
export function Field({ label, htmlFor, children, className, row }) {
  return (
    <div className={cx('field', row && 'field--row', className)}>
      {htmlFor ? <label className="field__label" htmlFor={htmlFor}>{label}</label> : <span className="field__label">{label}</span>}
      {children}
    </div>
  );
}

// Number input that keeps what the user is typing (so "1." or "−" survive) and takes outside changes
// only while it is not focused. onCommit(number) runs on every parseable edit and may return an error
// message, which is shown as the browser's validation bubble.
export function NumberInput({ id, value, onCommit, unit, step, min, max, size, width, stepper = size !== 'sm', label, solo, className }) {
  const ref = useRef(null);
  const [text, setText] = useState(show(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(show(value)); }, [value]);

  const commit = (raw) => {
    setText(raw);
    const v = parseFloat(raw);
    if (!Number.isFinite(v)) return;
    const err = onCommit(v) || '';
    const el = ref.current;
    el.setCustomValidity(err);
    if (err) el.reportValidity();
  };
  // Steps to the next multiple of `step` (counted from zero, not from min, unlike the browser's stepUp) within
  // min..max. The input itself has step="any" so any typed value is valid; range errors come from onCommit.
  const stepBy = (dir) => {
    const s = Number(step) || 1, cur = parseFloat(ref.current.value);
    const dec = (String(s).split('.')[1] || '').length;
    let v = Math.round(((Number.isFinite(cur) ? cur : value) + dir * s) / s) * s;
    if (Number.isFinite(min)) v = Math.max(min, v);
    if (Number.isFinite(max)) v = Math.min(max, v);
    commit(String(+v.toFixed(dec)));
  };
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    stepBy(e.key === 'ArrowUp' ? 1 : -1);
  };
  const input = (
    <input
      ref={ref}
      id={id}
      className={cx('ctl', solo && 'ctl--solo', className)}
      type="number"
      inputMode="decimal"
      value={text}
      step="any"
      min={min}
      max={max}
      aria-label={label}
      onChange={(e) => commit(e.target.value)}
      onKeyDown={onKeyDown}
      onFocus={() => { focused.current = true; }}
      onBlur={() => { focused.current = false; setText(show(value)); }}
    />
  );
  if (solo) return input;
  return (
    <span className={cx('ctl-wrap', size === 'sm' && 'ctl-wrap--sm', width === 's' && 'ctl-wrap--s')}>
      {input}
      {unit && <span className="ctl-wrap__unit">{unit}</span>}
      {stepper && (
        <span className="stepper">
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => stepBy(1)} />
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => stepBy(-1)} />
        </span>
      )}
    </span>
  );
}

export function NumberField({ label, id, row, ...rest }) {
  const auto = useId();
  const fid = id || auto;
  return (
    <Field label={label} htmlFor={fid} row={row}>
      <NumberInput id={fid} {...rest} />
    </Field>
  );
}

// One line of text (a name) in the same frame as the number inputs. size 'sm': table-row height.
export function TextInput({ id, value, onChange, label, placeholder, maxLength, size }) {
  return (
    <span className={cx('ctl-wrap', 'ctl-wrap--text', size === 'sm' && 'ctl-wrap--compact')}>
      <input className="ctl" type="text" id={id} value={value} aria-label={label} placeholder={placeholder} maxLength={maxLength}
        autoComplete="off" spellCheck={false} enterKeyHint="done" onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

// options: [[value, label]]. size 'sm': table-row height.
export function Select({ id, value, onChange, options, label, size }) {
  return (
    <span className={`ctl-wrap ctl-wrap--select${size === 'sm' ? ' ctl-wrap--compact' : ''}`}>
      <select className="ctl" id={id} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </span>
  );
}

export function SelectField({ label, id, row, ...rest }) {
  const auto = useId();
  const fid = id || auto;
  return (
    <Field label={label} htmlFor={fid} row={row}>
      <Select id={fid} {...rest} />
    </Field>
  );
}

export function Switch({ checked, onChange, disabled, children }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Checkbox({ id, checked, onChange, label, disabled, title }) {
  return <input className="check" type="checkbox" id={id} checked={checked} disabled={disabled} title={title} aria-label={label} onChange={(e) => onChange(e.target.checked)} />;
}

// Bare slider with its filled track painted from --p. color sets the track and thumb color.
export function RangeInput({ id, value, min, max, step = 1, onChange, color, label, className }) {
  const p = ((value - min) / ((max - min) || 1)) * 100;
  return (
    <input
      type="range"
      className={cx('range', className)}
      id={id}
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      style={{ '--p': `${p}%`, ...(color ? { '--c': color } : null) }}
      onChange={(e) => onChange(+e.target.value)}
    />
  );
}

// Labeled slider with an output on the right.
export function RangeField({ label, swatch, output, ...rest }) {
  const id = useId();
  return (
    <div className="range-field">
      <label htmlFor={id}>{swatch && <i className="swatch" style={{ background: swatch }} />}{label}</label>
      <RangeInput id={id} {...rest} />
      <output htmlFor={id}>{output}</output>
    </div>
  );
}

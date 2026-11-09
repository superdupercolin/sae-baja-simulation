import { Icon } from './Icon.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');

// Text button, optionally with a leading icon. variant: 'primary' for the one main action in a group.
export function Button({ variant, size, icon, className, children, ...rest }) {
  return (
    <button type="button" className={cx('btn', variant === 'primary' && 'btn--primary', size === 'sm' && 'btn--sm', className)} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

// Square icon-only button; label is its accessible name and tooltip.
export function IconButton({ icon, label, variant, size, className, ...rest }) {
  return (
    <button
      type="button"
      className={cx('btn', 'btn--icon', variant === 'primary' && 'btn--primary', size === 'sm' && 'btn--sm', className)}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

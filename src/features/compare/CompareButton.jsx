import { Button } from '../../components/ui/Button.jsx';
import { useCompareDrawer } from '../../state/settingsDrawer.js';
import { useOverlayEntry } from '../../state/overlay.js';

// The navbar's Compare button: opens or closes the drawer. While a car is compared, its dashed line shows on the button.
export function CompareButton() {
  const open = useCompareDrawer((s) => s.open), comparing = !!useOverlayEntry();
  return (
    <Button size="sm" className="compare-button" aria-expanded={open} aria-controls="compare-drawer" title={comparing ? 'Compare: another car is drawn dashed beside the car on screen' : undefined}
      onClick={() => useCompareDrawer.getState().setOpen(!open)}>
      {comparing && <i className="legend__dash" aria-hidden="true" />}Compare
    </Button>
  );
}

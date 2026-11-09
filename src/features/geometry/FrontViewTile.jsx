import { Tile } from '../../components/layout/Bento.jsx';
import { Switch } from '../../components/ui/fields.jsx';
import { useCanvas } from '../../hooks/useCanvas.js';
import { usePalette } from '../../hooks/useTheme.js';
import { NAME } from '../../lib/constants.js';
import { drawFrontView } from '../../lib/draw/frontView.js';
import { useStore } from '../../state/store.js';

export function FrontViewTile({ ax, cur }) {
  const g = useStore((s) => s.geo[ax]);
  const models = useStore((s) => s.models);
  const showRC = useStore((s) => s.showRC[ax]);
  const setShowRC = useStore((s) => s.setShowRC);
  const C = usePalette(ax);

  // one scale for both designs, so front and rear compare directly
  const Bf = models.front.bounds, Br = models.rear.bounds;
  const B = { yMax: Math.max(Bf.yMax, Br.yMax), zMin: Math.min(Bf.zMin, Br.zMin), zMax: Math.max(Bf.zMax, Br.zMax) };
  const ref = useCanvas((cv) => drawFrontView(cv, { g, cur, B, showRC, C }), [g, cur, B.yMax, B.zMin, B.zMax, showRC, C]);

  return (
    <Tile
      className="tile--accent"
      as="figure"
      title={<h3 className="tile__title-lg">{NAME[ax]} suspension</h3>}
      hint={`Double A-arm with ${ax === 'front' ? 'rack steering' : 'a fixed toe link'}. Front view.`}
      actions={<Switch checked={showRC} onChange={(on) => setShowRC(ax, on)}>Roll center</Switch>}
    >
      <canvas ref={ref} className="drawing" role="img" aria-label={`${NAME[ax]} suspension, front view of both corners`} />
    </Tile>
  );
}

import { Bento, Section, Stack } from '../../components/layout/Bento.jsx';
import { AXES } from '../../lib/constants.js';
import { useCurrents } from '../../hooks/useSuspension.js';
import { DesignInputsTile } from './DesignInputsTile.jsx';
import { FrontViewTile } from './FrontViewTile.jsx';
import { OptimizerTile } from './OptimizerTile.jsx';

export function Geometry() {
  const cur = useCurrents();
  return (
    <Section id="sec-geo" title="Geometry" hint="Front and rear are separate designs. Each has its front view, an optimizer and the full set of hardpoints.">
      <Bento>
        {AXES.map((ax) => (
          <Stack key={ax} span={6} id={ax} aria-label={`${ax === 'front' ? 'Front' : 'Rear'} suspension design`} style={{ '--axle': `var(--${ax})` }}>
            <FrontViewTile ax={ax} cur={cur[ax]} />
            <OptimizerTile ax={ax} />
            <DesignInputsTile ax={ax} />
          </Stack>
        ))}
      </Bento>
    </Section>
  );
}

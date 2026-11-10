import { useEffect, useMemo, useState } from 'react';
import { driveAnalysisInput } from '../lib/driveAnalysis.js';

// Keep completed calculations across page visits; bound memory when exploring many designs.
const cache = new Map();
export function useDriveAnalysis(task, c, curve, suspension) {
  const key = useMemo(() => c ? JSON.stringify({ task, input: driveAnalysisInput(c, curve, suspension) }) : null, [task, c, curve, suspension]);
  const [reply, setReply] = useState(null);
  useEffect(() => {
    if (!key || cache.has(key)) return;
    const worker = new Worker(new URL('../workers/driveAnalysis.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (!data.error) {
        cache.set(key, data);
        if (cache.size > 12) cache.delete(cache.keys().next().value);
      }
      setReply({ key, ...data });
      worker.terminate();
    };
    worker.onerror = event => {
      event.preventDefault();
      setReply({ key, error: 'Could not calculate drivetrain tradeoffs. Reload to retry.' });
      worker.terminate();
    };
    worker.postMessage(JSON.parse(key));
    return () => worker.terminate();
  }, [key]);
  return cache.get(key) || (reply?.key === key ? reply : null);
}

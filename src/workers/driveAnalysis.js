import { runDriveAnalysis } from '../lib/driveAnalysis.js';

self.onmessage = ({ data: { task, input } }) => {
  try { self.postMessage({ result: runDriveAnalysis(task, input) }); }
  catch (error) { self.postMessage({ error: error.message }); }
};

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Pages from './Pages.jsx';
import { AgentLoaded, AgentRequests } from './features/agent/AgentRequests.jsx';
import { AgentWorking } from './features/agent/AgentWorking.jsx';
import { startFrame } from './state/frame.js';
import { startLive } from './state/live.js';
import './styles/index.css';

startLive();
startFrame();
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Pages />
    <AgentRequests />
    <AgentLoaded />
    <AgentWorking />
  </StrictMode>,
);

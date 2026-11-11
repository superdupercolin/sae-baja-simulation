import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Pages from './Pages.jsx';
import { AgentPreview } from './features/agent/AgentPreview.jsx';
import { AgentRequests } from './features/agent/AgentRequests.jsx';
import { startLive } from './state/live.js';
import './styles/index.css';

startLive();
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Pages />
    <div className="agent-banners">
      <AgentPreview />
      <AgentRequests />
    </div>
  </StrictMode>,
);

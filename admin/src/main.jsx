import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './admin.css';

import { BACKEND_URL } from './lib/api';
import { keepServiceConnected } from '../../shared/service-connection';

const disconnect = keepServiceConnected(BACKEND_URL);
if (import.meta.hot) import.meta.hot.dispose(disconnect);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);

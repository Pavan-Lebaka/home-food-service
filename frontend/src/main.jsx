import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './redesign.css'
import App from './App.jsx'
import { LanguageProvider } from './context/LanguageContext.jsx'

import { BACKEND_URL } from './lib/api';
import { keepServiceConnected } from '../../shared/service-connection';

const disconnect = keepServiceConnected(BACKEND_URL);
if (import.meta.hot) import.meta.hot.dispose(disconnect);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </StrictMode>,
)

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/press-start-2p/400.css';
import '@fontsource-variable/inter';
// заголовки лендинга: Manrope (OFL 1.1, открытая версия googlefonts/manrope), с кириллицей
import '@fontsource-variable/manrope';
import '@fontsource-variable/playfair-display';
import './styles.css';
import './landing/landing.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

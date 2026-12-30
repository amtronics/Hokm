import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import './mobile.css';
import './casino.css';
import './local-table.css';
import './language.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

createRoot(root).render(
  <StrictMode>
    <App initialGame={new URLSearchParams(window.location.search).get('game') === 'hokm' ? 'hokm' : undefined} />
  </StrictMode>,
);

import React from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/globals.css';
import './settings.css';
import { Settings } from './Settings';

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <Settings />
    </React.StrictMode>,
  );
}

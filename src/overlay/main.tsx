import React from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/globals.css';
import './overlay.css';
import { Overlay } from './Overlay';

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <Overlay />
    </React.StrictMode>,
  );
}

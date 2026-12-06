import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/global.css';
import { applyTheme, systemTheme } from '@/shared/theme';
import { ThemeProvider } from '@/ui/shared/ThemeProvider';
import { LibraryPage } from './LibraryPage';

applyTheme(systemTheme());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <LibraryPage />
    </ThemeProvider>
  </StrictMode>,
);

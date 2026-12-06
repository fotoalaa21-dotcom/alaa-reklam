import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from './App';
import GlobalErrorBoundary from './components/GlobalErrorBoundary';
import { CurrencyProvider } from './CurrencyContext';
import { SiteConfigProvider } from './SiteConfigContext';
import { initWebVitalsReporter } from './utils/webVitalsReporter';
import './index.css';

initWebVitalsReporter();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <HelmetProvider>
      <GlobalErrorBoundary>
        <BrowserRouter>
          <CurrencyProvider>
            <SiteConfigProvider>
              <App />
            </SiteConfigProvider>
          </CurrencyProvider>
        </BrowserRouter>
      </GlobalErrorBoundary>
    </HelmetProvider>
  </React.StrictMode>
);




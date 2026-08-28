import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import GlobalErrorBoundary from './components/GlobalErrorBoundary';
import { CurrencyProvider } from './CurrencyContext';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <HashRouter>
        <CurrencyProvider>
          <App />
        </CurrencyProvider>
      </HashRouter>
    </GlobalErrorBoundary>
  </React.StrictMode>
);



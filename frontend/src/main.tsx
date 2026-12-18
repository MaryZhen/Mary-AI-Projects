import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { App as AntApp } from 'antd';
import { I18nProvider } from './i18n';
import LinearDarkProvider from './theme/LinearDarkProvider';
import App from './App';
import 'antd/dist/reset.css';
import './styles.css';
import './styles/linear-dark.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <QueryClientProvider client={client}>
        <LinearDarkProvider>
          <AntApp><BrowserRouter><App /></BrowserRouter></AntApp>
        </LinearDarkProvider>
      </QueryClientProvider>
    </I18nProvider>
  </React.StrictMode>,
);

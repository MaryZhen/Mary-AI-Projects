import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import App from './App';
import 'antd/dist/reset.css';
import './styles.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <ConfigProvider locale={zhCN} theme={{ token: {
        colorPrimary: '#176554', borderRadius: 8, fontFamily: 'system-ui, sans-serif',
      } }}>
        <AntApp><BrowserRouter><App /></BrowserRouter></AntApp>
      </ConfigProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);

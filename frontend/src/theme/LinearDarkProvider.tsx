import type { ReactNode } from 'react';
import { ConfigProvider, theme } from 'antd';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import { useI18n } from '../i18n';

export default function LinearDarkProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  return <ConfigProvider locale={lang === 'en' ? enUS : zhCN} theme={{
    algorithm: theme.darkAlgorithm,
    token: {
      colorPrimary: '#4F46E5',
      colorPrimaryHover: '#6366F1',
      colorPrimaryActive: '#4338CA',
      colorTextLightSolid: '#FFFFFF',
      colorBgBase: '#0B0D12',
      colorBgLayout: '#0B0D12',
      colorBgContainer: '#12151D',
      colorBgElevated: '#181C26',
      colorBgSpotlight: '#1E2433',
      colorText: '#E2E8F0',
      colorTextBase: '#E2E8F0',
      colorTextSecondary: '#94A3B8',
      colorTextTertiary: '#64748B',
      colorBorder: '#2A3140',
      colorBorderSecondary: '#222734',
      boxShadowTertiary: 'none',
      borderRadius: 8,
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif',
    },
    components: {
      Card: {
        boxShadowTertiary: 'none',
        colorBorderSecondary: '#262B36',
      },
      Input: {
        controlHeight: 36,
        colorBgContainer: '#0F1219',
        colorBorder: '#2A3140',
        activeBorderColor: '#6366F1',
        hoverBorderColor: '#475569',
      },
      Select: {
        controlHeight: 36,
        selectorBg: '#0F1219',
        colorBgContainer: '#0F1219',
        colorBorder: '#2A3140',
      },
      Checkbox: {
        colorBorder: '#64748B',
        colorPrimary: '#6366F1',
        colorPrimaryHover: '#818CF8',
        colorBgContainer: '#141822',
      },
      Upload: {
        colorBorder: '#333C4F',
        colorPrimaryHover: '#818CF8',
        colorFillAlter: '#141822',
      },
      Tabs: {
        horizontalMargin: '0',
        horizontalItemPadding: '9px 2px',
        itemColor: '#94A3B8',
        itemHoverColor: '#E2E8F0',
        itemSelectedColor: '#F8FAFC',
        inkBarColor: '#6366F1',
      },
      Drawer: {
        colorBgElevated: '#12151D',
      },
      Button: {
        controlHeight: 34,
        controlHeightLG: 40,
        defaultBg: '#171B26',
        defaultBorderColor: '#2A3140',
        defaultColor: '#E2E8F0',
        defaultShadow: 'none',
        primaryShadow: 'none',
      },
    },
  }}>{children}</ConfigProvider>;
}

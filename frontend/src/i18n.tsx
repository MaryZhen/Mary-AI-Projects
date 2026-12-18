import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'job-resume:lang';

function readInitialLocale(): Locale {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

type I18nContextValue = {
  lang: Locale;
  setLang: (next: Locale) => void;
  toggleLang: () => void;
  pick: <T = string>(zh: T, en: T) => T;
};

const defaultContext: I18nContextValue = {
  lang: 'zh',
  setLang: () => {},
  toggleLang: () => {},
  pick: (zh) => zh,
};

const I18nContext = createContext<I18nContextValue>(defaultContext);

export function I18nProvider({ children, initialLang }: { children: ReactNode; initialLang?: Locale }) {
  const [lang, setLangState] = useState<Locale>(() => initialLang ?? readInitialLocale());

  const setLang = (next: Locale) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* Storage can be disabled. */
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title = lang === 'en' ? 'Job Resume AI · Resume Workbench' : 'Job Resume AI · 简历工作台';
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang: () => setLang(lang === 'zh' ? 'en' : 'zh'),
      pick: (zh, en) => (lang === 'en' ? en : zh),
    }),
    [lang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export const TEMPLATE_I18N: Record<string, { name: [string, string]; desc: [string, string] }> = {
  professional: {
    name: ['简洁专业', 'Clean Executive'],
    desc: ['靛蓝眉条 · 精致左对齐，通用精英风', 'Cobalt top bar · Crisp universal layout'],
  },
  engineer: {
    name: ['技术工程师', 'Tech Engineer'],
    desc: ['深海蓝科技横幅 · 突出技术栈与核心业绩', 'Midnight navy banner · Highlights stack & impact'],
  },
  business: {
    name: ['经典商务', 'Classic Business'],
    desc: ['居中衬线鎏金双线 · 投行与管理稳重风', 'Centered serif & bronze rules · Executive style'],
  },
  modern: {
    name: ['现代简约', 'Modern Teal'],
    desc: ['翠绿胶囊标题 · 左侧色带与轻盈呼吸感', 'Emerald ribbon & pill headers · Airy design'],
  },
  compact: {
    name: ['紧凑高效', 'Compact Pro'],
    desc: ['碳灰高密分栏眉 · 精炼间距，适合多段经历', 'Split header & dense layout · Fits more on 1 page'],
  },
};

export const SECTION_HEADING_EN: Record<string, string> = {
  个人简介: 'Summary',
  技能: 'Skills',
  专业技能: 'Skills',
  工作经历: 'Experience',
  项目经历: 'Projects',
  项目经验: 'Projects',
  教育经历: 'Education',
  资格证书: 'Certificates',
  证书: 'Certificates',
  补充内容: 'Additional Information',
};

import React, { createContext, useContext, useState, useEffect } from 'react';
import { SiteConfig } from './types';
import { DEFAULT_SITE_CONFIG, listenToSiteConfig } from './firebaseService';

interface SiteConfigContextType {
  siteConfig: SiteConfig;
  setSiteConfig: React.Dispatch<React.SetStateAction<SiteConfig>>;
  isSimplifiedMode: boolean;
  setIsSimplifiedMode: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSimplifiedMode: () => void;
}

const SiteConfigContext = createContext<SiteConfigContextType>({
  siteConfig: DEFAULT_SITE_CONFIG,
  setSiteConfig: () => {},
  isSimplifiedMode: true,
  setIsSimplifiedMode: () => {},
  toggleSimplifiedMode: () => {},
});

export const SiteConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [isSimplifiedMode, setIsSimplifiedMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('alaa_simplified_mode');
      return saved !== 'false';
    } catch (_) {
      return true;
    }
  });

  // Clean up any stale legacy cached site_config
  useEffect(() => {
    try {
      const cached = localStorage.getItem('alaa_site_config');
      if (cached && (cached.includes('نقدم حلولاً طباعية متكاملة') || cached.includes('تصفح المتجر والمطبوعات'))) {
        localStorage.removeItem('alaa_site_config');
      }
    } catch (_) {}
  }, []);

  // Listen to Firestore site config real-time updates
  useEffect(() => {
    const unsubscribe = listenToSiteConfig((cfg) => {
      if (cfg) {
        setSiteConfig(prev => ({ ...prev, ...cfg }));
      }
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // Sync isSimplifiedMode to localStorage & broadcast event
  useEffect(() => {
    try {
      localStorage.setItem('alaa_simplified_mode', isSimplifiedMode ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent('simplified-mode-changed', { detail: { active: isSimplifiedMode } }));
    } catch (_) {}
  }, [isSimplifiedMode]);

  const toggleSimplifiedMode = () => {
    setIsSimplifiedMode(prev => !prev);
  };

  return (
    <SiteConfigContext.Provider
      value={{
        siteConfig,
        setSiteConfig,
        isSimplifiedMode,
        setIsSimplifiedMode,
        toggleSimplifiedMode,
      }}
    >
      {children}
    </SiteConfigContext.Provider>
  );
};

export const useSiteConfig = () => useContext(SiteConfigContext);

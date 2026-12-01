import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { listTenancies } from './api.js';

// All the household's tenancies, plus the one currently chosen in the
// sidebar. Home, Calendar and Documents show the chosen one.
const TenancyContext = createContext(null);
const STORE_KEY = 'leasesync.currentTenancy';

const readStored = () => {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null; // private window or blocked storage
  }
};
const writeStored = (id) => {
  try {
    if (id) localStorage.setItem(STORE_KEY, id);
    else localStorage.removeItem(STORE_KEY);
  } catch {
    // not saved; the choice just won't survive a reload
  }
};

export function TenancyProvider({ children }) {
  const [tenancies, setTenancies] = useState(null); // null = loading
  const [failed, setFailed] = useState(false);
  const [currentId, setCurrentIdState] = useState(readStored);

  const refresh = useCallback(async () => {
    try {
      const { tenancies: list } = await listTenancies();
      setTenancies(list);
      setFailed(false);
      return list;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);

  // Re-check on every page change, so a tenancy added elsewhere (another
  // tab or device) shows up without a full reload.
  const { pathname } = useLocation();
  useEffect(() => {
    refresh();
  }, [refresh, pathname]);

  const setCurrentId = useCallback((id) => {
    setCurrentIdState(id);
    writeStored(id);
  }, []);

  // The chosen tenancy if it still exists, otherwise the first one.
  const current = useMemo(
    () => tenancies?.find((t) => t.id === currentId) ?? tenancies?.[0] ?? null,
    [tenancies, currentId]
  );

  const value = { tenancies, current, setCurrentId, refresh, loading: tenancies === null && !failed, failed };
  return <TenancyContext.Provider value={value}>{children}</TenancyContext.Provider>;
}

export const useTenancy = () => useContext(TenancyContext);

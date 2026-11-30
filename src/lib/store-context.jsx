import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { supabase } from './supabase';

const StoreCtx = createContext(null);

export function StoreProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [categories, setCategories] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, c, cy] = await Promise.all([
        supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('categories').select('*').order('sort_order'),
        supabase.from('shipment_cycles').select('*').eq('is_active', true).order('cutoff_date'),
      ]);
      if (s.error) throw s.error;
      setSettings(s.data);
      setCategories(c.data || []);
      setCycles(cy.data || []);
    } catch (e) {
      setError(e.message || 'Could not load store settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const value = useMemo(
    () => ({ settings, categories, cycles, loading, error, reload: load }),
    [settings, categories, cycles, loading, error, load]
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

/** Cycle for a given lane, used to show the cut-off date on product pages. */
export function useCycleFor(shipType, origin, destination) {
  const { cycles } = useStore();
  return useMemo(
    () =>
      cycles.find(
        (c) =>
          c.ship_type === shipType &&
          c.destination === destination &&
          (c.origin || null) === (origin || null)
      ) || null,
    [cycles, shipType, origin, destination]
  );
}

import { useSearchParams } from "react-router-dom";
import { useCallback, useMemo } from "react";

type FilterType = 'all' | 'ok' | 'marked-wrong' | 'processing' | 'pending-review';

export function useUrlFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filter = useMemo(() => {
    const filterParam = searchParams.get('filter');
    return (filterParam as FilterType) || 'all';
  }, [searchParams]);

  const search = useMemo(() => {
    return searchParams.get('search') || '';
  }, [searchParams]);

  const setFilter = useCallback((newFilter: FilterType) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (newFilter === 'all') {
        newParams.delete('filter');
      } else {
        newParams.set('filter', newFilter);
      }
      return newParams;
    });
  }, [setSearchParams]);

  const setSearch = useCallback((newSearch: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (!newSearch) {
        newParams.delete('search');
      } else {
        newParams.set('search', newSearch);
      }
      return newParams;
    });
  }, [setSearchParams]);

  return {
    filter,
    search,
    setFilter,
    setSearch,
  };
}
import { useEffect } from 'react';

export type DraftListener = (dirty: boolean) => void;

export function useDraftGuard(dirty: boolean, notify: DraftListener) {
  useEffect(() => {
    notify(dirty);
    return () => notify(false);
  }, [dirty, notify]);
}

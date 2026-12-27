import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useUi } from '@/ui';

/** One button press that talks to the server: busy flag, success message, error message, fresh data. */
export function useAction() {
  const qc = useQueryClient();
  const { toast } = useUi();
  const [busy, setBusy] = useState('');
  const run = async (name: string, work: () => Promise<unknown>, done?: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(name);
    try {
      await work();
      if (done) toast(done);
      void qc.invalidateQueries();
      return true;
    } catch (e) { toast((e as Error).message, true); return false; } finally { setBusy(''); }
  };
  return { busy, run, toast };
}

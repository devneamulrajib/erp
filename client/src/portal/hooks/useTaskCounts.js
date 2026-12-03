import { useCallback, useEffect, useState } from 'react';
import { listMyTasks } from '../api/portalTasks';

// Live counts for the employee "Tasks" tab badge:
//   working  = tasks currently In Progress
//   fresh    = newly assigned by admin and not opened/confirmed yet
// Refreshes every minute and whenever `refreshKey` changes (e.g. a new notification).
export default function useTaskCounts(enabled = true, refreshKey = 0) {
  const [counts, setCounts] = useState({ working: 0, fresh: 0, freshTasks: [] });

  const load = useCallback(() => {
    if (!enabled) return;
    listMyTasks('open')
      .then((tasks) => {
        const list = Array.isArray(tasks) ? tasks : [];
        const freshTasks = list.filter((t) => !t.confirmedAt && t.createdByType === 'admin');
        setCounts({
          working: list.filter((t) => t.status === 'In Progress').length,
          fresh: freshTasks.length,
          freshTasks,
        });
      })
      .catch(() => {});
  }, [enabled]);

  useEffect(() => {
    load();
    if (!enabled) return undefined;
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load, enabled, refreshKey]);

  return { ...counts, reload: load };
}

// Live task counts for the employee "Tasks" tab badge and the dashboard banner.
//   working = tasks In Progress, fresh = newly assigned by admin and not confirmed yet.
// Polls every 45 s and when the app comes back to the foreground; when a new task
// appears it shows an in-app "New task assigned" alert.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { listMyTasks } from '../portal/api/portalTasks';

const TaskCountsContext = createContext({ working: 0, fresh: 0, freshTasks: [], reload: () => {} });

export function TaskCountsProvider({ enabled, onOpenTask, children }) {
  const [counts, setCounts] = useState({ working: 0, fresh: 0, freshTasks: [] });
  const seen = useRef(null); // ids of fresh tasks already announced
  const openRef = useRef(onOpenTask);
  useEffect(() => { openRef.current = onOpenTask; });

  const reload = useCallback(() => {
    if (!enabled) return;
    listMyTasks('open')
      .then((tasks) => {
        const list = Array.isArray(tasks) ? tasks : [];
        const freshTasks = list.filter((t) => !t.confirmedAt && t.createdByType === 'admin');
        setCounts({ working: list.filter((t) => t.status === 'In Progress').length, fresh: freshTasks.length, freshTasks });

        const ids = new Set(freshTasks.map((t) => t.id));
        if (seen.current) {
          const added = freshTasks.filter((t) => !seen.current.has(t.id));
          if (added.length) {
            Alert.alert(
              added.length === 1 ? 'New task assigned' : `${added.length} new tasks assigned`,
              added.map((t) => `• ${t.title}`).join('\n'),
              [
                { text: 'Later', style: 'cancel' },
                { text: 'Open', onPress: () => openRef.current?.(added.length === 1 ? added[0].id : null) },
              ],
            );
          }
        }
        seen.current = ids;
      })
      .catch(() => {});
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    reload();
    const t = setInterval(reload, 45000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [enabled, reload]);

  return <TaskCountsContext.Provider value={{ ...counts, reload }}>{children}</TaskCountsContext.Provider>;
}

export const useTaskCounts = () => useContext(TaskCountsContext);

/**
 * Runs an update with the site check around it (MS1):
 *   1. start  – the API loads the key pages before the update
 *   2. update – the existing update call, with update_check_id so the API
 *               stores the plugin's answer on the record itself
 *   3. finish – the API loads the pages again and gives the verdict; while
 *               the update hasn't reported back it answers `waiting` and we
 *               ask again every 10 s
 * A failing check never blocks the update: without a check id the update
 * runs as before.
 */

import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import type { UpdateCheck, UpdateCheckAction } from '@lsm/types';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

export type CheckPhase = 'idle' | 'before' | 'updating' | 'after';

export const PHASE_TEXT: Record<Exclude<CheckPhase, 'idle'>, string> = {
  before: 'Checking the site before the update…',
  updating: 'Updating…',
  after: 'Checking the site after the update…',
};

const POLL_MS = 10000;
const IDLE_POLL_MS = 60000;
const MAX_FINISH_CALLS = 12;
/** Checks run by other people (or the AI) are shown on the project for this long. */
const SHOW_DAYS = 14;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface CheckedUpdateOutcome<T> {
  result: T | null;
  error: unknown;
  check: UpdateCheck | null;
}

/** The newer of two checks (by id; for the same check, the one that finished later). */
function newer(a: UpdateCheck | null, b: UpdateCheck | null): UpdateCheck | null {
  if (!a || !b) return a ?? b;
  if (a.id !== b.id) return a.id > b.id ? a : b;
  return (a.finished_at ?? '') >= (b.finished_at ?? '') ? a : b;
}

/**
 * @param actions which checks this section shows (Plugins: plugins_all + plugin, Themes: theme, Core: core)
 */
export function useCheckedUpdate(projectId: number, actions: UpdateCheckAction[]) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<CheckPhase>('idle');
  const [ownCheck, setOwnCheck] = useState<UpdateCheck | null>(null);
  // After an update of ours ran without a check, older checks must not stand for it.
  const [hideUpToId, setHideUpToId] = useState(0);

  // Everyone on the project sees the latest check, also one run by someone else or by
  // the AI: a new one shows up within a minute, and while one runs it updates every 10 s.
  const history = useQuery({
    queryKey: queryKeys.projects.updateChecks(projectId),
    queryFn: () => api.updateChecks.list(projectId).then((r) => r.data.data),
    refetchInterval: (query) => (query.state.data?.some((c) => c.status === 'running') ? POLL_MS : IDLE_POLL_MS),
  });

  const actionKey = actions.join(',');
  const fromHistory = useMemo(() => {
    const since = dayjs().subtract(SHOW_DAYS, 'day');
    return (
      (history.data ?? []).find(
        (c) => actionKey.split(',').includes(c.action) && c.id > hideUpToId && !!c.started_at && dayjs(c.started_at).isAfter(since),
      ) ?? null
    );
  }, [history.data, actionKey, hideUpToId]);

  const lastCheck = newer(ownCheck, fromHistory);

  const setLastCheck = useCallback(
    (check: UpdateCheck | null) => {
      if (check === null) {
        const list = queryClient.getQueryData<UpdateCheck[]>(queryKeys.projects.updateChecks(projectId)) ?? [];
        setHideUpToId(list.reduce((max, c) => Math.max(max, c.id), 0));
      }
      setOwnCheck(check);
    },
    [queryClient, projectId],
  );

  /** The record as the API has it now (after a request of ours timed out, the API may still have finished it). */
  const latest = useCallback(
    async (checkId: number): Promise<UpdateCheck | null> => {
      try {
        const list = (await api.updateChecks.list(projectId)).data.data;
        return list.find((c) => c.id === checkId) ?? null;
      } catch {
        return null;
      }
    },
    [projectId],
  );

  const finishLoop = useCallback(
    async (checkId: number, again = false): Promise<UpdateCheck | null> => {
      try {
        let check = (await api.updateChecks.finish(projectId, checkId, { again })).data.data;
        for (let i = 1; check.status === 'running' && check.waiting && i < MAX_FINISH_CALLS; i++) {
          await sleep(POLL_MS);
          check = (await api.updateChecks.finish(projectId, checkId)).data.data;
        }
        if (check.status === 'running') {
          // Stop waiting for the update and check what the site looks like now.
          check = (await api.updateChecks.finish(projectId, checkId, { stop_waiting: true })).data.data;
        }
        return check;
      } catch {
        // Never leave the previous (often green) card standing: show this check as the API has it.
        return latest(checkId);
      }
    },
    [projectId, latest],
  );

  const refreshHistory = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.projects.updateChecks(projectId) });
  }, [queryClient, projectId]);

  const run = useCallback(
    async <T>(
      action: UpdateCheckAction,
      target: string | null,
      update: (checkId?: number) => Promise<T>,
    ): Promise<CheckedUpdateOutcome<T>> => {
      setPhase('before');
      let checkId: number | undefined;
      try {
        checkId = (await api.updateChecks.start(projectId, { action, target })).data.data.id;
      } catch {
        checkId = undefined; // the update still runs, just without a check
      }

      setPhase('updating');
      let result: T | null = null;
      let error: unknown = null;
      try {
        result = await update(checkId);
      } catch (e) {
        error = e;
      }

      let check: UpdateCheck | null = null;
      if (checkId !== undefined) {
        setPhase('after');
        check = await finishLoop(checkId);
      }

      // Replace the card of an earlier update in any case, so an old result never stands for this one.
      setLastCheck(check);
      setPhase('idle');
      refreshHistory();
      return { result, error, check };
    },
    [projectId, finishLoop, refreshHistory, setLastCheck],
  );

  const checkAgain = useCallback(
    async (checkId: number): Promise<UpdateCheck | null> => {
      setPhase('after');
      try {
        const check = await finishLoop(checkId, true);
        if (check) setLastCheck(check);
        return check;
      } finally {
        setPhase('idle');
        refreshHistory();
      }
    },
    [finishLoop, refreshHistory, setLastCheck],
  );

  return {
    run,
    checkAgain,
    phase,
    phaseText: phase === 'idle' ? null : PHASE_TEXT[phase],
    lastCheck,
    setLastCheck,
  };
}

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

import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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
const MAX_FINISH_CALLS = 12;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface CheckedUpdateOutcome<T> {
  result: T | null;
  error: unknown;
  check: UpdateCheck | null;
}

export function useCheckedUpdate(projectId: number) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<CheckPhase>('idle');
  const [lastCheck, setLastCheck] = useState<UpdateCheck | null>(null);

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
    [projectId, finishLoop, refreshHistory],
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
    [finishLoop, refreshHistory],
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

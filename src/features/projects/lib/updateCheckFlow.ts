/**
 * The site check around an update (MS1), without React state, so it can run for
 * one project (useCheckedUpdate) or for many sites in a row (Plugins page, R2):
 *   start  – the API loads the key pages before the update
 *   finish – the API loads them again and gives the verdict; while the update
 *            hasn't reported back it answers `waiting` and we ask again every 10 s
 * A failing check never blocks the update.
 */
import type { UpdateCheck, UpdateCheckAction } from '@lsm/types';
import { api } from '@/lib/api';

export const POLL_MS = 10000;
export const MAX_FINISH_CALLS = 12;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Start the check; undefined when it could not start (the update still runs, just without a check). */
export async function startCheck(projectId: number, action: UpdateCheckAction, target: string | null): Promise<number | undefined> {
  try {
    return (await api.updateChecks.start(projectId, { action, target })).data.data.id;
  } catch {
    return undefined;
  }
}

/** The record as the API has it now (after a request of ours timed out, the API may still have finished it). */
export async function latestCheck(projectId: number, checkId: number): Promise<UpdateCheck | null> {
  try {
    const list = (await api.updateChecks.list(projectId)).data.data;
    return list.find((c) => c.id === checkId) ?? null;
  } catch {
    return null;
  }
}

/** Finish the check, waiting for the update to report back (at most ~2 minutes). */
export async function finishCheck(projectId: number, checkId: number, again = false): Promise<UpdateCheck | null> {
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
    // Never leave a previous (often green) result standing: show this check as the API has it.
    return latestCheck(projectId, checkId);
  }
}

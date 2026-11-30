/**
 * Site check around updates (MS1).
 *
 * start  = before step (snapshot of the key pages), returns a running record
 * finish = after step; while the update hasn't reported back the record stays
 *          running with `waiting: true` and finish is called again after 10 s
 */

import type { AxiosInstance } from 'axios';
import type { UpdateCheck, UpdateCheckAction } from '@lsm/types';

const START_TIMEOUT = 60000;
const FINISH_TIMEOUT = 130000; // same as the update calls; the API keeps a pass well below this

export function createUpdateChecksApi(client: AxiosInstance) {
  const base = (projectId: number) => `/projects/${projectId}/update-checks`;

  return {
    list: (projectId: number) =>
      client.get<{ data: UpdateCheck[] }>(base(projectId)),

    start: (projectId: number, body: { action: UpdateCheckAction; target?: string | null }) =>
      client.post<{ data: UpdateCheck }>(base(projectId), body, { timeout: START_TIMEOUT }),

    finish: (projectId: number, checkId: number, body: { again?: boolean; stop_waiting?: boolean } = {}) =>
      client.post<{ data: UpdateCheck }>(`${base(projectId)}/${checkId}/finish`, body, { timeout: FINISH_TIMEOUT }),

    setCheckPages: (projectId: number, pages: string[]) =>
      client.put<{ check_pages: string[] | null }>(`/projects/${projectId}/check-pages`, { pages }),
  };
}

/**
 * R2: update one plugin on many sites from the Plugins page, one site after
 * another, each with the site check before and after (the same flow as the
 * Update button on a project).
 */
import type { UpdateCheck } from '@lsm/types';
import { api } from '@/lib/api';
import { finishCheck, startCheck } from '@/features/projects/lib/updateCheckFlow';

/** Where a site is in the run, then how it ended. */
export type SiteUpdateState =
  | 'queued' | 'before' | 'updating' | 'after'
  | 'ok' | 'warning' | 'broken' | 'check_failed' | 'updated' | 'failed' | 'skipped';

export interface SiteUpdateOutcome {
  state: SiteUpdateState;
  message?: string;
  check?: UpdateCheck | null;
}

export const RUNNING_STATES: SiteUpdateState[] = ['before', 'updating', 'after'];

function errorText(e: unknown): string {
  const err = e as { response?: { data?: { message?: string; error?: string } }; message?: string };
  return err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Unknown error';
}

export async function updatePluginOnSite(
  projectId: number,
  slug: string,
  onPhase: (state: SiteUpdateState) => void,
): Promise<SiteUpdateOutcome> {
  onPhase('before');
  const checkId = await startCheck(projectId, 'plugin', slug);

  onPhase('updating');
  let failure: string | null = null;
  try {
    const res = await api.lsm.updatePlugin(projectId, slug, checkId);
    if (res.data?.success === false) failure = res.data?.message || 'The site refused the update';
  } catch (e) {
    failure = errorText(e);
  }

  let check: UpdateCheck | null = null;
  if (checkId !== undefined) {
    onPhase('after');
    check = await finishCheck(projectId, checkId);
  }

  if (failure) return { state: 'failed', message: failure, check };
  if (!check) return { state: 'updated' }; // updated, but the check could not run
  const byStatus: Record<string, SiteUpdateState> = { ok: 'ok', warning: 'warning', broken: 'broken', failed: 'check_failed' };
  return { state: byStatus[check.status] ?? 'updated', message: check.reason ?? undefined, check };
}

/**
 * Compare two version strings like PHP's version_compare for the usual cases
 * (3.10.1 > 3.3.0, 3.12.6.1 > 3.12.6). Negative when a < b.
 */
export function compareVersions(a: string | null, b: string | null): number {
  const parts = (v: string | null) => (v ?? '').split(/[.\-+_ ]/).filter(Boolean);
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? '0';
    const y = pb[i] ?? '0';
    const nx = /^\d+$/.test(x) ? Number(x) : NaN;
    const ny = /^\d+$/.test(y) ? Number(y) : NaN;
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      if (nx !== ny) return nx - ny;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

/** CSV (semicolon, UTF-8 with BOM, opens cleanly in German Excel). */
export function toCsv(rows: (string | number | boolean | null | undefined)[][]): string {
  const cell = (v: string | number | boolean | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}

export function downloadText(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

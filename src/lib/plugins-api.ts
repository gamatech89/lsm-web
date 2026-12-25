/**
 * Plugins overview API (R1): every plugin across the sites the user may see.
 * Admins and PMs only; the data comes from the nightly plugin inventory and Re-sync.
 */

import type { AxiosInstance } from 'axios';

export interface PluginVersionCount {
  version: string;
  sites: number;
}

export interface PluginSummary {
  slug: string;
  name: string;
  sites: number;
  active_sites: number;
  updates: number;
  versions: PluginVersionCount[];
  newest_version: string | null;
}

export interface PluginOverview {
  plugins: PluginSummary[];
  sites_with_data: number;
  sites_total: number;
  oldest_sync: string | null;
  newest_sync: string | null;
}

export interface PluginSite {
  project_id: number;
  project_name: string;
  project_url: string | null;
  version: string | null;
  active: boolean;
  update_available: boolean;
  new_version: string | null;
  synced_at: string | null;
  /** R2: the user may run updates on this site (PMs see all projects, update their own). */
  can_update: boolean;
}

export function createPluginsApi(client: AxiosInstance) {
  return {
    overview: () =>
      client.get<{ success: boolean; data: PluginOverview }>('/plugins').then(r => r.data.data),

    sites: (slug: string) =>
      client.get<{ success: boolean; data: PluginSite[] }>(`/plugins/${encodeURIComponent(slug)}/sites`).then(r => r.data.data),
  };
}

export type PluginsApi = ReturnType<typeof createPluginsApi>;

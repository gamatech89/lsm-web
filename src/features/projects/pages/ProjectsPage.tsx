/**
 * Projects Page - Polished
 * 
 * Features:
 * - Stats Cards (Down, Hacked/At Risk, Monitoring, Total)
 * - Enhanced filters in single row
 * - Rich table with inline status editing
 * - PM vs Developer color distinction
 */

import { useState, useEffect, useCallback, useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import {
  Card,
  Input,
  Select,
  Button,
  Tag,
  Space,
  Typography,
  Row,
  Col,
  Tooltip,
  App,
  Avatar,
  Badge,
} from 'antd';
import {
  PlusOutlined,
  SearchOutlined,
  CalendarOutlined,
  UndoOutlined,
  FolderOutlined,
  WarningOutlined,
  ExclamationCircleOutlined,
  LockOutlined,
  CloseCircleOutlined,
  ApiOutlined,
  HeartOutlined,
  SafetyOutlined,
  RightOutlined,
  MenuOutlined,
  FilterOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import {
  extractDomain,
} from '@lsm/utils';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { PluginProblemTag } from '../components/PluginProblemTag';
import { PageHeader } from '@/components/common/PageHeader';
import { ResponsiveTable } from '@/components/common/ResponsiveTable';
import type { Project, ProjectFilters } from '@lsm/types';
import type { ColumnsType } from 'antd/es/table';
import { useThemeStore } from '@/stores/theme';
import { rememberProjectsListSearch } from '../listPath';

dayjs.extend(relativeTime);

const { Text } = Typography;

// The URL is the source of truth for the list state so browser Back and
// refresh restore the exact filters, sort, and page. Defaults stay out of
// the URL; numeric params are parsed back to numbers.
const DEFAULT_FILTERS: ProjectFilters = {
  page: 1,
  per_page: 15,
  search: '',
  health: 'all',
  security: 'all',
};

const FILTER_PARAM_KEYS = [
  'search', 'health', 'security', 'manager_id', 'developer_id',
  'tags', 'sort_by', 'sort_dir', 'page', 'per_page',
] as const;

const NUMERIC_FILTER_KEYS: readonly string[] = ['page', 'per_page', 'manager_id', 'developer_id'];

function filtersFromParams(params: URLSearchParams): ProjectFilters {
  const filters: ProjectFilters = { ...DEFAULT_FILTERS };
  for (const key of FILTER_PARAM_KEYS) {
    const raw = params.get(key);
    if (raw === null || raw === '') continue;
    if (NUMERIC_FILTER_KEYS.includes(key)) {
      const num = Number(raw);
      if (!Number.isNaN(num)) (filters as any)[key] = num;
    } else {
      (filters as any)[key] = raw;
    }
  }
  // Old links filtered by one tag (?tag=slug); they now mean a single selected tag.
  const legacyTag = params.get('tag');
  if (!filters.tags && legacyTag) filters.tags = legacyTag;
  return filters;
}

// Rewrites only the known filter keys; any other query param (e.g. a user_id
// deep link not yet consumed by its effect) is carried over untouched.
function paramsFromFilters(filters: ProjectFilters, base?: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams(base);
  params.delete('tag'); // replaced by 'tags' (T7)
  for (const key of FILTER_PARAM_KEYS) {
    params.delete(key);
    const value = (filters as any)[key];
    if (value === undefined || value === null || value === '') continue;
    if (value === (DEFAULT_FILTERS as any)[key]) continue;
    params.set(key, String(value));
  }
  return params;
}

export function ProjectsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { resolvedTheme } = useThemeStore();
  const isDark = resolvedTheme === 'dark';
  const { t } = useTranslation();

  // Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Filters state — derived from the URL; writes replace the current history
  // entry so typing in the search box does not spam history.
  const filters = useMemo(() => filtersFromParams(searchParams), [searchParams]);

  // So the ← arrow inside a project comes back to this exact list (tags, filters, page).
  useEffect(() => {
    rememberProjectsListSearch(searchParams);
  }, [searchParams]);

  const setFilters = useCallback(
    (update: (current: ProjectFilters) => ProjectFilters) => {
      setSearchParams(prev => paramsFromFilters(update(filtersFromParams(prev)), prev), { replace: true });
    },
    [setSearchParams]
  );

  // T6: the arrow next to the filters resets them (it used to only reload; the
  // list already refreshes itself every minute). Sort and page size are kept.
  const hasActiveFilters = Boolean(
    filters.search || filters.health !== 'all' || filters.security !== 'all'
    || filters.manager_id || filters.developer_id || filters.tags
  );
  const resetFilters = useCallback(() => {
    setFilters(f => ({
      ...DEFAULT_FILTERS,
      per_page: f.per_page,
      ...((f as any).sort_by ? { sort_by: (f as any).sort_by, sort_dir: (f as any).sort_dir } : {}),
    }));
  }, [setFilters]);

  // Fetch projects
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.projects.list(filters),
    queryFn: () => api.projects.list(filters).then(r => r.data),
    refetchInterval: 60_000,
  });

  // Fetch stats
  const { data: stats } = useQuery({
    queryKey: queryKeys.projects.stats(),
    queryFn: () => api.projects.getStats().then(r => r.data.data),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Fetch filter options
  const { data: filterOptions } = useQuery({
    queryKey: queryKeys.projects.filterOptions(),
    queryFn: () => api.projects.getFilterOptions().then(r => r.data.data),
    staleTime: 1000 * 60 * 10, // 10 minutes
  });

  // Several tags at once (T7): a project is listed if it has any of them.
  const selectedTags = filters.tags ? filters.tags.split(',').filter(Boolean) : [];
  const selectedTagNames = selectedTags
    .map((slug) => (filterOptions?.tags ?? []).find((tag: any) => tag.slug === slug)?.name ?? slug)
    .join(', ');
  const tagSelect = (style?: CSSProperties) => (
    <Select
      mode="multiple"
      // The filter row is narrow: show the chosen tags as one line of names, not as chips.
      maxTagCount={0}
      maxTagPlaceholder={() => <span title={selectedTagNames}>{selectedTagNames}</span>}
      style={{ minWidth: 160, ...style }}
      value={selectedTags}
      onChange={(values: string[]) => setFilters(f => ({ ...f, tags: values.length ? values.join(',') : undefined, page: 1 }))}
      options={(filterOptions?.tags ?? []).map((tag: any) => ({
        label: <Tag color={tag.color || 'default'}>{tag.name}</Tag>,
        value: tag.slug,
        name: tag.name,
      }))}
      optionFilterProp="name" // T9: the label is a badge, so search by the plain name
      placeholder="Tags"
      allowClear
    />
  );

  // user_id URL param drives the manager/developer filter — read directly from
  // the URL (not a ref) so a second navigation to /projects?user_id=… while this
  // page stays mounted re-applies the filter instead of being ignored.
  const userIdParam = searchParams.get('user_id');

  // Resolve user_id URL param → apply the correct manager/developer filter.
  // Rewrites the URL in one pass: the filter lands in manager_id/developer_id
  // and user_id is cleaned up (it is not a serialized filter param).
  useEffect(() => {
    if (!userIdParam || !filterOptions) return;

    const uid = Number(userIdParam);
    const isManager = filterOptions.managers?.some((m: any) => m.id === uid);
    const isDeveloper = filterOptions.developers?.some((d: any) => d.id === uid);

    setSearchParams(prev => {
      const next = filtersFromParams(prev);
      if (isManager) {
        next.manager_id = uid;
        next.page = 1;
      } else if (isDeveloper) {
        next.developer_id = uid;
        next.page = 1;
      }
      const params = paramsFromFilters(next, prev);
      params.delete('user_id');
      return params;
    }, { replace: true });
  }, [userIdParam, filterOptions]);

  // Update project mutation (for inline status changes)
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => api.projects.update(id, data),
    onSuccess: () => {
      message.success('Status updated');
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
    },
    onError: () => {
      message.error('Failed to update status');
    },
  });

  // Health/Security options for inline editing
  const healthOptions = [
    { label: `● ${t('projects.health.online')}`, value: 'online', color: '#10b981' },
    { label: `● ${t('projects.health.down_error')}`, value: 'down_error', color: '#ef4444' },
    { label: `● ${t('projects.health.maintenance')}`, value: 'updating', color: '#f59e0b' },
    // Transient state set by the uptime monitor — shown for display, not manually selectable
    { label: `● ${t('projects.health.confirming_down')}`, value: 'confirming_down', color: '#f59e0b', disabled: true },
  ];

  const securityOptions = [
    { label: `● ${t('projects.security.secure')}`, value: 'secure', color: '#10b981' },
    { label: `● ${t('projects.security.monitoring')}`, value: 'monitoring', color: '#f59e0b' },
    { label: `● ${t('projects.security.compromised')}`, value: 'compromised', color: '#f97316' },
    { label: `● ${t('projects.security.hacked')}`, value: 'hacked', color: '#ef4444' },
  ];

  // Table columns - Professional layout
  const columns: ColumnsType<Project> = [
    {
      title: t('projects.table.project'),
      key: 'name',
      width: 260,
      render: (_, record) => {
        const isConnected = !!(record as any).has_health_check_secret;
        const hasMaintenance = !!(record as any).maintenance_id;
        
        // Ring = plugin connected. Color = green if maintenance, purple otherwise
        const isGreen = hasMaintenance;
        const colors = isGreen
          ? { gradient: 'linear-gradient(135deg, #10b981, #34d399)', bg: 'linear-gradient(135deg, #059669, #10b981)', glow: 'rgba(16, 185, 129, 0.35)', plain: 'rgba(16, 185, 129, 0.15)', plainDark: 'rgba(16, 185, 129, 0.12)', accent: '#10b981' }
          : { gradient: 'linear-gradient(135deg, #8b5cf6, #a78bfa)', bg: 'linear-gradient(135deg, #7c3aed, #8b5cf6)', glow: 'rgba(139, 92, 246, 0.35)', plain: 'rgba(139, 92, 246, 0.1)', plainDark: 'rgba(139, 92, 246, 0.15)', accent: '#8b5cf6' };
        
        const tooltipText = hasMaintenance && isConnected
          ? 'Maintenance + Plugin connected'
          : hasMaintenance
            ? 'Maintenance active'
            : isConnected
              ? 'Plugin connected'
              : 'No plugin';

        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Tooltip title={tooltipText}>
              <div style={{
                position: 'relative',
                flexShrink: 0,
                borderRadius: '50%',
                padding: isConnected ? 2 : 0,
                background: isConnected ? colors.gradient : 'transparent',
                boxShadow: isConnected ? `0 0 10px ${colors.glow}` : 'none',
              }}>
                <Avatar
                  style={{
                    background: isConnected ? colors.bg : (isDark ? colors.plainDark : colors.plain),
                    color: isConnected ? '#fff' : colors.accent,
                    fontSize: 13,
                    fontWeight: 600,
                    border: isConnected ? `2px solid ${isDark ? '#1e293b' : '#fff'}` : 'none',
                  }}
                  size={isConnected ? 32 : 36}
                >
                  {record.name.charAt(0).toUpperCase()}
                </Avatar>
              </div>
            </Tooltip>
            <div style={{ minWidth: 0, flex: 1 }}>
              <Text strong style={{ display: 'block', color: isDark ? '#f1f5f9' : '#1e293b', fontSize: 13.5, lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {record.name}
              </Text>
              {record.url && (
                <Text type="secondary" style={{ fontSize: 11.5, display: 'block', marginTop: 1 }}>
                  {extractDomain(record.url)}
                </Text>
              )}
              {(record.project_external_id || (record as any).maintenance_id) && (
                <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                  {record.project_external_id && (
                    <Tag
                      style={{
                        margin: 0,
                        fontSize: 10,
                        lineHeight: '16px',
                        padding: '0 6px',
                        borderRadius: 4,
                        background: isDark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.08)',
                        color: isDark ? '#93bbfd' : '#2563eb',
                        border: `1px solid ${isDark ? 'rgba(59, 130, 246, 0.3)' : 'rgba(59, 130, 246, 0.2)'}`,
                        fontWeight: 600,
                        letterSpacing: '0.3px',
                      }}
                    >
                      LP {record.project_external_id}
                    </Tag>
                  )}
                  {(record as any).maintenance_id && (
                    <Tag
                      style={{
                        margin: 0,
                        fontSize: 10,
                        lineHeight: '16px',
                        padding: '0 6px',
                        borderRadius: 4,
                        background: isDark ? 'rgba(20, 184, 166, 0.15)' : 'rgba(20, 184, 166, 0.08)',
                        color: isDark ? '#5eead4' : '#0d9488',
                        border: `1px solid ${isDark ? 'rgba(20, 184, 166, 0.3)' : 'rgba(20, 184, 166, 0.2)'}`,
                        fontWeight: 600,
                        letterSpacing: '0.3px',
                      }}
                    >
                      M {(record as any).maintenance_id}
                    </Tag>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      },
    },
    {
      title: t('projects.table.team'),
      key: 'team',
      width: 180,
      render: (_, record) => {
        const pms = record.managers || (record.manager ? [record.manager] : []);
        const devs = record.developers || [];

        if (pms.length === 0 && devs.length === 0) {
          return <Text type="secondary" style={{ fontSize: 12, opacity: 0.5 }}>—</Text>;
        }

        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {pms.length > 0 && (
              <Avatar.Group
                max={{ count: 2, style: { backgroundColor: '#8b5cf6', fontSize: 10, width: 24, height: 24 } }}
                size={24}
              >
                {pms.map((pm: any, idx: number) => (
                  <Tooltip key={idx} title={`${pm.name} (PM)`}>
                    <Avatar
                      size={24}
                      style={{
                        background: 'rgba(139, 92, 246, 0.15)',
                        color: '#8b5cf6',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {pm.name.split(' ')[0][0]}{pm.name.split(' ')[1]?.[0] || ''}
                    </Avatar>
                  </Tooltip>
                ))}
              </Avatar.Group>
            )}
            {devs.length > 0 && (
              <Avatar.Group
                max={{ count: 2, style: { backgroundColor: '#06b6d4', fontSize: 10, width: 24, height: 24 } }}
                size={24}
              >
                {devs.map((dev: any, idx: number) => (
                  <Tooltip key={idx} title={`${dev.name} (Dev)`}>
                    <Avatar
                      size={24}
                      style={{
                        background: 'rgba(6, 182, 212, 0.15)',
                        color: '#06b6d4',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {dev.name.split(' ')[0][0]}{dev.name.split(' ')[1]?.[0] || ''}
                    </Avatar>
                  </Tooltip>
                ))}
              </Avatar.Group>
            )}
          </div>
        );
      },
    },
    {
      title: t('projects.table.todos'),
      key: 'todos',
      width: 70,
      align: 'center',
      sorter: true,
      sortOrder: filters.sort_by === 'pending_todos_count' ? (filters.sort_dir === 'asc' ? 'ascend' : 'descend') : undefined,
      render: (_, record) => {
        const count = record.pending_todos_count || 0;
        const bg = count === 0
          ? (isDark ? 'rgba(71, 85, 105, 0.2)' : 'rgba(203, 213, 225, 0.3)')
          : count < 5
            ? 'rgba(245, 158, 11, 0.12)'
            : 'rgba(239, 68, 68, 0.12)';
        const color = count === 0 ? (isDark ? '#64748b' : '#94a3b8') : count < 5 ? '#d97706' : '#dc2626';
        return (
          <span style={{
            display: 'inline-block',
            minWidth: 28,
            padding: '2px 8px',
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 600,
            textAlign: 'center',
            background: bg,
            color,
          }}>
            {count}
          </span>
        );
      },
    },
    {
      title: t('projects.table.tags'),
      key: 'tags',
      width: 130,
      render: (_: unknown, record: Project) => {
        const projectTags = (record as any).tags || [];
        if (projectTags.length === 0) return <Text type="secondary" style={{ fontSize: 11, opacity: 0.4 }}>—</Text>;
        return (
          <Space size={4} wrap>
            {projectTags.slice(0, 2).map((tag: any) => (
              <Tag key={tag.id} color={tag.color || 'default'} style={{ margin: 0, fontSize: 11, borderRadius: 6 }}>
                {tag.name}
              </Tag>
            ))}
            {projectTags.length > 2 && (
              <Tooltip title={projectTags.slice(2).map((t: any) => t.name).join(', ')}>
                <Tag style={{ margin: 0, fontSize: 11, borderRadius: 6 }}>+{projectTags.length - 2}</Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
    {
      title: <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CalendarOutlined style={{ fontSize: 12 }} /> {t('projects.table.created', 'Created')}</span>,
      key: 'created_at',
      width: 120,
      sorter: true,
      sortOrder: filters.sort_by === 'created_at' ? (filters.sort_dir === 'asc' ? 'ascend' : 'descend') : undefined,
      render: (_, record) => {
        if (!record.created_at) return <Text type="secondary" style={{ fontSize: 11, opacity: 0.4 }}>—</Text>;
        return (
          <Tooltip title={dayjs(record.created_at).format('DD.MM.YYYY HH:mm')}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {dayjs(record.created_at).fromNow()}
            </Text>
          </Tooltip>
        );
      },
    },

    {
      title: <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><HeartOutlined style={{ fontSize: 12 }} /> {t('projects.table.health')}</span>,
      key: 'health',
      width: 130,
      render: (_, record) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Select
          size="small"
          value={record.health_status}
          style={{ width: '100%' }}
          variant="borderless"
          onChange={(value) => {
            updateMutation.mutate({ id: record.id, data: { health_status: value } });
          }}
          onClick={(e) => e.stopPropagation()}
          options={healthOptions.map(o => ({
            label: <span style={{ color: o.color, fontSize: 12.5 }}>{o.label}</span>,
            value: o.value,
            disabled: (o as { disabled?: boolean }).disabled,
          }))}
          dropdownStyle={{ minWidth: 120 }}
        />
        <PluginProblemTag project={record} compact />
        </div>
      ),
    },
    {
      title: <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><SafetyOutlined style={{ fontSize: 12 }} /> {t('projects.table.security')}</span>,
      key: 'security',
      width: 150,
      render: (_, record) => {
        const secStyles: Record<string, { bg: string; color: string; border: string }> = {
          secure: { bg: 'rgba(16, 185, 129, 0.1)', color: '#10b981', border: 'rgba(16, 185, 129, 0.25)' },
          monitoring: { bg: 'rgba(245, 158, 11, 0.1)', color: '#d97706', border: 'rgba(245, 158, 11, 0.25)' },
          compromised: { bg: 'rgba(249, 115, 22, 0.1)', color: '#ea580c', border: 'rgba(249, 115, 22, 0.25)' },
          hacked: { bg: 'rgba(239, 68, 68, 0.12)', color: '#dc2626', border: 'rgba(239, 68, 68, 0.3)' },
        };
        const s = secStyles[record.security_status] || secStyles.secure;
        const secLabel = securityOptions.find(o => o.value === record.security_status)?.label || record.security_status;
        return (
          <Select
            size="small"
            value={record.security_status}
            style={{ width: '100%' }}
            variant="borderless"
            onChange={(value) => {
              updateMutation.mutate({ id: record.id, data: { security_status: value } });
            }}
            onClick={(e) => e.stopPropagation()}
            labelRender={() => (
              <span style={{
                display: 'inline-block',
                padding: '1px 10px',
                borderRadius: 10,
                fontSize: 11.5,
                fontWeight: 600,
                background: s.bg,
                color: s.color,
                border: `1px solid ${s.border}`,
              }}>
                {secLabel.replace('● ', '')}
              </span>
            )}
            options={securityOptions.map(o => ({
              label: <span style={{ color: o.color, fontSize: 12.5 }}>{o.label}</span>,
              value: o.value,
            }))}
            dropdownStyle={{ minWidth: 140 }}
          />
        );
      },
    },
    {
      title: '',
      key: 'arrow',
      width: 36,
      fixed: 'right',
      render: () => (
        <RightOutlined className="row-arrow" style={{ fontSize: 11, color: isDark ? '#475569' : '#cbd5e1', transition: 'all 0.2s' }} />
      ),
    },
  ];

  // Calculate additional stats
  const downCount = data?.data?.filter((p: Project) => p.health_status === 'down_error').length || 0;
  const hackedCount = data?.data?.filter((p: Project) => p.security_status === 'hacked').length || 0;
  const compromisedCount = data?.data?.filter((p: Project) => p.security_status === 'compromised').length || 0;
  const monitoringCount = data?.data?.filter((p: Project) => p.security_status === 'monitoring').length || 0;

  const isMobile = useMediaQuery('(max-width: 767px)');
  const isTablet = useMediaQuery('(min-width: 768px) and (max-width: 1024px)');

  return (
    <div className="page-container">
      {/* Header: title + total count + status pills + add-project action */}
      <PageHeader
        prefix={<FolderOutlined />}
        title={t('projects.title')}
        subtitle={<>{stats?.total || 0} {t('common.total')}</>}
        tags={!isMobile ? (
          <Space size={8} wrap>
            <Tooltip title={t('projects.stats.downTooltip')}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 12px',
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 500,
                background: downCount > 0
                  ? (isDark ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.1)')
                  : (isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.15)'),
                color: downCount > 0 ? '#ef4444' : (isDark ? '#64748b' : '#94a3b8'),
                border: `1px solid ${downCount > 0 ? 'rgba(239, 68, 68, 0.3)' : 'transparent'}`,
              }}>
                <CloseCircleOutlined style={{ fontSize: 12 }} />
                <span>{downCount}</span>
                <span style={{ opacity: 0.8 }}>{t('projects.stats.down')}</span>
              </div>
            </Tooltip>
            <Tooltip title={t('projects.stats.hackedTooltip')}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 12px',
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 600,
                background: hackedCount > 0
                  ? (isDark ? 'rgba(220, 38, 38, 0.25)' : 'rgba(220, 38, 38, 0.15)')
                  : (isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.15)'),
                color: hackedCount > 0 ? '#dc2626' : (isDark ? '#64748b' : '#94a3b8'),
                border: `1px solid ${hackedCount > 0 ? 'rgba(220, 38, 38, 0.5)' : 'transparent'}`,
                boxShadow: hackedCount > 0 ? '0 0 12px rgba(220, 38, 38, 0.3)' : 'none',
              }}>
                <LockOutlined style={{ fontSize: 12 }} />
                <span>{hackedCount}</span>
                <span style={{ opacity: 0.9 }}>{t('projects.stats.hacked')}</span>
              </div>
            </Tooltip>
            <Tooltip title={t('projects.stats.atRiskTooltip')}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 12px',
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 500,
                background: compromisedCount > 0
                  ? (isDark ? 'rgba(249, 115, 22, 0.15)' : 'rgba(249, 115, 22, 0.1)')
                  : (isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.15)'),
                color: compromisedCount > 0 ? '#f97316' : (isDark ? '#64748b' : '#94a3b8'),
                border: `1px solid ${compromisedCount > 0 ? 'rgba(249, 115, 22, 0.3)' : 'transparent'}`,
              }}>
                <ExclamationCircleOutlined style={{ fontSize: 12 }} />
                <span>{compromisedCount}</span>
                <span style={{ opacity: 0.8 }}>{t('projects.stats.atRisk')}</span>
              </div>
            </Tooltip>
            <Tooltip title={t('projects.stats.monitoringTooltip')}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 12px',
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 500,
                background: monitoringCount > 0
                  ? (isDark ? 'rgba(234, 179, 8, 0.15)' : 'rgba(234, 179, 8, 0.1)')
                  : (isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(148, 163, 184, 0.15)'),
                color: monitoringCount > 0 ? '#eab308' : (isDark ? '#64748b' : '#94a3b8'),
                border: `1px solid ${monitoringCount > 0 ? 'rgba(234, 179, 8, 0.3)' : 'transparent'}`,
              }}>
                <WarningOutlined style={{ fontSize: 12 }} />
                <span>{monitoringCount}</span>
                <span style={{ opacity: 0.8 }}>{t('projects.stats.monitoring')}</span>
              </div>
            </Tooltip>
          </Space>
        ) : undefined}
        primaryAction={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setShowCreateModal(true)}
          >
            {t('projects.newProject')}
          </Button>
        }
      />

      {/* Create Modal */}
      <ProjectFormModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
      />

      {/* Table with integrated filters */}
      <Card
        className="projects-table-card"
        style={{ borderRadius: 16, background: isDark ? '#1e293b' : '#fff', border: isDark ? '1px solid rgba(255,255,255,0.06)' : 'none' }}
        styles={{ body: { padding: 0 } }}
      >
        <div style={{ padding: isMobile ? '10px 12px' : '12px 16px', borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9'}` }}>
          {isMobile ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Input
                placeholder={t('common.search')}
                prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                value={filters.search}
                onChange={(e) => setFilters(f => ({ ...f, search: e.target.value, page: 1 }))}
                allowClear
                style={{ width: '100%', borderRadius: 8 }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Select
                  value={filters.health}
                  onChange={(value) => setFilters(f => ({ ...f, health: value, page: 1 }))}
                  options={[
                    { label: t('projects.filters.allHealth'), value: 'all' },
                    { label: t('projects.health.online'), value: 'online' },
                    { label: t('projects.health.down_error'), value: 'down_error' },
                    { label: t('projects.health.maintenance'), value: 'updating' },
                  ]}
                />
                <Select
                  value={filters.security}
                  onChange={(value) => setFilters(f => ({ ...f, security: value, page: 1 }))}
                  options={[
                    { label: t('projects.filters.allSecurity'), value: 'all' },
                    { label: t('projects.security.secure'), value: 'secure' },
                    { label: t('projects.security.monitoring'), value: 'monitoring' },
                    { label: t('projects.stats.atRisk'), value: 'compromised' },
                    { label: t('projects.stats.hacked'), value: 'hacked' },
                  ]}
                />
                {filterOptions?.managers && (
                  <Select
                    showSearch
                    optionFilterProp="label"
                    value={filters.manager_id}
                    onChange={(value) => setFilters(f => ({ ...f, manager_id: value, page: 1 }))}
                    options={[
                      { label: t('projects.filters.allManagers'), value: undefined },
                      ...filterOptions.managers.map((m: any) => ({ label: m.name, value: m.id })),
                    ]}
                    placeholder={t('projects.form.manager')}
                    allowClear
                  />
                )}
                {filterOptions?.developers && (
                  <Select
                    showSearch
                    optionFilterProp="label"
                    value={filters.developer_id}
                    onChange={(value) => setFilters(f => ({ ...f, developer_id: value, page: 1 }))}
                    options={[
                      { label: t('projects.filters.allDevelopers'), value: undefined },
                      ...filterOptions.developers.map((d: any) => ({ label: d.name, value: d.id })),
                    ]}
                    placeholder={t('projects.form.developer')}
                    allowClear
                  />
                )}
                {filterOptions?.tags && filterOptions.tags.length > 0 && (
                  tagSelect()
                )}
              </div>
              <Tooltip title={t('projects.filters.resetFilters')}>
                <Button
                  icon={<UndoOutlined />}
                  onClick={resetFilters}
                  disabled={!hasActiveFilters}
                  aria-label={t('projects.filters.resetFilters')}
                  type="text"
                  block
                  style={{ color: isDark ? '#94a3b8' : '#64748b' }}
                />
              </Tooltip>
            </div>
          ) : (
            <Space wrap size={8} style={{ width: '100%' }}>
              <Input
                placeholder={t('common.search')}
                prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                value={filters.search}
                onChange={(e) => setFilters(f => ({ ...f, search: e.target.value, page: 1 }))}
                allowClear
                style={{ width: 200, borderRadius: 8 }}
              />
              <Select
                style={{ width: 120 }}
                value={filters.health}
                onChange={(value) => setFilters(f => ({ ...f, health: value, page: 1 }))}
                options={[
                  { label: t('projects.filters.allHealth'), value: 'all' },
                  { label: t('projects.health.online'), value: 'online' },
                  { label: t('projects.health.down_error'), value: 'down_error' },
                  { label: t('projects.health.maintenance'), value: 'updating' },
                ]}
              />
              <Select
                style={{ width: 130 }}
                value={filters.security}
                onChange={(value) => setFilters(f => ({ ...f, security: value, page: 1 }))}
                options={[
                  { label: t('projects.filters.allSecurity'), value: 'all' },
                  { label: t('projects.security.secure'), value: 'secure' },
                  { label: t('projects.security.monitoring'), value: 'monitoring' },
                  { label: t('projects.stats.atRisk'), value: 'compromised' },
                  { label: t('projects.stats.hacked'), value: 'hacked' },
                ]}
              />
              {filterOptions?.managers && (
                <Select
                  showSearch
                  optionFilterProp="label"
                  style={{ width: 150 }}
                  value={filters.manager_id}
                  onChange={(value) => setFilters(f => ({ ...f, manager_id: value, page: 1 }))}
                  options={[
                    { label: t('projects.filters.allManagers'), value: undefined },
                    ...filterOptions.managers.map((m: any) => ({ label: m.name, value: m.id })),
                  ]}
                  placeholder={t('projects.form.manager')}
                  allowClear
                />
              )}
              {filterOptions?.developers && (
                <Select
                  showSearch
                  optionFilterProp="label"
                  style={{ width: 150 }}
                  value={filters.developer_id}
                  onChange={(value) => setFilters(f => ({ ...f, developer_id: value, page: 1 }))}
                  options={[
                    { label: t('projects.filters.allDevelopers'), value: undefined },
                    ...filterOptions.developers.map((d: any) => ({ label: d.name, value: d.id })),
                  ]}
                  placeholder={t('projects.form.developer')}
                  allowClear
                />
              )}
              {filterOptions?.tags && filterOptions.tags.length > 0 && (
                tagSelect({ minWidth: 140 })
              )}
              <Tooltip title={t('projects.filters.resetFilters')}>
                <Button
                  icon={<UndoOutlined />}
                  onClick={resetFilters}
                  disabled={!hasActiveFilters}
                  aria-label={t('projects.filters.resetFilters')}
                  type="text"
                  style={{ color: isDark ? '#94a3b8' : '#64748b' }}
                />
              </Tooltip>
            </Space>
          )}
        </div>

        {/* Table (cards on mobile) */}
        <ResponsiveTable<Project>
          className="projects-pro-table"
          columns={columns}
          dataSource={data?.data || []}
          rowKey="id"
          loading={isLoading}
          pagination={{
            current: (data as any)?.meta?.current_page || data?.current_page || 1,
            total: (data as any)?.meta?.total || data?.total || 0,
            pageSize: filters.per_page,
            onChange: (page, pageSize) => setFilters(f => ({ ...f, page, per_page: pageSize })),
            showSizeChanger: !isMobile,
            pageSizeOptions: ['15', '30', '50', '100'],
            showTotal: isMobile ? undefined : (total: number, range: [number, number]) => `${range[0]}-${range[1]} of ${total}`,
            size: isMobile ? 'small' : 'default',
            style: { padding: '12px 16px', margin: 0 },
          }}
          onChange={(_pagination, _tableFilters, sorter: any, extra) => {
            // antd fires Table onChange on pagination clicks too, with the
            // still-active sorter — only react to actual sort changes here;
            // pagination.onChange above owns page/per_page updates.
            if (extra.action !== 'sort') return;
            // Third click on a sorted column cancels sorting: antd then emits a
            // sorter with no order (and no columnKey) — clear the sort params.
            if (!sorter?.order) {
              setFilters(f => {
                const { sort_by, sort_dir, ...rest } = f as any;
                return { ...rest, page: 1 };
              });
              return;
            }
            if (sorter.columnKey) {
              const sortKeyMap: Record<string, string> = {
                created_at: 'created_at',
                todos: 'pending_todos_count',
              };
              const sortBy = sortKeyMap[sorter.columnKey] || sorter.columnKey;
              setFilters(f => ({
                ...f,
                sort_by: sortBy as any,
                sort_dir: sorter.order === 'ascend' ? 'asc' : 'desc',
                page: 1,
              }));
            }
          }}
          onRow={(record) => ({
            onClick: () => navigate(`/projects/${record.id}`),
            style: { cursor: 'pointer' },
          })}
          scroll={{ x: 1070 }}
          size="small"
          renderCard={(project) => {
            const healthMeta = healthOptions.find(o => o.value === project.health_status);
            const healthLabel = (healthMeta?.label || project.health_status || '').replace('● ', '');
            return (
              <Card
                size="small"
                style={{ borderRadius: 12, cursor: 'pointer' }}
                onClick={() => navigate(`/projects/${project.id}`)}
                styles={{ body: { padding: 14 } }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar
                    shape="square"
                    size={40}
                    style={{
                      background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                      color: '#fff',
                      fontWeight: 700,
                      borderRadius: 8,
                      flexShrink: 0,
                    }}
                  >
                    {project.name.charAt(0).toUpperCase()}
                  </Avatar>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text strong style={{ display: 'block', overflowWrap: 'anywhere' }}>
                      {project.name}
                    </Text>
                    {project.url && (
                      <Text type="secondary" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
                        {project.url.replace(/^https?:\/\//, '')}
                      </Text>
                    )}
                  </div>
                  <Tag bordered={false} color={healthMeta?.color} style={{ margin: 0, flexShrink: 0 }}>
                    {healthLabel}
                  </Tag>
                </div>
              </Card>
            );
          }}
        />
      </Card>

      {/* Table hover styles */}
      <style>{`
        .projects-pro-table .ant-table-thead > tr > th {
          background: ${isDark ? 'rgba(255,255,255,0.02)' : '#fafbfc'} !important;
          font-size: 11.5px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          color: ${isDark ? '#64748b' : '#94a3b8'} !important;
          padding: 10px 12px !important;
          border-bottom: 1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9'} !important;
        }
        .projects-pro-table .ant-table-tbody > tr > td {
          padding: 10px 12px !important;
          border-bottom: 1px solid ${isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc'} !important;
          transition: all 0.15s ease;
        }
        .projects-pro-table .ant-table-tbody > tr:hover > td {
          background: ${isDark ? 'rgba(139, 92, 246, 0.06)' : 'rgba(139, 92, 246, 0.03)'} !important;
        }
        .projects-pro-table .ant-table-tbody > tr:hover > td:first-child {
          box-shadow: inset 3px 0 0 #8b5cf6;
        }
        .projects-pro-table .ant-table-tbody > tr:hover .row-arrow {
          color: #8b5cf6 !important;
          transform: translateX(2px);
        }
        .projects-pro-table .ant-table-tbody > tr:last-child > td {
          border-bottom: none !important;
        }
      `}</style>
    </div>
  );
}

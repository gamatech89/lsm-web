/**
 * Plugins overview (R1, requested by Daniel): every plugin across all sites with
 * the versions in use and the sites that have an update; select sites and update a
 * plugin there with the check before and after (R2). Admins and PMs.
 */
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Empty, Input, Progress, Select, Space, Switch, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { AppstoreOutlined, ArrowUpOutlined, DownloadOutlined, LoadingOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useCanManageProjects } from '@/stores/auth';
import type { PluginSite, PluginSummary } from '@/lib/plugins-api';
import { compareVersions, downloadText, RUNNING_STATES, toCsv, updatePluginOnSite } from '@/features/plugins/lib/pluginUpdates';
import type { SiteUpdateOutcome, SiteUpdateState } from '@/features/plugins/lib/pluginUpdates';

const { Title, Text } = Typography;
const VISIBLE_VERSIONS = 4;

const formatDate = (value: string | null) => (value ? dayjs(value).format('DD.MM.YYYY HH:mm') : '–');

export function PluginsPage() {
  const { t } = useTranslation();
  const canManage = useCanManageProjects();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const [search, setSearch] = useState('');
  const [onlyUpdates, setOnlyUpdates] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: queryKeys.plugins.overview(),
    queryFn: () => api.plugins.overview(),
    enabled: canManage,
  });

  const plugins = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.plugins ?? []).filter(p =>
      (!needle || `${p.name} ${p.slug}`.toLowerCase().includes(needle)) && (!onlyUpdates || p.updates > 0),
    );
  }, [data, search, onlyUpdates]);

  if (!canManage) {
    return <Navigate to="/dashboard" replace />;
  }

  const columns: ColumnsType<PluginSummary> = [
    {
      title: t('plugins.columns.plugin'),
      key: 'plugin',
      render: (_, p) => (
        <div style={{ minWidth: 0 }}>
          <Text strong>{p.name}</Text>
          <div><Text type="secondary" style={{ fontSize: 12, fontFamily: 'monospace' }}>{p.slug}</Text></div>
          {/* Phones: the updates column is hidden, so show the count here */}
          {isMobile && p.updates > 0 && (
            <Tag color="orange" icon={<ArrowUpOutlined />} style={{ margin: '4px 0 0' }}>
              {t('plugins.updatesCount', { count: p.updates })}
            </Tag>
          )}
        </div>
      ),
    },
    {
      title: t('plugins.columns.sites'),
      key: 'sites',
      width: 110,
      sorter: (a, b) => a.sites - b.sites,
      render: (_, p) => (
        <Tooltip title={t('plugins.activeOn', { count: p.active_sites })}>
          <Text>{p.sites}</Text>
        </Tooltip>
      ),
    },
    {
      title: t('plugins.columns.versions'),
      key: 'versions',
      responsive: ['md'],
      render: (_, p) => {
        const shown = p.versions.slice(0, VISIBLE_VERSIONS);
        const hidden = p.versions.slice(VISIBLE_VERSIONS);
        return (
          <Space size={[4, 4]} wrap>
            {shown.map(v => (
              <Tag key={v.version} color={v.version === p.newest_version ? 'green' : undefined} style={{ margin: 0 }}>
                {v.version} <Text type="secondary" style={{ fontSize: 11 }}>×{v.sites}</Text>
              </Tag>
            ))}
            {hidden.length > 0 && (
              <Tooltip title={hidden.map(v => `${v.version} ×${v.sites}`).join(', ')}>
                <Tag style={{ margin: 0 }}>{t('plugins.moreVersions', { count: hidden.length })}</Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
    {
      title: t('plugins.columns.updates'),
      key: 'updates',
      width: 140,
      responsive: ['sm'],
      sorter: (a, b) => a.updates - b.updates,
      render: (_, p) =>
        p.updates > 0 ? (
          <Tag color="orange" icon={<ArrowUpOutlined />} style={{ margin: 0 }}>
            {t('plugins.updatesCount', { count: p.updates })}
          </Tag>
        ) : (
          <Text type="secondary">–</Text>
        ),
    },
    {
      title: t('plugins.columns.newest'),
      key: 'newest',
      width: 130,
      responsive: ['lg'],
      render: (_, p) => <Text style={{ fontFamily: 'monospace', fontSize: 12.5 }}>{p.newest_version ?? '–'}</Text>,
    },
  ];

  return (
    <div className="page-container">
      <div style={{ marginBottom: 24 }}>
        <Space align="start">
          <AppstoreOutlined style={{ fontSize: 24, color: '#6366f1', marginTop: 4 }} />
          <div>
            <Title level={3} style={{ margin: 0 }}>{t('plugins.title')}</Title>
            <Text type="secondary">
              {data
                ? t('plugins.coverage', { withData: data.sites_with_data, total: data.sites_total, date: formatDate(data.oldest_sync) })
                : t('plugins.subtitle')}
            </Text>
          </div>
        </Space>
      </div>

      {data && data.sites_with_data === 0 && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message={t('plugins.noData')} />
      )}
      {isError && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={t('plugins.loadError')} />}

      <Card
        style={{ borderRadius: 16, background: isDark ? '#1e293b' : '#fff', border: isDark ? '1px solid rgba(255,255,255,0.06)' : 'none' }}
        styles={{ body: { padding: 0 } }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            gap: 12,
            alignItems: isMobile ? 'stretch' : 'center',
            padding: isMobile ? '10px 12px' : '12px 16px',
            borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9'}`,
          }}
        >
          <Input
            allowClear
            placeholder={t('plugins.searchPlaceholder')}
            prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ maxWidth: isMobile ? undefined : 320 }}
          />
          <Space>
            <Switch checked={onlyUpdates} onChange={setOnlyUpdates} size="small" />
            <Text>{t('plugins.onlyUpdates')}</Text>
          </Space>
          <Text type="secondary" style={{ marginLeft: isMobile ? 0 : 'auto' }}>
            {t('plugins.shown', { count: plugins.length })}
          </Text>
        </div>

        <Table<PluginSummary>
          rowKey="slug"
          size="middle"
          loading={isLoading}
          columns={columns}
          dataSource={plugins}
          pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
          expandable={{
            expandedRowRender: p => <PluginSitesTable plugin={p} />,
            expandRowByClick: true,
          }}
          locale={{ emptyText: <Empty description={t('plugins.empty')} /> }}
        />
      </Card>
    </div>
  );
}

function PluginSitesTable({ plugin }: { plugin: PluginSummary }) {
  const { t } = useTranslation();
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [version, setVersion] = useState<string | undefined>(undefined);
  const [olderThan, setOlderThan] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<number[]>([]);
  const [run, setRun] = useState<Record<number, SiteUpdateOutcome>>({});
  const [running, setRunning] = useState(false);
  const stopRef = useRef(false);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.plugins.sites(plugin.slug),
    queryFn: () => api.plugins.sites(plugin.slug),
  });

  const sites = useMemo(
    () => (data ?? []).filter(s =>
      (!version || s.version === version) && (!olderThan || compareVersions(s.version, olderThan) < 0)),
    [data, version, olderThan],
  );

  // Only sites that offer the update and that the user may change can be selected.
  const canSelect = (s: PluginSite) => s.can_update && s.update_available;
  const selectable = sites.filter(canSelect);
  const byId = useMemo(() => new Map((data ?? []).map(s => [s.project_id, s])), [data]);
  const done = Object.values(run).filter(o => !['queued', ...RUNNING_STATES].includes(o.state)).length;
  const queued = Object.keys(run).length;

  const startRun = () => {
    const ids = selected.filter(id => byId.get(id) && canSelect(byId.get(id)!));
    if (ids.length === 0) return;
    modal.confirm({
      title: t('plugins.update.confirmTitle', { plugin: plugin.name, count: ids.length }),
      content: t('plugins.update.confirmText'),
      okText: t('plugins.update.confirmOk', { count: ids.length }),
      cancelText: t('common.cancel', 'Cancel'),
      onOk: async () => {
        stopRef.current = false;
        setRunning(true);
        setRun(Object.fromEntries(ids.map(id => [id, { state: 'queued' as SiteUpdateState }])));
        for (const id of ids) {
          if (stopRef.current) {
            setRun(r => ({ ...r, [id]: { state: 'skipped' } }));
            continue;
          }
          const outcome = await updatePluginOnSite(id, plugin.slug, state => setRun(r => ({ ...r, [id]: { state } })));
          setRun(r => ({ ...r, [id]: outcome }));
        }
        setRunning(false);
        setSelected([]);
        queryClient.invalidateQueries({ queryKey: queryKeys.plugins.all() });
        message.info(t('plugins.update.finished'));
      },
    });
  };

  const exportCsv = () => {
    const header = [t('plugins.sites.site'), 'URL', t('plugins.sites.version'), t('plugins.sites.status'), t('plugins.sites.update'), t('plugins.sites.dataFrom')];
    const rows = sites.map(s => [
      s.project_name, s.project_url ?? '', s.version ?? '', s.active ? t('plugins.active') : t('plugins.inactive'),
      s.update_available ? (s.new_version ?? t('plugins.sites.available')) : '', formatDate(s.synced_at),
    ]);
    downloadText(`plugin-${plugin.slug}-${dayjs().format('YYYY-MM-DD')}.csv`, toCsv([header, ...rows]));
  };

  const outcomeTag = (o: SiteUpdateOutcome | undefined) => {
    if (!o) return null;
    const colors: Partial<Record<SiteUpdateState, string>> = {
      ok: 'green', warning: 'gold', broken: 'red', failed: 'red', check_failed: 'default', updated: 'blue', skipped: 'default', queued: 'default',
    };
    const label = t(`plugins.update.state.${o.state}`);
    const tag = (
      <Tag color={colors[o.state]} icon={RUNNING_STATES.includes(o.state) ? <LoadingOutlined /> : undefined} style={{ margin: 0 }}>
        {label}
      </Tag>
    );
    return o.message ? <Tooltip title={o.message}>{tag}</Tooltip> : tag;
  };

  const columns: ColumnsType<PluginSite> = [
    {
      title: t('plugins.sites.site'),
      key: 'site',
      render: (_, s) => <Link to={`/projects/${s.project_id}`} onClick={e => e.stopPropagation()}>{s.project_name}</Link>,
    },
    {
      title: t('plugins.sites.version'),
      key: 'version',
      width: 130,
      render: (_, s) => (
        <Tag color={s.version === plugin.newest_version ? 'green' : undefined} style={{ margin: 0 }}>{s.version ?? '–'}</Tag>
      ),
    },
    {
      title: t('plugins.sites.status'),
      key: 'active',
      width: 110,
      responsive: ['md'],
      render: (_, s) => (s.active ? <Tag color="blue" style={{ margin: 0 }}>{t('plugins.active')}</Tag> : <Text type="secondary">{t('plugins.inactive')}</Text>),
    },
    {
      title: t('plugins.sites.update'),
      key: 'update',
      width: 140,
      render: (_, s) =>
        s.update_available ? (
          <Tag color="orange" icon={<ArrowUpOutlined />} style={{ margin: 0 }}>{s.new_version ?? t('plugins.sites.available')}</Tag>
        ) : (
          <Text type="secondary">–</Text>
        ),
    },
    ...(queued > 0 ? [{
      title: t('plugins.update.result'),
      key: 'result',
      width: 190,
      render: (_: unknown, s: PluginSite) => outcomeTag(run[s.project_id]) ?? <Text type="secondary">–</Text>,
    }] : []),
    {
      title: t('plugins.sites.dataFrom'),
      key: 'synced',
      width: 150,
      responsive: ['lg'],
      render: (_, s) => <Text type="secondary" style={{ fontSize: 12 }}>{formatDate(s.synced_at)}</Text>,
    },
  ];

  const olderOptions = plugin.versions.map(v => ({ value: v.version, label: t('plugins.update.olderThan', { version: v.version }) }));

  return (
    <div onClick={e => e.stopPropagation()} style={{ padding: '4px 0' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        {plugin.versions.length > 1 && (
          <>
            <Select size="small" allowClear placeholder={t('plugins.allVersions')} value={version} onChange={setVersion}
              options={plugin.versions.map(v => ({ value: v.version, label: `${v.version} (${v.sites})` }))} style={{ width: 170 }} />
            <Select size="small" allowClear placeholder={t('plugins.update.olderThanPlaceholder')} value={olderThan} onChange={setOlderThan}
              options={olderOptions} style={{ width: 190 }} />
          </>
        )}
        <Button size="small" disabled={running || selectable.length === 0} onClick={() => setSelected(selectable.map(s => s.project_id))}>
          {t('plugins.update.selectShown', { count: selectable.length })}
        </Button>
        <Button size="small" icon={<DownloadOutlined />} onClick={exportCsv} disabled={sites.length === 0}>
          {t('plugins.update.export')}
        </Button>
        <div style={{ flex: 1 }} />
        {running ? (
          <Space size={8} wrap>
            <Text type="secondary">{t('plugins.update.progress', { done, total: queued })}</Text>
            <Button size="small" danger onClick={() => { stopRef.current = true; }} disabled={stopRef.current}>
              {t('plugins.update.stop')}
            </Button>
          </Space>
        ) : (
          <Button size="small" type="primary" icon={<ArrowUpOutlined />} disabled={selected.length === 0} onClick={startRun}>
            {t('plugins.update.updateSelected', { count: selected.length })}
          </Button>
        )}
      </div>
      {running && <Progress percent={queued ? Math.round((done / queued) * 100) : 0} size="small" style={{ marginBottom: 8 }} />}
      <Table<PluginSite>
        rowKey="project_id"
        size="small"
        loading={isLoading}
        columns={columns}
        dataSource={sites}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: keys => setSelected(keys as number[]),
          getCheckboxProps: s => ({ disabled: running || !canSelect(s) }),
          renderCell: (_checked, s, _i, node) => canSelect(s) ? node : (
            <Tooltip title={!s.update_available ? t('plugins.update.noUpdate') : t('plugins.update.notYours')}>{node}</Tooltip>
          ),
        }}
        pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
      />
    </div>
  );
}

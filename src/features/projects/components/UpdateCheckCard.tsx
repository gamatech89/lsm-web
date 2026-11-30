/**
 * Result of the site check around an update (MS1), shared by the Plugins,
 * Themes and Core sections and the check history.
 */

import { useEffect, useState } from 'react';
import { Button, Card, Space, Typography, theme } from 'antd';
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  ExclamationCircleFilled,
  HistoryOutlined,
  LinkOutlined,
  MinusCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { UpdateCheck, UpdateCheckFinding, UpdateCheckTarget } from '@lsm/types';
import UpdateCheckHistory from './UpdateCheckHistory';

const { Text } = Typography;

const LEVEL_ORDER: Record<string, number> = { broken: 0, warning: 1, known: 2, blocked: 3 };

export function actionLabel(check: Pick<UpdateCheck, 'action' | 'target'>): string {
  switch (check.action) {
    case 'plugins_all':
      return 'Update all plugins';
    case 'plugin':
      return `Update ${check.target ?? 'plugin'}`;
    case 'theme':
      return `Update theme ${check.target ?? ''}`.trim();
    case 'core':
      return 'Update WordPress';
    default:
      return 'Update';
  }
}

export function byWho(check: Pick<UpdateCheck, 'trigger' | 'user'>): string {
  if (check.trigger === 'ai') return 'AI';
  if (check.trigger === 'auto') return 'automatic';
  return check.user?.name ?? 'unknown';
}

function headline(check: UpdateCheck): string {
  if (check.status === 'running') {
    if (check.waiting) return 'Waiting for the update to finish…';
    // Seen by others while someone's update runs: the plugin hasn't answered yet.
    return check.update_result == null ? 'Update in progress…' : 'Checking the site…';
  }
  if (check.status === 'ok') return 'OK: the site works as before the update';
  if (check.status === 'warning') return 'Have a look: something changed since the update';
  if (check.status === 'broken') return 'Broken: the site has a problem since the update';
  return `Could not check${check.reason ? `: ${check.reason}` : ''}`;
}

function rowText(target: UpdateCheckTarget, findings: UpdateCheckFinding[]): string {
  const own = findings
    .filter((f) => f.target === target.target)
    .sort((a, b) => (LEVEL_ORDER[a.level] ?? 9) - (LEVEL_ORDER[b.level] ?? 9));
  if (target.state === 'unchecked') return 'not checked yet';
  if (target.state === 'blocked') return 'could not check this page (the site blocks the checker)';
  if (target.state === 'known') return 'already like this before the update';
  if (own.length === 0) return 'OK';
  // Finding texts start with the page label ("Homepage: …"); the row already shows it.
  return own.map((f) => f.text.replace(/^[^:]+:\s*/, '')).join(' · ');
}

function updatedLine(check: UpdateCheck): string | null {
  const r = (check.update_result ?? {}) as Record<string, unknown>;
  const names = (list: unknown) =>
    Array.isArray(list)
      ? list.map((x) => (typeof x === 'string' ? x : (x as { name?: string; slug?: string })?.name ?? (x as { slug?: string })?.slug ?? '')).filter(Boolean)
      : [];
  const updated = names(r.updated);
  const failed = names(r.failed);
  const parts: string[] = [];
  if (updated.length) parts.push(`Updated: ${updated.slice(0, 8).join(', ')}${updated.length > 8 ? ` and ${updated.length - 8} more` : ''}`);
  if (failed.length) parts.push(`Failed: ${failed.join(', ')}`);
  const fromLog = r.from_activity as { updated?: number; failed?: number } | undefined;
  if (!parts.length && fromLog) parts.push(`The plugin's log says: ${fromLog.updated ?? 0} updated, ${fromLog.failed ?? 0} failed`);
  if (!parts.length && typeof r.message === 'string') parts.push(r.message);
  if (!parts.length && typeof r.version === 'string') parts.push(`WordPress ${r.version}`);
  return parts.length ? parts.join(' · ') : null;
}

interface UpdateCheckCardProps {
  check: UpdateCheck;
  projectId: number;
  projectUrl?: string;
  onCheckAgain?: (checkId: number) => void;
  checking?: boolean;
  /** Hide the History button (used inside the history itself). */
  inHistory?: boolean;
}

export default function UpdateCheckCard({ check, projectId, projectUrl, onCheckAgain, checking, inHistory }: UpdateCheckCardProps) {
  const { token } = theme.useToken();
  const [expanded, setExpanded] = useState(check.status !== 'ok');
  const [historyOpen, setHistoryOpen] = useState(false);

  // A new result (or "Check again" changing the verdict) opens the details unless it is OK.
  useEffect(() => {
    setExpanded(check.status !== 'ok');
  }, [check.id, check.status]);

  const color =
    check.status === 'ok'
      ? token.colorSuccess
      : check.status === 'warning'
        ? token.colorWarning
        : check.status === 'broken'
          ? token.colorError
          : token.colorTextTertiary;

  const stateIcon = (state: UpdateCheckTarget['state']) => {
    if (state === 'ok') return <CheckCircleFilled style={{ color: token.colorSuccess }} />;
    if (state === 'broken') return <CloseCircleFilled style={{ color: token.colorError }} />;
    if (state === 'warning') return <ExclamationCircleFilled style={{ color: token.colorWarning }} />;
    if (state === 'unchecked') return <ClockCircleOutlined style={{ color: token.colorTextTertiary }} />;
    return <MinusCircleOutlined style={{ color: token.colorTextTertiary }} />;
  };

  const when = check.started_at ? dayjs(check.started_at).format('D MMM HH:mm') : '';
  const updated = updatedLine(check);

  return (
    <Card
      size="small"
      style={{ borderLeft: `4px solid ${color}`, marginBottom: 16 }}
      styles={{ body: { padding: '12px 16px' } }}
    >
      <Space direction="vertical" size={6} style={{ width: '100%' }}>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Site check after "{actionLabel(check)}" · {when} · by {byWho(check)}
        </Text>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <Text strong style={{ color }}>
            ● {headline(check)}
          </Text>
          <Button type="link" size="small" onClick={() => setExpanded((v) => !v)} style={{ padding: 0 }}>
            {expanded ? 'Hide details' : 'Details'}
          </Button>
        </div>

        {expanded && (
          <>
            {check.targets.map((t) => (
              <div key={t.target} style={{ display: 'grid', gridTemplateColumns: '20px minmax(110px, 180px) 1fr', gap: 8, alignItems: 'start' }}>
                {stateIcon(t.state)}
                <Text>{t.label}</Text>
                <Text type={t.state === 'ok' ? 'secondary' : undefined}>{rowText(t, check.findings)}</Text>
              </div>
            ))}
            {updated && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                {updated}
              </Text>
            )}
            {check.notes.includes('update_not_reported') && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                The update did not report back; the site was checked anyway.
              </Text>
            )}
            {check.notes.includes('no_baseline') && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                The site did not answer before the update, so nothing could be compared.
              </Text>
            )}
          </>
        )}

        <Space wrap size={8}>
          {projectUrl && (
            <Button size="small" icon={<LinkOutlined />} href={projectUrl} target="_blank" rel="noopener noreferrer">
              Open site
            </Button>
          )}
          {onCheckAgain && check.status !== 'running' && (
            <Button size="small" icon={<ReloadOutlined />} loading={checking} onClick={() => onCheckAgain(check.id)}>
              Check again
            </Button>
          )}
          {!inHistory && (
            <Button size="small" icon={<HistoryOutlined />} onClick={() => setHistoryOpen(true)}>
              History
            </Button>
          )}
        </Space>
      </Space>

      {!inHistory && (
        <UpdateCheckHistory projectId={projectId} projectUrl={projectUrl} open={historyOpen} onClose={() => setHistoryOpen(false)} />
      )}
    </Card>
  );
}

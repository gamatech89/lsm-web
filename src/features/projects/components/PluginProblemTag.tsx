/**
 * M1: the site is up for visitors, but our plugin did not answer the uptime check
 * (error, rejected key, timeout). Before, this was hidden behind "Online"; then a
 * broken plugin went unnoticed until someone tried an update or a login.
 */
import { Tag, Tooltip } from 'antd';
import { ApiOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { Project } from '@lsm/types';

interface Props {
  project: Pick<Project, 'health_status' | 'last_health_details'>;
  /** Icon only, for tables. */
  compact?: boolean;
}

export function PluginProblemTag({ project, compact = false }: Props) {
  const { t } = useTranslation();
  const problem = project.last_health_details?.plugin_problem;

  if (project.health_status !== 'online' || typeof problem !== 'string' || problem === '') {
    return null;
  }

  const tip = t('projects.pluginProblem.tooltip', { reason: problem });

  if (compact) {
    return (
      <Tooltip title={tip}>
        <ApiOutlined style={{ color: '#f59e0b', fontSize: 13 }} aria-label={t('projects.pluginProblem.label')} />
      </Tooltip>
    );
  }

  return (
    <Tooltip title={tip}>
      <Tag bordered={false} color="orange" icon={<ApiOutlined />} style={{ margin: 0 }}>
        {t('projects.pluginProblem.label')}
      </Tag>
    </Tooltip>
  );
}

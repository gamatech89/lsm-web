/**
 * The last 20 site checks around updates for one project (MS1).
 */

import { useState } from 'react';
import { Button, Drawer, Empty, List, Space, Spin, Tag, Typography } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import type { UpdateCheck, UpdateCheckStatus } from '@lsm/types';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import UpdateCheckCard, { actionLabel, byWho } from './UpdateCheckCard';

const { Text } = Typography;

const STATUS_TAG: Record<UpdateCheckStatus, { color: string; label: string }> = {
  ok: { color: 'success', label: 'OK' },
  warning: { color: 'warning', label: 'Have a look' },
  broken: { color: 'error', label: 'Broken' },
  failed: { color: 'default', label: 'Could not check' },
  running: { color: 'processing', label: 'Running' },
};

interface UpdateCheckHistoryProps {
  projectId: number;
  projectUrl?: string;
  open: boolean;
  onClose: () => void;
}

export default function UpdateCheckHistory({ projectId, projectUrl, open, onClose }: UpdateCheckHistoryProps) {
  const [selected, setSelected] = useState<UpdateCheck | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.projects.updateChecks(projectId),
    queryFn: () => api.updateChecks.list(projectId).then((r) => r.data.data),
    enabled: open,
  });

  return (
    <Drawer
      title="Site checks after updates"
      open={open}
      onClose={() => {
        setSelected(null);
        onClose();
      }}
      width={560}
    >
      {selected ? (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Button size="small" icon={<ArrowLeftOutlined />} onClick={() => setSelected(null)}>
            Back to the list
          </Button>
          <UpdateCheckCard check={selected} projectId={projectId} projectUrl={projectUrl} inHistory />
        </Space>
      ) : isLoading ? (
        <Spin />
      ) : !data || data.length === 0 ? (
        <Empty description="No site checks yet. They are made with every update." />
      ) : (
        <List
          dataSource={data}
          renderItem={(c) => (
            <List.Item style={{ cursor: 'pointer' }} onClick={() => setSelected(c)}>
              <Space direction="vertical" size={0} style={{ width: '100%' }}>
                <Space style={{ justifyContent: 'space-between', width: '100%' }}>
                  <Text strong>{actionLabel(c)}</Text>
                  <Tag color={STATUS_TAG[c.status].color}>{STATUS_TAG[c.status].label}</Tag>
                </Space>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {c.started_at ? dayjs(c.started_at).format('D MMM YYYY HH:mm') : ''} · by {byWho(c)}
                </Text>
              </Space>
            </List.Item>
          )}
        />
      )}
    </Drawer>
  );
}

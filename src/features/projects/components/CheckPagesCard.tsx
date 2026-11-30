/**
 * Project setting: the key pages the site check loads before and after every
 * update (MS1). At most 6 including the homepage; empty = picked automatically.
 */

import { useEffect, useState, type CSSProperties } from 'react';
import { Alert, Button, Card, Input, Space, Tag, Typography, message } from 'antd';
import { DeleteOutlined, FileSearchOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const { Text } = Typography;

const MAX_PAGES = 6;

interface CheckPagesCardProps {
  project: { id: number; url?: string; check_pages?: string[] | null };
  style?: CSSProperties;
}

function apiMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
  const first = data?.errors ? Object.values(data.errors)[0]?.[0] : undefined;
  return first || data?.message || fallback;
}

export default function CheckPagesCard({ project, style }: CheckPagesCardProps) {
  const queryClient = useQueryClient();
  const saved = project.check_pages ?? null;
  const [pages, setPages] = useState<string[]>(saved ?? ['/']);
  const [input, setInput] = useState('');

  useEffect(() => {
    setPages(project.check_pages ?? ['/']);
  }, [project.check_pages]);

  const editable = pages.filter((p) => p !== '/');
  const full = pages.length >= MAX_PAGES;

  const saveMutation = useMutation({
    mutationFn: (list: string[]) => api.updateChecks.setCheckPages(project.id, list).then((r) => r.data),
    onSuccess: (data) => {
      message.success(data.check_pages === null ? 'The pages will be picked automatically on the next update' : 'Pages saved');
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(project.id) });
    },
    onError: (error) => message.error(apiMessage(error, 'Failed to save the pages')),
  });

  const add = () => {
    const value = input.trim();
    if (!value || full) return;
    if (!pages.includes(value)) setPages([...pages, value]);
    setInput('');
  };

  return (
    <Card
      style={style}
      title={
        <Space>
          <FileSearchOutlined />
          <span>Pages checked after updates</span>
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Text type="secondary">
          Before and after every update, LSM loads these pages from outside and checks that they still work. The login page and
          the admin area are always checked too.
        </Text>

        {saved === null && <Alert type="info" showIcon message="Picked automatically on the next update" style={{ borderRadius: 8 }} />}

        <Space direction="vertical" size={6} style={{ width: '100%' }}>
          <Space>
            <Tag>/</Tag>
            <Text type="secondary">Homepage (always checked)</Text>
          </Space>
          {editable.map((p) => (
            <Space key={p}>
              <Tag>{p}</Tag>
              <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => setPages(pages.filter((x) => x !== p))}>
                Remove
              </Button>
            </Space>
          ))}
        </Space>

        <Space.Compact style={{ width: '100%', maxWidth: 520 }}>
          <Input
            placeholder={full ? `At most ${MAX_PAGES} pages` : '/kontakt/ or a full address on this site'}
            value={input}
            disabled={full}
            onChange={(e) => setInput(e.target.value)}
            onPressEnter={add}
          />
          <Button icon={<PlusOutlined />} disabled={full || !input.trim()} onClick={add}>
            Add
          </Button>
        </Space.Compact>

        <Space wrap>
          {/* Send "/" too: saving only the homepage must not mean "pick again automatically" (that is []). */}
          <Button type="primary" loading={saveMutation.isPending} onClick={() => saveMutation.mutate(pages)}>
            Save
          </Button>
          <Button icon={<ReloadOutlined />} loading={saveMutation.isPending} onClick={() => saveMutation.mutate([])}>
            Pick again automatically
          </Button>
        </Space>
      </Space>
    </Card>
  );
}

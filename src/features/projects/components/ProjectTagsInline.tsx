import { useState } from 'react';
import { App, Button, Select, Tag, Tooltip } from 'antd';
import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Tag as ProjectTag } from '@lsm/types';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { getApiErrorMessage } from '@/lib/apiError';

interface Props {
  projectId: number;
  tags: ProjectTag[] | undefined;
  canEdit: boolean;
}

/**
 * T11: the project's tags in the page header, with a quick edit for people who
 * may edit the project. Each change is saved right away.
 */
export function ProjectTagsInline({ projectId, tags, canEdit }: Props) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const current = tags ?? [];

  const { data: allTags, isLoading: tagsLoading } = useQuery({
    queryKey: queryKeys.tags.all(),
    queryFn: () => api.tags.list().then(r => r.data.data),
    enabled: editing,
  });

  const saveMutation = useMutation({
    mutationFn: (tagIds: number[]) => api.projects.update(projectId, { tag_ids: tagIds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Could not save the tags.')),
  });

  if (editing) {
    return (
      <Select
        mode="multiple"
        size="small"
        autoFocus
        defaultOpen
        style={{ minWidth: 220 }}
        loading={tagsLoading || saveMutation.isPending}
        value={current.map(t => t.id)}
        options={(allTags ?? current).map(t => ({ label: t.name, value: t.id }))}
        optionFilterProp="label"
        placeholder="Tags"
        onChange={(ids: number[]) => saveMutation.mutate(ids)}
        onBlur={() => setEditing(false)}
      />
    );
  }

  if (current.length === 0 && !canEdit) return null;

  return (
    <>
      {current.map(tag => (
        <Tag key={tag.id} color={tag.color || 'default'} style={{ margin: 0 }}>
          {tag.name}
        </Tag>
      ))}
      {canEdit && (
        <Tooltip title={current.length ? 'Edit tags' : 'Add tags'}>
          <Button
            type="text"
            size="small"
            aria-label={current.length ? 'Edit tags' : 'Add tags'}
            icon={current.length ? <EditOutlined /> : <PlusOutlined />}
            onClick={() => setEditing(true)}
          >
            {current.length ? null : 'Tags'}
          </Button>
        </Tooltip>
      )}
    </>
  );
}

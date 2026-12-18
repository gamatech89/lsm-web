/**
 * Todo Detail Modal - Clean Trello-style popup
 * Redesigned with cleaner UI and better organization
 */

import { useState, useEffect } from 'react';
import DOMPurify from 'dompurify';
import {
  Modal,
  Typography,
  Input,
  Popconfirm,
  App,
  Space,
  Button,
  Select,
  Divider,
  Image,
} from 'antd';
import {
  EditOutlined,
  DeleteOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  FileOutlined,
  DownloadOutlined,
  SaveOutlined,
  CloseOutlined,
  LinkOutlined,
  GlobalOutlined,
  EyeOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getApiErrorMessage } from '@/lib/apiError';
import { formatDate } from '@lsm/utils';
import { useThemeStore } from '@/stores/theme';
import { useHasRole, useIsAdmin } from '@/stores/auth';
import { statusOptions, priorityOptions } from '../constants';
import { queryKeys } from '@/lib/queryKeys';
import { useInvalidateTodos } from '../hooks/useInvalidateTodos';
import { useInvalidateTimeData } from '@/features/time/hooks/useInvalidateTimeData';
import type { Todo } from '@lsm/types';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

interface TodoDetailModalProps {
  open: boolean;
  onClose: () => void;
  todo: Todo | null;
  projectId: number;
  teamMembers?: any[];
  onEdit?: () => void;
}

// Time Entry Row Component
function TimeEntryRow({ entry, onDelete, isDark }: { entry: any, onDelete: (id: number) => void, isDark: boolean }) {
  const boxStyle = {
    background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
    border: isDark ? '1px dashed rgba(255,255,255,0.1)' : '1px dashed rgba(0,0,0,0.1)',
  };
  
  return (
    <div style={{ 
      display: 'flex', 
      justifyContent: 'space-between', 
      alignItems: 'center',
      padding: '8px 12px',
      ...boxStyle,
      borderRadius: 6,
      marginBottom: 8
    }}>
      <Space>
        <Text style={{ fontSize: 13 }}>{formatDate(entry.started_at)}</Text>
        <Divider type="vertical" />
        <Text>{entry.formatted_duration || `${entry.duration_minutes}m`}</Text>
        {entry.description && <Text type="secondary" style={{ fontSize: 12 }}>- {entry.description}</Text>}
      </Space>
      {entry.status === 'draft' && (
        <Button 
          type="text" 
          danger 
          size="small" 
          icon={<DeleteOutlined />} 
          onClick={() => onDelete(entry.id)}
        />
      )}
    </div>
  );
}

export function TodoDetailModal({
  open,
  onClose,
  todo,
  projectId,
  teamMembers = [],
  onEdit,
}: TodoDetailModalProps) {
  const { message } = App.useApp();
  const invalidateTodos = useInvalidateTodos();
  const invalidateTimeData = useInvalidateTimeData();
  const { resolvedTheme } = useThemeStore();
  const isDark = resolvedTheme === 'dark';
  const isDevRole = useHasRole('developer');
  const isAdmin = useIsAdmin();
  const isDeveloper = isDevRole && !isAdmin;
  const developerAllowedStatuses = ['pending', 'in_progress', 'in_review'];
  const allowedStatusOptions = isDeveloper
    ? statusOptions.filter(opt => developerAllowedStatuses.includes(opt.value))
    : statusOptions;
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [description, setDescription] = useState('');
  
  // Theme-aware box style for containers
  const boxStyle = {
    background: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
    border: isDark ? '1px dashed rgba(255,255,255,0.1)' : '1px dashed rgba(0,0,0,0.1)',
  };
  
  // Time Tracking State
  const [isLoggingTime, setIsLoggingTime] = useState(false);
  const [logTimeMinutes, setLogTimeMinutes] = useState<string>('');
  const [logTimeDescription, setLogTimeDescription] = useState('');

  // Fetch linked time entries
  const { data: timeEntries } = useQuery({
    queryKey: queryKeys.time.forTodo(todo?.id),
    queryFn: () => api.timeEntries.list({ todo_id: todo?.id }).then(r => r.data.data),
    enabled: !!todo?.id,
  });

  // Calculate actual time
  const actualMinutes = timeEntries?.reduce((sum: number, entry: any) => sum + (entry.duration_minutes || 0), 0) || 0;
  const estimatedMinutes = todo?.estimated_minutes || 0;

  // Reset description editing state when the modal opens or shows another todo. Not on
  // every refresh of the live todo (U2): that would throw the user out of the editor.
  useEffect(() => {
    if (open && todo) {
      setDescription(todo.description || '');
      setIsEditingDescription(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the todo itself changes
  }, [open, todo?.id]);

  // Fetch image preview for attachments
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open && todo?.has_attachment) {
      // Legacy attachment
      const isLegacyImg = todo.file_name && /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(todo.file_name);
      if (isLegacyImg) {
        if (typeof api.todos.previewFile === 'function') {
          api.todos.previewFile(todo.id)
            .then((response) => {
              const contentType = response.headers?.['content-type'] || 'image/jpeg';
              const blob = new Blob([response.data], { type: contentType });
              const url = URL.createObjectURL(blob);
              setPreviewUrls(prev => ({ ...prev, legacy: url }));
            })
            .catch(() => {});
        }
      }

      // New attachments array
      if (todo.attachments && todo.attachments.length > 0) {
        todo.attachments.forEach((att: any) => {
          if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(att.file_name)) {
            if (typeof (api.todos as any).previewAttachment === 'function') {
              (api.todos as any).previewAttachment(todo.id, att.id)
                .then((response: any) => {
                  const contentType = response.headers?.['content-type'] || 'image/jpeg';
                  const blob = new Blob([response.data], { type: contentType });
                  const url = URL.createObjectURL(blob);
                  setPreviewUrls(prev => ({ ...prev, [att.id]: url }));
                })
                .catch(() => {});
            }
          }
        });
      }
    } else {
      setPreviewUrls({});
    }

    return () => {
      // Cleanup is handled by the browser when blob URLs are no longer referenced or document unloads,
      // but to be safe we can't reliably revoke them all here without causing issues on re-renders, 
      // however we'll just clear the state which is fine for small files.
    };
  }, [open, todo?.id, todo?.has_attachment]);

  // Update todo mutation
  const updateMutation = useMutation({
    mutationFn: (data: any) => api.todos.update(todo!.id, data),
    onSuccess: () => {
      invalidateTodos(projectId);
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to update todo')),
  });

  // Delete todo mutation
  const deleteMutation = useMutation({
    mutationFn: () => api.todos.delete(todo!.id),
    onSuccess: () => {
      message.success('Todo deleted');
      invalidateTodos(projectId);
      onClose();
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to delete todo')),
  });

  // Log Time Mutation
  const logTimeMutation = useMutation({
    mutationFn: (data: any) => api.timeEntries.create(data),
    onSuccess: () => {
      message.success('Time logged');
      setIsLoggingTime(false);
      setLogTimeMinutes('');
      setLogTimeDescription('');
      invalidateTimeData();
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to log time')),
  });

  // Delete Time Mutation
  const deleteTimeMutation = useMutation({
    mutationFn: (id: number) => api.timeEntries.delete(id),
    onSuccess: () => {
      message.success('Time entry deleted');
      invalidateTimeData();
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to delete time entry')),
  });

  const handleLogTime = () => {
    if (!logTimeMinutes || isNaN(Number(logTimeMinutes))) {
      message.error('Please enter valid minutes');
      return;
    }
    
    const minutes = Number(logTimeMinutes);
    const now = new Date();
    const startTime = new Date(now.getTime() - minutes * 60000);

    logTimeMutation.mutate({
      project_id: projectId,
      todo_id: todo!.id,
      description: logTimeDescription,
      started_at: startTime.toISOString(),
      ended_at: now.toISOString(),
      is_billable: true,
    });
  };

  if (!todo) return null;

  const handleStatusChange = (value: string) => {
    updateMutation.mutate({ status: value });
  };

  const handlePriorityChange = (value: string) => {
    updateMutation.mutate({ priority: value });
  };

  const handleAssigneeChange = (value: number | undefined) => {
    updateMutation.mutate({ assignee_id: value || null });
  };

  const handleDescriptionSave = () => {
    updateMutation.mutate({ description });
    setIsEditingDescription(false);
  };

  const handleDownload = async () => {
    try {
      const response = await api.todos.downloadFile(todo.id);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', todo.file_name || 'download');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      message.error('Failed to download file');
    }
  };

  const handleDownloadAttachment = async (attachment: any) => {
    try {
      const response = await (api.todos as any).downloadAttachment(todo.id, attachment.id);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', attachment.file_name || 'download');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      message.error('Failed to download attachment');
    }
  };

  const isOverdue = todo.due_date && new Date(todo.due_date) < new Date() && todo.status !== 'completed';

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={520}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <Popconfirm
            title="Delete this todo?"
            description="This action cannot be undone."
            onConfirm={() => deleteMutation.mutate()}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Button danger icon={<DeleteOutlined />} loading={deleteMutation.isPending}>
              Delete
            </Button>
          </Popconfirm>
          <Space>
            {onEdit && (
              <Button icon={<EditOutlined />} onClick={onEdit}>
                Edit Full
              </Button>
            )}
            <Button type="primary" onClick={onClose}>
              Close
            </Button>
          </Space>
        </div>
      }
      title={null}
      styles={{ body: { padding: '20px 24px' } }}
    >
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <Space align="start" size={12}>
          {todo.status === 'completed' ? (
            <CheckCircleOutlined style={{ fontSize: 22, color: '#10b981', marginTop: 4 }} />
          ) : (
            <ClockCircleOutlined style={{ fontSize: 22, color: '#94a3b8', marginTop: 4 }} />
          )}
          <div>
            <Title 
              level={4} 
              style={{ margin: 0, textDecoration: todo.status === 'completed' ? 'line-through' : 'none' }}
            >
              {todo.title}
            </Title>
            {todo.due_date && (
              <Space size={4} style={{ marginTop: 4 }}>
                <CalendarOutlined style={{ color: isOverdue ? '#ef4444' : '#94a3b8', fontSize: 12 }} />
                <Text 
                  type={isOverdue ? 'danger' : 'secondary'} 
                  style={{ fontSize: 12 }}
                >
                  Due: {formatDate(todo.due_date)}
                </Text>
              </Space>
            )}
          </div>
        </Space>
      </div>

      <Divider style={{ margin: '16px 0' }} />

      {/* Properties Row */}
      <div style={{ display: 'flex', gap: 24, marginBottom: 20 }}>
        <div style={{ flex: 1 }}>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
            Status
          </Text>
          <Select
            size="small"
            value={todo.status}
            style={{ width: '100%' }}
            onChange={handleStatusChange}
            loading={updateMutation.isPending}
            options={allowedStatusOptions}
          />
        </div>

        <div style={{ flex: 1 }}>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
            Priority
          </Text>
          <Select
            size="small"
            value={todo.priority}
            style={{ width: '100%' }}
            onChange={handlePriorityChange}
            loading={updateMutation.isPending}
            options={priorityOptions}
          />
        </div>

        <div style={{ flex: 1 }}>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
            Assignee
          </Text>
          {isDeveloper ? (
            <Text style={{ fontSize: 13, display: 'block', padding: '4px 0' }}>
              {todo.assignee?.name || <span style={{ color: '#94a3b8' }}>Unassigned</span>}
            </Text>
          ) : (
            <Select
              showSearch
              optionFilterProp="label"
              size="small"
              value={todo.assignee?.id}
              style={{ width: '100%' }}
              placeholder="Unassigned"
              allowClear
              onChange={handleAssigneeChange}
              loading={updateMutation.isPending}
              options={teamMembers.map((m: any) => ({ label: m.name, value: m.id }))}
            />
          )}
        </div>
      </div>

      <Divider style={{ margin: '16px 0' }} />

      {/* Description */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>Description</Text>
          {!isEditingDescription && (
            <Button 
              type="link" 
              size="small" 
              onClick={() => setIsEditingDescription(true)}
              style={{ padding: 0, height: 'auto', fontSize: 12 }}
            >
              Edit
            </Button>
          )}
        </div>
        {isEditingDescription ? (
          <div>
            <ReactQuill
              value={description}
              onChange={setDescription}
              theme="snow"
              placeholder="Add a description..."
              modules={{
                toolbar: [
                  ['bold', 'italic', 'underline', 'strike'],
                  [{ list: 'ordered' }, { list: 'bullet' }],
                  ['link'],
                  ['clean'],
                ],
              }}
              style={{ marginBottom: 8, borderRadius: 8 }}
            />
            <Space style={{ marginTop: 8 }}>
              <Button 
                type="primary" 
                size="small" 
                icon={<SaveOutlined />}
                onClick={handleDescriptionSave} 
                loading={updateMutation.isPending}
              >
                Save
              </Button>
              <Button 
                size="small" 
                icon={<CloseOutlined />}
                onClick={() => {
                  setIsEditingDescription(false);
                  setDescription(todo.description || '');
                }}
              >
                Cancel
              </Button>
            </Space>
          </div>
        ) : (
          <div 
            style={{ 
              padding: 12, 
              ...boxStyle,
              borderRadius: 6,
              minHeight: 60,
            }}
          >
            {(() => {
              const raw = todo.description || '';
              const splitIdx = raw.indexOf('\n\n--- Resource Links ---\n');
              const mainHtml = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
              return mainHtml ? (
                <div
                  className="todo-description-content"
                  style={{ margin: 0 }}
                  // S12: descriptions can come from client tickets; strip scripts and event
                  // handlers before rendering (the login token sits in localStorage).
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(mainHtml) }}
                />
              ) : (
                <Text type="secondary" style={{ fontStyle: 'italic' }}>No description</Text>
              );
            })()}
          </div>
        )}
      </div>

      {/* Project Resource Links parsed from description */}
      {(() => {
        const raw = todo.description || '';
        const splitIdx = raw.indexOf('\n\n--- Resource Links ---\n');
        if (splitIdx < 0) return null;
        const urls = raw.slice(splitIdx + '\n\n--- Resource Links ---\n'.length).trim().split('\n').filter(Boolean);
        if (urls.length === 0) return null;
        return (
          <>
            <Divider style={{ margin: '16px 0' }} />
            <div>
              <Space style={{ marginBottom: 8 }}>
                <LinkOutlined />
                <Text type="secondary" style={{ fontSize: 12 }}>Project Resource Links</Text>
              </Space>
              {urls.map((url, i) => (
                <div key={i} style={{ ...boxStyle, borderRadius: 6, padding: '8px 12px', marginBottom: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all', flex: 1, marginRight: 8 }}>{url}</Text>
                  <Button type="link" size="small" icon={<GlobalOutlined />} onClick={() => window.open(url, '_blank')}>Open</Button>
                </div>
              ))}
            </div>
          </>
        );
      })()}

      {/* Time Tracking Section */}
      <Divider style={{ margin: '16px 0' }} />
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Space>
            <ClockCircleOutlined />
            <Text type="secondary" style={{ fontSize: 12 }}>Time Tracking</Text>
          </Space>
          <Space size={16}>
             <Text type="secondary" style={{ fontSize: 12 }}>
               Est: <Text strong>{estimatedMinutes}m</Text>
             </Text>
             <Text type="secondary" style={{ fontSize: 12 }}>
               Actual: <Text strong style={{ color: actualMinutes > estimatedMinutes ? '#ef4444' : 'inherit' }}>{actualMinutes}m</Text>
             </Text>
          </Space>
        </div>

        {isLoggingTime ? (
          <div style={{ padding: 12, ...boxStyle, borderRadius: 6 }}>
            <Space direction="vertical" style={{ width: '100%' }}>
              <Input 
                type="number" 
                placeholder="Minutes (e.g. 30)" 
                value={logTimeMinutes}
                onChange={e => setLogTimeMinutes(e.target.value)}
                autoFocus
              />
              <Input 
                placeholder="Description (optional)" 
                value={logTimeDescription}
                onChange={e => setLogTimeDescription(e.target.value)}
              />
              <Space>
                <Button type="primary" size="small" onClick={handleLogTime} loading={logTimeMutation.isPending}>Save</Button>
                <Button size="small" onClick={() => setIsLoggingTime(false)}>Cancel</Button>
              </Space>
            </Space>
          </div>
        ) : (
          <Button 
            type="dashed" 
            block 
            icon={<ClockCircleOutlined />} 
            onClick={() => setIsLoggingTime(true)}
            style={{ marginBottom: 12 }}
          >
            Log Time
          </Button>
        )}

        {/* Recent Entries */}
        {timeEntries && timeEntries.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {timeEntries.map((entry: any) => (
              <TimeEntryRow 
                key={entry.id} 
                entry={entry} 
                onDelete={(id) => deleteTimeMutation.mutate(id)}
                isDark={isDark}
              />
            ))}
          </div>
        )}
      </div>

      {todo.has_attachment && (
        <>
          <Divider style={{ margin: '16px 0' }} />
          <div>
            <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
              Attachments
            </Text>
            <Space direction="vertical" style={{ width: '100%' }}>
              {/* Legacy Single File */}
              {todo.file_path && (
                <div style={{ marginBottom: todo.attachments && todo.attachments.length > 0 ? 8 : 0 }}>
                  {previewUrls['legacy'] && (
                    <div style={{
                      marginBottom: 8,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e5e7eb',
                    }}>
                      <Image
                        src={previewUrls['legacy']}
                        alt={todo.file_name || 'Attachment'}
                        style={{ width: '100%', maxHeight: 300, objectFit: 'contain' }}
                        preview={{ 
                          mask: <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><EyeOutlined /> Click to enlarge</div>,
                          src: previewUrls['legacy'], 
                        }}
                      />
                    </div>
                  )}
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center',
                    padding: '8px 12px',
                    ...boxStyle,
                    borderRadius: 6,
                  }}>
                    <Space>
                      <FileOutlined />
                      <Text>{todo.file_name || 'Attached File'}</Text>
                    </Space>
                    <Button 
                      type="link" 
                      size="small" 
                      icon={<DownloadOutlined />} 
                      onClick={handleDownload}
                    >
                      Download
                    </Button>
                  </div>
                </div>
              )}

              {/* Multiple Attachments Array */}
              {todo.attachments && todo.attachments.length > 0 && todo.attachments.map((att: any) => (
                <div key={att.id}>
                  {previewUrls[att.id] && (
                    <div style={{
                      marginBottom: 8,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #e5e7eb',
                    }}>
                      <Image
                        src={previewUrls[att.id]}
                        alt={att.file_name || 'Attachment'}
                        style={{ width: '100%', maxHeight: 300, objectFit: 'contain' }}
                        preview={{ 
                          mask: <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><EyeOutlined /> Click to enlarge</div>,
                          src: previewUrls[att.id], 
                        }}
                      />
                    </div>
                  )}
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center',
                    padding: '8px 12px',
                    ...boxStyle,
                    borderRadius: 6,
                  }}>
                    <Space>
                      <FileOutlined />
                      <Text>{att.file_name || 'Attached File'}</Text>
                      {att.file_size && <Text type="secondary" style={{ fontSize: 11 }}>({Math.round(att.file_size / 1024)} KB)</Text>}
                    </Space>
                    <Button 
                      type="link" 
                      size="small" 
                      icon={<DownloadOutlined />} 
                      onClick={() => handleDownloadAttachment(att)}
                    >
                      Download
                    </Button>
                  </div>
                </div>
              ))}
            </Space>
          </div>
        </>
      )}

      {/* Linked Library Resources */}
      {(todo as any).library_resources && (todo as any).library_resources.length > 0 && (
        <>
          <Divider style={{ margin: '16px 0' }} />
          <div>
            <Space style={{ marginBottom: 8 }}>
              <LinkOutlined />
              <Text type="secondary" style={{ fontSize: 12 }}>
                Library Resources ({(todo as any).library_resources.length})
              </Text>
            </Space>
            {(todo as any).library_resources.map((resource: any) => (
              <div 
                key={resource.id}
                style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  padding: '8px 12px',
                  ...boxStyle,
                  borderRadius: 6,
                  marginBottom: 6,
                }}
              >
                <Space>
                  {resource.type === 'link' 
                    ? <GlobalOutlined style={{ color: '#3b82f6' }} />
                    : <FileTextOutlined style={{ color: '#a855f7' }} />
                  }
                  <Text>{resource.title}</Text>
                </Space>
                {resource.type === 'link' ? (
                  <Button 
                    type="link" 
                    size="small" 
                    icon={<GlobalOutlined />} 
                    onClick={() => window.open(resource.url, '_blank')}
                  >
                    Open
                  </Button>
                ) : (
                  <Button 
                    type="link" 
                    size="small" 
                    icon={<DownloadOutlined />} 
                    onClick={async () => {
                      try {
                        const response = await api.libraryResources.download(resource.id);
                        const blob = new Blob([response.data]);
                        const url = window.URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = resource.file_name || 'download';
                        a.click();
                        window.URL.revokeObjectURL(url);
                      } catch {
                        message.error('Failed to download');
                      }
                    }}
                  >
                    Download
                  </Button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

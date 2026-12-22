/**
 * Team Page
 */

import { useState, Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  Table,
  Input,
  InputNumber,
  Select,
  Button,
  Tag,
  Typography,
  Row,
  Col,
  Space,
  Avatar,
  Modal,
  Form,
  App,
  Tooltip,
  Dropdown,
  Switch,
} from 'antd';
import {
  SearchOutlined,
  TeamOutlined,
  PlusOutlined,
  UserOutlined,
  EditOutlined,
  DeleteOutlined,
  KeyOutlined,
  MailOutlined,
  MoreOutlined,
  CrownOutlined,
  ThunderboltOutlined,
  MedicineBoxOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { getRoleConfig } from '@lsm/utils';
import { useIsAdmin } from '@/stores/auth';
import type { User, CreateUserRequest } from '@lsm/types';
import type { ColumnsType } from 'antd/es/table';

const SetAvailabilityModal = lazy(() => import('@/features/team/components/SetAvailabilityModal').then(m => ({ default: m.SetAvailabilityModal })));

const { Title, Text } = Typography;

const roleOptions = [
  { labelKey: 'team.roles.admin', value: 'admin' },
  { labelKey: 'team.roles.manager', value: 'manager' },
  { labelKey: 'team.roles.developer', value: 'developer' },
];

/** Generate a random password that satisfies all validation rules */
function generatePassword(length = 16): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lower = 'abcdefghijklmnopqrstuvwxyz';
  const digits = '0123456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  // Guarantee at least one of each required type
  const required = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
    symbols[Math.floor(Math.random() * symbols.length)],
  ];
  for (let i = required.length; i < length; i++) {
    required.push(all[Math.floor(Math.random() * all.length)]);
  }
  // Shuffle
  for (let i = required.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [required[i], required[j]] = [required[j], required[i]];
  }
  return required.join('');
}

/** Password validation rules for antd Form */
function usePasswordRules(t: (key: string) => string, required: boolean) {
  return [
    { required, message: t('team.form.passwordPlaceholder') },
    { min: 8, message: t('team.passwordRules.minLength') },
    {
      pattern: /[A-Z]/,
      message: t('team.passwordRules.uppercase'),
    },
    {
      pattern: /[a-z]/,
      message: t('team.passwordRules.lowercase'),
    },
    {
      pattern: /[0-9]/,
      message: t('team.passwordRules.number'),
    },
    {
      pattern: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/,
      message: t('team.passwordRules.special'),
    },
  ];
}

/** Extract validation errors from API response */
function getApiErrors(error: any): Record<string, string[]> | null {
  const errors = error?.response?.data?.errors;
  if (errors && typeof errors === 'object') {
    return errors;
  }
  return null;
}

export function TeamPage() {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const { t } = useTranslation();
  
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string | undefined>();
  const [tagFilter, setTagFilter] = useState<string | undefined>();
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [availabilityTarget, setAvailabilityTarget] = useState<User | null>(null);
  const [form] = Form.useForm();
  const [resetForm] = Form.useForm();

  const passwordRules = usePasswordRules(t, false);
  const requiredPasswordRules = usePasswordRules(t, true);

  // Fetch team
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.team.list({ search, role: roleFilter, tag: tagFilter }),
    queryFn: () => api.team.list({ search, role: roleFilter, tag: tagFilter } as any).then(r => r.data.data),
  });

  // Fetch availability logs
  const { data: availabilityLogs } = useQuery({
    queryKey: queryKeys.availability.all(),
    queryFn: () => api.availability.list().then(r => r.data.data),
    staleTime: 60000,
  });

  // Fetch tags for filter and form
  const { data: tags } = useQuery({
    queryKey: queryKeys.tags.all(),
    queryFn: () => api.tags.list().then(r => r.data.data),
    staleTime: 1000 * 60 * 5,
  });

  // Create mutation
  const createMutation = useMutation({
    mutationFn: (data: CreateUserRequest) => api.team.create(data),
    onSuccess: () => {
      message.success(t('team.messages.created'));
      queryClient.invalidateQueries({ queryKey: queryKeys.team.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.filterOptions() }); // T12: people in the project form
      queryClient.invalidateQueries({ queryKey: queryKeys.availability.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      setShowModal(false);
      form.resetFields();
    },
    onError: (error: any) => {
      const errors = getApiErrors(error);
      if (errors) {
        const fields = Object.entries(errors).map(([name, msgs]) => ({
          name,
          errors: msgs,
        }));
        form.setFields(fields);
      } else {
        message.error(t('common.saveError'));
      }
    },
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<CreateUserRequest> }) =>
      api.team.update(id, data),
    onSuccess: () => {
      message.success(t('team.messages.updated'));
      queryClient.invalidateQueries({ queryKey: queryKeys.team.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.filterOptions() }); // T12: people in the project form
      queryClient.invalidateQueries({ queryKey: queryKeys.availability.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      setShowModal(false);
      setEditingUser(null);
      form.resetFields();
    },
    onError: (error: any) => {
      const errors = getApiErrors(error);
      if (errors) {
        const fields = Object.entries(errors).map(([name, msgs]) => ({
          name,
          errors: msgs,
        }));
        form.setFields(fields);
      } else {
        message.error(t('common.saveError'));
      }
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.team.delete(id),
    onSuccess: () => {
      message.success(t('team.messages.deleted'));
      queryClient.invalidateQueries({ queryKey: queryKeys.team.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.filterOptions() }); // T12: people in the project form
      queryClient.invalidateQueries({ queryKey: queryKeys.availability.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
    },
    onError: () => {
      message.error(t('common.deleteError'));
    },
  });

  // Reset password mutation
  const resetPasswordMutation = useMutation({
    mutationFn: ({ id, password }: { id: number; password: string }) =>
      api.team.resetPassword(id, password),
    onSuccess: () => {
      message.success(t('team.messages.passwordReset'));
      setShowResetModal(false);
      setResetUser(null);
      resetForm.resetFields();
    },
    onError: (error: any) => {
      const errors = getApiErrors(error);
      if (errors) {
        const fields = Object.entries(errors).map(([name, msgs]) => ({
          name,
          errors: msgs,
        }));
        resetForm.setFields(fields);
      } else {
        message.error(t('team.messages.passwordResetError'));
      }
    },
  });

  // Send reset link mutation
  const sendResetLinkMutation = useMutation({
    mutationFn: (id: number) => api.team.sendResetLink(id),
    onSuccess: () => {
      message.success(t('team.messages.resetLinkSent'));
    },
    onError: (error: any) => {
      console.error('sendResetLink error:', error, error?.message, error?.response?.status, error?.response?.data);
      message.error(error?.response?.data?.message || error?.message || t('team.messages.resetLinkError'));
    },
  });

  const handleSubmit = async (values: CreateUserRequest) => {
    if (editingUser) {
      // Remove empty password when editing
      if (!values.password) {
        delete (values as any).password;
      }
      updateMutation.mutate({ id: editingUser.id, data: values });
    } else {
      createMutation.mutate(values);
    }
  };

  const handleEdit = (user: User) => {
    setEditingUser(user);
    form.setFieldsValue({
      name: user.name,
      email: user.email,
      role: user.role,
      is_admin: user.is_admin,
      hourly_rate: (user as any).hourly_rate ?? 22.5,
      tag_ids: (user as any).tags?.map((tag: any) => tag.id) || [],
    });
    setShowModal(true);
  };

  const handleDelete = (user: User) => {
    modal.confirm({
      title: t('team.deleteMember'),
      content: `${t('common.confirmDelete')}`,
      okText: t('common.delete'),
      okType: 'danger',
      onOk: () => deleteMutation.mutate(user.id),
    });
  };

  const handleResetPassword = (user: User) => {
    setResetUser(user);
    resetForm.resetFields();
    setShowResetModal(true);
  };

  const handleSendResetLink = (user: User) => {
    modal.confirm({
      title: t('team.sendResetLink'),
      content: t('team.sendResetLinkConfirm', { email: user.email }),
      okText: t('team.sendResetLink'),
      icon: <MailOutlined style={{ color: '#6366f1' }} />,
      onOk: () => sendResetLinkMutation.mutate(user.id),
    });
  };

  const columns: ColumnsType<User> = [
    {
      title: t('team.table.user'),
      key: 'user',
      render: (_, record) => (
        <Space>
          <Avatar style={{ backgroundColor: '#6366f1' }}>
            {record.name.charAt(0).toUpperCase()}
          </Avatar>
          <div>
            <Text strong>{record.name}</Text>
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {record.email}
              </Text>
            </div>
          </div>
        </Space>
      ),
    },
    {
      title: t('team.table.role'),
      key: 'role',
      width: 120,
      render: (_, record) => {
        const config = getRoleConfig(record.role);
        return (
          <Space size={4}>
            <Tag color={config.color}>{config.label}</Tag>
            {record.is_admin && record.role !== 'admin' && (
              <Tooltip title="Admin Access">
                <CrownOutlined style={{ color: '#f59e0b', fontSize: 14 }} />
              </Tooltip>
            )}
          </Space>
        );
      },
    },
    {
      title: t('team.table.adminAccess'),
      key: 'is_admin',
      width: 120,
      render: (_, record) => {
        if (record.role === 'admin') return <Text type="secondary" style={{ fontSize: 12 }}>—</Text>;
        return (
          <Switch
            size="small"
            checked={record.is_admin}
            loading={updateMutation.isPending}
            onChange={(checked) => {
              updateMutation.mutate({ id: record.id, data: { is_admin: checked } });
            }}
          />
        );
      },
    },
    {
      title: t('team.table.tags'),
      key: 'tags',
      width: 150,
      render: (_, record) => {
        const userTags = (record as any).tags || [];
        return (
          <Space size={4} wrap>
            {userTags.map((tag: any) => (
              <Tag key={tag.id} color={tag.color || 'default'} style={{ margin: 0 }}>
                {tag.name}
              </Tag>
            ))}
          </Space>
        );
      },
    },
    {
      title: t('common.status'),
      key: 'availability',
      width: 140,
      render: (_: unknown, record: User) => {
        const activeLog = availabilityLogs?.find((l: any) => l.user_id === record.id);
        if (!activeLog) {
          return (
            <Tag style={{
              background: 'rgba(34, 197, 94, 0.1)',
              color: '#16a34a',
              border: '1px solid rgba(34, 197, 94, 0.3)',
              borderRadius: 20,
              fontWeight: 500,
              fontSize: 11,
            }}>
              ✅ {t('availability.status.available')}
            </Tag>
          );
        }
        const statusStyles: Record<string, { bg: string; color: string; border: string }> = {
          sick: { bg: 'rgba(239, 68, 68, 0.12)', color: '#dc2626', border: 'rgba(239, 68, 68, 0.3)' },
          vacation: { bg: 'rgba(245, 158, 11, 0.12)', color: '#d97706', border: 'rgba(245, 158, 11, 0.3)' },
          parental: { bg: 'rgba(139, 92, 246, 0.12)', color: '#7c3aed', border: 'rgba(139, 92, 246, 0.3)' },
          remote: { bg: 'rgba(59, 130, 246, 0.12)', color: '#2563eb', border: 'rgba(59, 130, 246, 0.3)' },
          half_day: { bg: 'rgba(14, 165, 233, 0.12)', color: '#0284c7', border: 'rgba(14, 165, 233, 0.3)' },
        };
        const s = statusStyles[activeLog.status] || { bg: 'rgba(100, 116, 139, 0.12)', color: '#64748b', border: 'rgba(100, 116, 139, 0.3)' };
        const statusLabel = t(`availability.status.${activeLog.status}`, activeLog.status);
        return (
          <Tooltip title={activeLog.end_date ? `Until ${new Date(activeLog.end_date).toLocaleDateString()}` : 'No end date'}>
            <Tag style={{
              background: s.bg,
              color: s.color,
              border: `1px solid ${s.border}`,
              borderRadius: 20,
              fontWeight: 500,
              fontSize: 11,
            }}>
              {statusLabel}
            </Tag>
          </Tooltip>
        );
      },
    },
    {
      title: t('team.table.actions'),
      key: 'actions',
      width: 180,
      render: (_, record) =>
        isAdmin && (
          <Space size="small">
            <Tooltip title={t('common.edit')}>
              <Button
                type="text"
                size="small"
                icon={<EditOutlined />}
                onClick={() => handleEdit(record)}
                style={{ color: '#64748b' }}
              />
            </Tooltip>
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'set-availability',
                    label: t('availability.setStatus'),
                    icon: <MedicineBoxOutlined />,
                    onClick: () => setAvailabilityTarget(record),
                  },
                  { type: 'divider' },
                  {
                    key: 'reset-password',
                    label: t('team.resetPassword'),
                    icon: <KeyOutlined />,
                    onClick: () => handleResetPassword(record),
                  },
                  {
                    key: 'send-reset-link',
                    label: t('team.sendResetLink'),
                    icon: <MailOutlined />,
                    onClick: () => handleSendResetLink(record),
                  },
                  { type: 'divider' },
                  {
                    key: 'delete',
                    label: t('common.delete'),
                    icon: <DeleteOutlined />,
                    danger: true,
                    onClick: () => handleDelete(record),
                  },
                ],
              }}
              trigger={['click']}
            >
              <Button type="text" size="small" icon={<MoreOutlined />} style={{ color: '#64748b' }} />
            </Dropdown>
          </Space>
        ),
    },
  ];

  return (
    <div className="page-container">
      {/* Header */}
      <Row justify="space-between" align="middle" style={{ marginBottom: 24 }}>
        <Col>
          <Space>
            <TeamOutlined style={{ fontSize: 24, color: '#6366f1' }} />
            <div>
              <Title level={3} style={{ margin: 0 }}>{t('team.title')}</Title>
              <Text type="secondary">
                {t('team.subtitle')}
              </Text>
            </div>
          </Space>
        </Col>
        {isAdmin && (
          <Col>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingUser(null);
                form.resetFields();
                setShowModal(true);
              }}
            >
              {t('team.addMember')}
            </Button>
          </Col>
        )}
      </Row>

      {/* Filters */}
      <Card style={{ marginBottom: 16, borderRadius: 12 }} styles={{ body: { padding: 16 } }}>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={8}>
            <Input
              placeholder={t('team.searchPlaceholder')}
              prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              allowClear
            />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Select
              style={{ width: '100%' }}
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { label: t('team.filters.allRoles'), value: undefined },
                ...roleOptions.map(r => ({ label: t(r.labelKey), value: r.value })),
              ]}
              placeholder={t('team.filterByRole')}
              allowClear
            />
          </Col>
          {tags && tags.length > 0 && (
            <Col xs={24} sm={12} md={6}>
              <Select
                showSearch
                optionFilterProp="label"
                style={{ width: '100%' }}
                value={tagFilter || undefined}
                onChange={(value) => setTagFilter(value || undefined)}
                options={[
                  { label: t('team.filters.allTags'), value: '' },
                  ...tags.map((tag: any) => ({ label: tag.name, value: tag.slug })),
                ]}
                placeholder={t('team.filterByTag')}
                allowClear
              />
            </Col>
          )}
        </Row>
      </Card>

      {/* Table */}
      <Card style={{ borderRadius: 12 }} styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={data || []}
          rowKey="id"
          loading={isLoading}
          pagination={false}
        />
      </Card>

      {/* Create/Edit Modal */}
      <Modal
        title={editingUser ? t('team.editMember') : t('team.addMember')}
        open={showModal}
        onCancel={() => {
          setShowModal(false);
          setEditingUser(null);
          form.resetFields();
        }}
        footer={null}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          style={{ marginTop: 24 }}
        >
          <Form.Item
            name="name"
            label={t('team.form.name')}
            rules={[{ required: true, message: t('team.form.namePlaceholder') }]}
          >
            <Input prefix={<UserOutlined />} placeholder={t('team.form.namePlaceholder')} />
          </Form.Item>

          <Form.Item
            name="email"
            label={t('team.form.email')}
            rules={[
              { required: true, message: t('team.form.emailPlaceholder') },
              { type: 'email', message: t('team.form.emailPlaceholder') },
            ]}
          >
            <Input placeholder={t('team.form.emailPlaceholder')} />
          </Form.Item>

          <Form.Item
            name="password"
            label={
              <Space>
                {t('team.form.password')}
                {editingUser && (
                  <Text type="secondary" style={{ fontSize: 12, fontWeight: 'normal' }}>
                    ({t('team.form.passwordHint')})
                  </Text>
                )}
              </Space>
            }
            rules={editingUser ? passwordRules : requiredPasswordRules}
          >
            <Input.Password
              placeholder={t('team.form.passwordPlaceholder')}
              addonAfter={
                <Tooltip title={t('team.form.generatePassword')}>
                  <ThunderboltOutlined
                    style={{ cursor: 'pointer', color: '#6366f1' }}
                    onClick={() => {
                      const pwd = generatePassword();
                      form.setFieldsValue({ password: pwd });
                      message.success(`${t('team.form.passwordGenerated')}: ${pwd}`);
                    }}
                  />
                </Tooltip>
              }
            />
          </Form.Item>

          <Form.Item
            name="role"
            label={t('team.form.role')}
            rules={[{ required: true, message: t('team.form.selectRole') }]}
          >
            <Select
              options={roleOptions.map(r => ({ label: t(r.labelKey), value: r.value }))}
              placeholder={t('team.form.selectRole')}
            />
          </Form.Item>

          <Form.Item
            name="is_admin"
            label={t('team.form.adminAccess')}
            valuePropName="checked"
            tooltip={t('team.form.adminAccessHint')}
          >
            <Switch />
          </Form.Item>

          <Form.Item
            name="hourly_rate"
            label={t('team.form.hourlyRate')}
            initialValue={22.5}
            rules={[{ required: true, message: t('team.form.hourlyRatePlaceholder') }]}
          >
            <InputNumber 
              min={0} 
              max={500} 
              step={0.5}
              style={{ width: '100%' }}
              addonBefore="$"
              addonAfter="/hr"
            />
          </Form.Item>

          {tags && tags.length > 0 && (
            <Form.Item name="tag_ids" label={t('team.form.tags')}>
              <Select
                mode="multiple"
                options={tags.map((tag: any) => ({ label: tag.name, value: tag.id }))}
                optionFilterProp="label" // T4: search by tag name, not id
                placeholder={t('team.form.selectTags')}
                allowClear
              />
            </Form.Item>
          )}

          <Form.Item style={{ marginBottom: 0 }}>
            <Space style={{ float: 'right' }}>
              <Button onClick={() => setShowModal(false)}>{t('common.cancel')}</Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={createMutation.isPending || updateMutation.isPending}
              >
                {editingUser ? t('common.update') : t('common.create')}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        title={
          <Space>
            <KeyOutlined style={{ color: '#6366f1' }} />
            {t('team.resetPasswordTitle')}
          </Space>
        }
        open={showResetModal}
        onCancel={() => {
          setShowResetModal(false);
          setResetUser(null);
          resetForm.resetFields();
        }}
        footer={null}
      >
        {resetUser && (
          <Form
            form={resetForm}
            layout="vertical"
            onFinish={(values) => {
              resetPasswordMutation.mutate({
                id: resetUser.id,
                password: values.password,
              });
            }}
            style={{ marginTop: 16 }}
          >
            <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
              {t('team.resetPasswordDesc', { name: resetUser.name })}
            </Text>
            <Form.Item
              name="password"
              label={t('team.form.newPassword')}
              rules={requiredPasswordRules}
            >
              <Input.Password placeholder={t('team.form.newPasswordPlaceholder')} />
            </Form.Item>
            <Form.Item style={{ marginBottom: 0 }}>
              <Space style={{ float: 'right' }}>
                <Button onClick={() => setShowResetModal(false)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={resetPasswordMutation.isPending}
                >
                  {t('team.resetPassword')}
                </Button>
              </Space>
            </Form.Item>
          </Form>
        )}
      </Modal>

      {/* Set Availability Modal */}
      <Suspense fallback={null}>
        <SetAvailabilityModal
          open={!!availabilityTarget}
          onClose={() => setAvailabilityTarget(null)}
          targetUserId={availabilityTarget?.id}
          targetUserName={availabilityTarget?.name}
        />
      </Suspense>
    </div>
  );
}

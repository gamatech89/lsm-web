/**
 * Project Detail Page V2 - WP Umbrella Style
 * 
 * Features:
 * - Secondary sidebar navigation (like WP Umbrella)
 * - Sections for: Overview, WordPress (Plugins/Themes/Core), Backups, Security, Issues, Reports, Settings
 * - Clean header with project info
 * - Mobile responsive
 */

import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Card,
  Row,
  Col,
  Typography,
  Tag,
  Button,
  Spin,
  App,
  Empty,
  Avatar,
  Popconfirm,
  Modal,
  Switch,
  Tooltip,
} from 'antd';
import {
  ArrowLeftOutlined,
  EditOutlined,
  DeleteOutlined,
  GlobalOutlined,
  LockOutlined,
  LoginOutlined,
  LinkOutlined,
  InfoCircleOutlined,
  SyncOutlined,
  SettingOutlined,
  MenuOutlined,
  PlusOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, apiClient } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { getApiErrorMessage } from '@/lib/apiError';
import { ProjectTagsInline } from '../components/ProjectTagsInline';
import { PluginProblemTag } from '../components/PluginProblemTag';
import { getHealthStatusConfig, getSecurityStatusConfig } from '@lsm/utils';
import { useThemeStore } from '@/stores/theme';
import { useAuthStore, useIsAdmin, useCurrentUser } from '@/stores/auth';
import { useBackupsEnabled } from '@/hooks/useBackupSettings';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { ProjectSubNav } from '../components/ProjectSubNav';
import { OverviewSection } from '../components/sections/OverviewSection';
import PluginsSection from '../components/sections/PluginsSection';
import ThemesSection from '../components/sections/ThemesSection';
import CoreSection from '../components/sections/CoreSection';
import BackupsSection from '../components/sections/BackupsSection';
import SecuritySection from '../components/sections/SecuritySection';
import MalwareSection from '../components/sections/MalwareSection';
import IssuesSection from '../components/sections/IssuesSection';
import ActivitySection from '../components/sections/ActivitySection';
import SettingsSection from '../components/sections/SettingsSection';
import UptimeSection from '../components/sections/UptimeSection';
import ReportsSection from '../components/sections/ReportsSection';
import TodosSection from '../components/sections/TodosSection';
import ResourcesSection from '../components/sections/ResourcesSection';
import MaintenanceSection from '../components/sections/MaintenanceSection';
import CredentialsSection from '../components/sections/CredentialsSection';
import GdprAuditSection from '../components/sections/GdprAuditSection';
import AccessibilityAuditSection from '../components/sections/AccessibilityAuditSection';
import SiteReviewsSection from '../components/sections/SiteReviewsSection';

// Import existing tab components for reuse
import { TodoFormModal } from '../components/TodoFormModal';
import { ResourceFormModal } from '../components/ResourceFormModal';
import { TodoDetailModal } from '../components/TodoDetailModal';
import { MaintenanceReportFormModal } from '../components/MaintenanceReportFormModal';
import { WordPressManagementTab } from '../components/WordPressManagementTab';
import { SupportTicketsTab } from '../components/SupportTicketsTab';
import { projectsListPath } from '../listPath';

// Inline sections for Todos, Resources, Reports (existing functionality)
// Note: Todos, Resources, and Reports sections reuse existing components

const { Title, Paragraph } = Typography;

export function ProjectDetailPageV2() {
  const { id } = useParams<{ id: string }>();
  const projectId = parseInt(id!, 10);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { resolvedTheme } = useThemeStore();
  const isDark = resolvedTheme === 'dark';
  const currentUser = useCurrentUser();
  const isAdmin = useIsAdmin();
  const { enabled: backupsEnabled, isPending: backupsFlagPending } = useBackupsEnabled();

  // Active section from URL or default to 'overview'
  const activeSection = searchParams.get('section') || 'overview';
  const setActiveSection = (section: string) => {
    setSearchParams({ section });
  };

  // Backups tab is hidden while the feature is off (BACKUP_ENABLED=false on the API);
  // a typed/bookmarked ?section=backups is sent back to Overview once the flag is known.
  useEffect(() => {
    if (activeSection === 'backups' && backupsEnabled === false) {
      setSearchParams({ section: 'overview' }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, backupsEnabled]);

  // Modal states
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDescriptionModal, setShowDescriptionModal] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);

  // Fetch project
  const { data: project, isLoading, error } = useQuery({
    queryKey: queryKeys.projects.detail(projectId),
    queryFn: () => api.projects.get(projectId).then(r => r.data.data),
    enabled: !!projectId,
  });

  // Check LSM connection status
  const { data: lsmStatus } = useQuery({
    queryKey: queryKeys.projects.status(projectId),
    queryFn: () => api.lsm.getStatus(projectId).then(r => (r.data as any)?.data || r.data),
    enabled: !!project?.has_health_check_secret,
    staleTime: 30000,
    // This proxies out to the customer's live WordPress site (see
    // src/lib/lsm-api.ts) — opted out of the global refetch-on-focus default
    // so alt-tabbing back to this page doesn't fire a remote WP round-trip.
    refetchOnWindowFocus: false,
  });

  // Get recovery status
  const { data: recoveryStatus } = useQuery({
    queryKey: queryKeys.projects.recovery(projectId),
    queryFn: () => api.lsm.getRecoveryStatus(projectId).then(r => (r.data as any)?.data || r.data),
    enabled: !!project?.has_health_check_secret && lsmStatus?.connected,
    staleTime: 10000,
    // Remote WP round-trip (see status query above) — same opt-out.
    refetchOnWindowFocus: false,
  });

  // Fetch updates for badge counts in sidebar nav
  const { data: navUpdates } = useQuery({
    queryKey: queryKeys.projects.updates(projectId),
    queryFn: () => api.lsm.getUpdates(projectId).then(r => (r.data as any)?.data || r.data),
    enabled: !!project?.has_health_check_secret && lsmStatus?.connected,
    staleTime: 60000,
    // Remote WP round-trip (see status query above) — same opt-out.
    refetchOnWindowFocus: false,
  });

  // SSO Login
  const [ssoLoading, setSsoLoading] = useState(false);
  const handleSsoLogin = async () => {
    if (!project) return;
    setSsoLoading(true);
    try {
      const response = await api.lsm.generateLoginToken(projectId);
      // Handle both response formats: direct or nested in .data
      const responseData = response.data as any;
      const data = responseData?.data || responseData;
      if (data?.success && data?.login_url) {
        window.open(data.login_url, '_blank');
      } else {
        message.error('Failed to generate login token');
      }
    } catch (error) {
      message.error(getApiErrorMessage(error, 'WordPress login failed'));
    } finally {
      setSsoLoading(false);
    }
  };

  // Maintenance mode
  const enableMaintenanceMutation = useMutation({
    mutationFn: () => api.lsm.enableMaintenance(projectId),
    onSuccess: () => {
      message.success('Maintenance mode enabled');
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) });
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to enable maintenance mode')),
  });

  const disableMaintenanceMutation = useMutation({
    mutationFn: () => api.lsm.disableMaintenance(projectId),
    onSuccess: () => {
      message.success('Maintenance mode disabled');
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) });
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to disable maintenance mode')),
  });

  // Re-sync (health check)
  const resyncMutation = useMutation({
    mutationFn: () => apiClient.post(`/projects/${projectId}/check-health`),
    onSuccess: () => {
      message.success('Project synced successfully');
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) });
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to sync project')),
  });

  // Delete project
  const deleteMutation = useMutation({
    mutationFn: () => api.projects.delete(projectId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.all() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
      message.success('Project deleted');
      navigate(projectsListPath());
    },
    onError: (error) => message.error(getApiErrorMessage(error, 'Failed to delete project')),
  });

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 100 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (error || !project) {
    return <Empty description="Project not found" />;
  }

  // Permission checks
  const canEdit = isAdmin || (currentUser?.role === 'manager' && (project.manager_id === currentUser?.id || project.managers?.some(m => m.id === currentUser?.id)));
  const canDelete = isAdmin; // Only admins can delete
  // Developers can view the tab (they only see credentials they've been granted access to)
  const canManageCredentials = isAdmin || currentUser?.role === 'manager' || currentUser?.role === 'developer';

  const healthConfig = getHealthStatusConfig(project.health_status);
  const securityConfig = getSecurityStatusConfig(project.security_status);

  // Counts for badges
  const pendingTodosCount = project.todos?.filter((t: any) => t.status !== 'completed').length || 0;
  const resourcesCount = project.resources?.length || 0;

  const pluginUpdateCount = navUpdates?.plugins?.length || 0;
  const themeUpdateCount = navUpdates?.themes?.length || 0;
  const coreUpdateCount = navUpdates?.core ? 1 : 0;

  // Render active section content
  const renderSectionContent = () => {
    const commonProps = { project };

    switch (activeSection) {
      case 'overview':
        return (
          <OverviewSection
            project={project}
            lsmStatus={lsmStatus}
            recoveryStatus={recoveryStatus}
            onSsoLogin={handleSsoLogin}
            ssoLoading={ssoLoading}
          />
        );
      case 'uptime':
        return <UptimeSection project={project} />;
      case 'gdpr-audit':
        return <GdprAuditSection project={project} />;
      case 'accessibility-audit':
        return <AccessibilityAuditSection project={project} />;
      case 'plugins':
        return <PluginsSection {...commonProps} />;
      case 'themes':
        return <ThemesSection {...commonProps} />;
      case 'core':
        return <CoreSection {...commonProps} />;
      case 'backups':
        // Flag still loading → spinner; off → the effect above redirects to Overview.
        if (backupsFlagPending || backupsEnabled !== true) {
          return <div style={{ padding: 48, textAlign: 'center' }}><Spin /></div>;
        }
        return <BackupsSection {...commonProps} />;
      case 'security':
        return <SecuritySection {...commonProps} />;
      case 'malware':
        return <MalwareSection {...commonProps} />;
      case 'issues':
        return <IssuesSection {...commonProps} />;
      case 'activity':
        return <ActivitySection {...commonProps} />;
      case 'todos':
        return <TodosSection {...commonProps} />;
      case 'resources':
        return <ResourcesSection {...commonProps} />;
      case 'reports':
        return <ReportsSection project={project} />;
      case 'support':
        return <SupportTicketsTab project={project} />;
      case 'maintenance':
        return <MaintenanceSection {...commonProps} />;
      case 'settings':
        return <SettingsSection {...commonProps} />;
      case 'credentials':
        return <CredentialsSection {...commonProps} />;
      case 'site-reviews':
        return <SiteReviewsSection {...commonProps} />;
      default:
        return <OverviewSection {...commonProps} lsmStatus={lsmStatus} recoveryStatus={recoveryStatus} onSsoLogin={handleSsoLogin} ssoLoading={ssoLoading} />;
    }
  };

  return (
    <div 
      className="project-detail-page"
      style={{ 
        display: 'flex', 
        flexDirection: 'column',
        height: 'calc(100vh - 64px)', // Account for main header
        overflow: 'hidden',
        padding: 16,
        gap: 12,
      }}
    >
      {/* Header Bar - Single bar aligned with content width */}
      <PageHeader
        prefix={
          <>
            <Link to={projectsListPath()}>
              <Button icon={<ArrowLeftOutlined />} type="text" size="small" />
            </Link>
            <Avatar
              shape="square"
              size={32}
              style={{
                background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                borderRadius: 6,
              }}
            >
              {project.name.charAt(0).toUpperCase()}
            </Avatar>
          </>
        }
        title={project.name}
        subtitle={project.url ? project.url.replace(/^https?:\/\//, '') : undefined}
        tags={
          <>
            <Tag bordered={false} color={healthConfig.color} style={{ margin: 0 }}>
              {healthConfig.label}
            </Tag>
            <PluginProblemTag project={project} />
            {project.security_status !== 'secure' && (
              <Tag bordered={false} color={securityConfig.color} style={{ margin: 0 }}>
                <LockOutlined /> {securityConfig.label}
              </Tag>
            )}
            <ProjectTagsInline projectId={project.id} tags={project.tags} canEdit={!!canEdit} />
          </>
        }
        primaryAction={
          <Button
            icon={<SyncOutlined spin={resyncMutation.isPending} />}
            size="small"
            onClick={() => resyncMutation.mutate()}
            loading={resyncMutation.isPending}
          >
            Re-sync
          </Button>
        }
        actions={
          <>
            {project.url && (
              <Button icon={<GlobalOutlined />} href={project.url} target="_blank" size="small">
                Visit site
              </Button>
            )}
            {lsmStatus?.connected ? (
              <Button type="primary" icon={<LoginOutlined />} onClick={handleSsoLogin} loading={ssoLoading} size="small">
                Admin
              </Button>
            ) : lsmStatus?.configured ? (
              // Say why instead of hiding the button (e.g. the host blocks LSM).
              <Tooltip title={lsmStatus.message || 'LSM cannot reach the plugin on this site'}>
                <Button type="primary" icon={<LoginOutlined />} size="small" disabled>
                  Admin
                </Button>
              </Tooltip>
            ) : null}
            {canEdit && (
              <Button icon={<EditOutlined />} onClick={() => setShowEditModal(true)} size="small">
                Edit
              </Button>
            )}
            {canDelete && (
              <Popconfirm
                title="Delete project?"
                description="This action cannot be undone. All associated data will be deleted."
                onConfirm={() => deleteMutation.mutate()}
                okText="Yes, delete"
                cancelText="Cancel"
                okButtonProps={{ danger: true }}
              >
                <Button icon={<DeleteOutlined />} danger size="small">
                  Delete
                </Button>
              </Popconfirm>
            )}
          </>
        }
      />

      {/* Main Content Area - Fills remaining height */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', gap: 16 }}>
        {/* Sub-Navigation Sidebar */}
        <div
          className="project-sidebar-card"
          style={{
            width: 240,
            flexShrink: 0,
            borderRadius: 12,
            background: isDark ? '#1e293b' : '#fff',
            border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
            overflowY: 'auto',
            display: window.innerWidth < 992 ? 'none' : 'block',
          }}
        >
          <ProjectSubNav
            project={project}
            activeSection={activeSection}
            onSectionChange={setActiveSection}
            counts={{
              todos: pendingTodosCount,
              resources: resourcesCount,
              plugins: pluginUpdateCount,
              themes: themeUpdateCount,
              core: coreUpdateCount,
            }}
            hasLsmConnection={!!project.has_health_check_secret && lsmStatus?.connected}
            canManageCredentials={canManageCredentials}
          />
        </div>

        {/* Main Content */}
        <div
          style={{
            flex: 1,
            borderRadius: 12,
            background: isDark ? '#1e293b' : '#fff',
            border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
            overflowY: 'auto',
            padding: 24,
          }}
          className="project-content-area"
        >
          {renderSectionContent()}
        </div>
      </div>

      {/* Mobile Nav Toggle - Fixed at bottom */}
      <div 
        style={{ 
          display: window.innerWidth >= 992 ? 'none' : 'block',
          padding: '0 16px 16px',
        }}
      >
        <Button
          block
          icon={<MenuOutlined />}
          onClick={() => setShowMobileNav(true)}
          style={{
            background: isDark ? '#1e293b' : '#fff',
            border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
          }}
        >
          {activeSection.charAt(0).toUpperCase() + activeSection.slice(1)} ▼
        </Button>
      </div>

      {/* Modals */}
      <ProjectFormModal open={showEditModal} onClose={() => setShowEditModal(false)} project={project} />

      {/* Notes Modal */}
      <Modal
        title="Project Notes"
        open={showDescriptionModal}
        onCancel={() => setShowDescriptionModal(false)}
        footer={null}
        width={500}
      >
        <Paragraph style={{ whiteSpace: 'pre-wrap' }}>
          {project.notes || 'No notes for this project.'}
        </Paragraph>
      </Modal>

      {/* Mobile Navigation Drawer */}
      <Modal
        title="Navigation"
        open={showMobileNav}
        onCancel={() => setShowMobileNav(false)}
        footer={null}
        width={300}
      >
        <ProjectSubNav
          project={project}
          activeSection={activeSection}
          onSectionChange={(section) => {
            setActiveSection(section);
            setShowMobileNav(false);
          }}
          counts={{
            todos: pendingTodosCount,
            resources: resourcesCount,
            plugins: pluginUpdateCount,
            themes: themeUpdateCount,
            core: coreUpdateCount,
          }}
          hasLsmConnection={!!project.has_health_check_secret && lsmStatus?.connected}
        />
      </Modal>
    </div>
  );
}

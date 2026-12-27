import { useEffect, useState } from 'react';
import SchedulingLayout from '../../components/scheduling/SchedulingLayout';
import {
  AdminSemesterSettings,
  AdminEscalations,
} from '../../modules/notifications/Module4App';
import {
  AdminAnalytics,
  AdminProgramSetup,
} from './AdminPortalViews';

const ADMIN_PAGES = {
  '#admin-escalations': {
    key: 'escalations',
    activePage: 'Escalations',
    title: 'Escalations',
    description: 'Review consultation cases and check the status of escalation notices.',
  },
  '#admin-users': {
    key: 'users',
    activePage: 'Program setup',
    title: 'Program setup',
    description: 'Manage mentor assignments and monitor student and advisor activity.',
  },
  '#admin-analytics': {
    key: 'analytics',
    activePage: 'Analytics',
    title: 'Program analytics',
    description: 'Review school-wide consultation activity and recent student feedback.',
  },
  '#admin-settings': {
    key: 'settings',
    activePage: 'Settings',
    title: 'Semester settings',
    description: 'Set semester dates, consultation requirements and reminder deadlines.',
  },
};

const ADMIN_NAVIGATION = [
  { label: 'Settings', href: '#admin-settings' },
  { label: 'Program setup', href: '#admin-users' },
  { label: 'Analytics', href: '#admin-analytics' },
  { label: 'Escalations', href: '#admin-escalations' },
];

function getAdminPageKey() {
  return ADMIN_PAGES[window.location.hash]?.key || 'settings';
}

export default function AdminPortal({ user }) {
  const [page, setPage] = useState(getAdminPageKey);

  useEffect(() => {
    function handleHashChange() {
      setPage(getAdminPageKey());
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const currentMeta =
    Object.values(ADMIN_PAGES).find((item) => item.key === page) ||
    ADMIN_PAGES['#admin-settings'];

  return (
    <SchedulingLayout
      role="admin"
      userName={user.name}
      activePage={currentMeta.activePage}
      title={currentMeta.title}
      description={currentMeta.description}
      navigation={ADMIN_NAVIGATION}
    >
      {page === 'users' && <AdminProgramSetup />}
      {page === 'analytics' && <AdminAnalytics />}
      {page === 'escalations' && (
        <div className="m4-embedded">
          <AdminEscalations />
        </div>
      )}
      {page === 'settings' && (
        <div className="m4-embedded">
          <AdminSemesterSettings />
        </div>
      )}
    </SchedulingLayout>
  );
}

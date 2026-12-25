import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell } from 'lucide-react';
import { formatFriendlyRelative } from './notificationHelpers';

export default function NotificationBell({
  alerts = [],
  open,
  onOpenChange,
  onSelectAlert,
}) {
  const [pos, setPos] = useState({ top: 72, right: 24 });
  const [portalHost, setPortalHost] = useState(null);
  const triggerWrapRef = useRef(null);
  const dropdownRef = useRef(null);

  function computePosition(rect) {
    const top = Math.round(rect.bottom + 10);
    const maxHeight = Math.max(240, Math.round(window.innerHeight - top - 16));
    if (window.innerWidth <= 640) {
      return { top, left: 12, right: 12, width: 'auto', maxHeight };
    }
    return {
      top,
      right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      maxHeight,
    };
  }

  useEffect(() => {
    const host = triggerWrapRef.current?.closest('.campus');
    if (host) setPortalHost(host);
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const rect = triggerWrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPos(computePosition(rect));
    }

    function onPointerDown(event) {
      const insideTrigger = triggerWrapRef.current?.contains(event.target);
      const insideDropdown = dropdownRef.current?.contains(event.target);
      if (!insideTrigger && !insideDropdown) {
        onOpenChange(false);
      }
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') onOpenChange(false);
    }

    window.addEventListener('resize', updatePosition);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  function handleToggle() {
    if (!open) {
      const wrap = triggerWrapRef.current;
      const host = wrap?.closest('.campus');
      if (host) setPortalHost(host);
      const rect = wrap?.getBoundingClientRect();
      if (rect) {
        setPos(computePosition(rect));
      }
    }
    onOpenChange(!open);
  }

  const unreadAlerts = alerts.filter((a) => !a.is_read);
  const latestUnread = unreadAlerts.slice(0, 5);
  const hasUnread = unreadAlerts.length > 0;

  const dropdown = open && (
    <div
      ref={dropdownRef}
      className="bell-dropdown"
      role="menu"
      aria-label="Unread notifications"
      style={pos}
    >
      <div className="bell-dropdown-head">
        <strong>Unread notifications</strong>
        <span>
          {unreadAlerts.length === 0
            ? 'All caught up'
            : unreadAlerts.length > 5
              ? `Latest 5 of ${unreadAlerts.length}`
              : `${unreadAlerts.length} unread`}
        </span>
      </div>
      {latestUnread.length === 0 ? (
        <div className="bell-dropdown-empty">No unread notifications.</div>
      ) : (
        <div className="bell-dropdown-list">
          {latestUnread.map((item) => (
            <button
              type="button"
              key={item.id}
              role="menuitem"
              className="bell-dropdown-item is-unread"
              onClick={() => onSelectAlert(item)}
            >
              <span
                className="bell-item-dot"
                aria-hidden="true"
              />
              <span className="bell-item-text">
                <span className="bell-item-subject">{item.title}</span>
                <small>{formatFriendlyRelative(item.created_at)}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      <a
        href="#notifications"
        className="bell-dropdown-footer"
        onClick={() => onOpenChange(false)}
      >
        View all notifications
      </a>
    </div>
  );

  return (
    <div className="bell-menu-wrap" ref={triggerWrapRef}>
      <button
        type="button"
        className={'inbox-link bell-trigger' + (open ? ' open' : '')}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={hasUnread ? 'Notifications, unread messages' : 'Notifications'}
        title="Notifications"
        onClick={handleToggle}
      >
        <span className={hasUnread ? 'bell' : undefined}>
          <Bell size={19} />
        </span>
      </button>
      {portalHost && dropdown ? createPortal(dropdown, portalHost) : null}
    </div>
  );
}

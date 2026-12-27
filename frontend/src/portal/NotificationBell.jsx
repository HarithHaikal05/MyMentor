import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bell,
  CalendarDays,
  Check,
  Clock,
  Megaphone,
  MessageSquare,
  X,
} from 'lucide-react';
import { formatFriendlyRelative, getAlertMeta } from './notificationHelpers';

function iconForAlert(type) {
  switch (type) {
    case 'APPOINTMENT_BOOKED':
    case 'SLOT_AVAILABLE':
    case 'APPOINTMENT_STATUS':
    case 'APPOINTMENT_CANCELLED':
      return CalendarDays;
    case 'NON_COMPLIANCE':
    case 'ESCALATION_NOTICE':
      return AlertCircle;
    case 'REFLECTION_SUBMITTED':
    case 'SUMMARY_PENDING':
      return MessageSquare;
    case 'ANNOUNCEMENT':
      return Megaphone;
    case 'MEETING_24H':
      return Clock;
    default:
      return Bell;
  }
}

export default function NotificationBell({
  alerts = [],
  open,
  onOpenChange,
  onSelectAlert,
  onMarkAllRead,
}) {
  const [pos, setPos] = useState({ top: 72, right: 24 });
  const [portalHost, setPortalHost] = useState(null);
  const triggerWrapRef = useRef(null);
  const dropdownRef = useRef(null);

  function computePosition(rect) {
    const top = Math.round(rect.bottom + 10);
    const maxHeight = Math.max(260, Math.round(window.innerHeight - top - 16));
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
      className="bell-dropdown bell-dropdown-rich"
      role="menu"
      aria-label="Unread notifications"
      style={pos}
    >
      <div className="bell-dropdown-head">
        <div className="bell-head-left">
          <strong>Unread notifications</strong>
          <span className={'bell-head-badge' + (hasUnread ? ' has-unread' : '')}>
            {unreadAlerts.length === 0
              ? 'All caught up'
              : unreadAlerts.length > 5
                ? `5 of ${unreadAlerts.length}`
                : `${unreadAlerts.length} unread`}
          </span>
        </div>
        <button
          type="button"
          className="bell-head-close"
          aria-label="Close notifications"
          onClick={() => onOpenChange(false)}
        >
          <X size={16} />
        </button>
      </div>

      {latestUnread.length === 0 ? (
        <div className="bell-dropdown-empty">
          You&apos;re all caught up — no unread notifications.
        </div>
      ) : (
        <div className="bell-card-list">
          {latestUnread.map((item) => {
            const meta = getAlertMeta(item.notification_type, {
              lecturer: item.recipient_role === 'LECTURER',
            });
            const Icon = iconForAlert(item.notification_type);
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="bell-card-item bell-card-clean"
                onClick={() => onSelectAlert(item)}
              >
                <span className={'bell-card-icon tone-' + meta.tone} aria-hidden="true">
                  <Icon size={17} />
                </span>
                <span className="bell-card-body">
                  <span className="bell-item-subject">{item.title}</span>
                  <small className="bell-card-meta">
                    {meta.shortLabel} · {formatFriendlyRelative(item.created_at)}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="bell-dropdown-footer-bar">
        {hasUnread && onMarkAllRead ? (
          <button
            type="button"
            className="bell-footer-mark-all"
            onClick={() => onMarkAllRead()}
          >
            <Check size={14} />
            <span>Mark all read</span>
          </button>
        ) : (
          <span />
        )}
        <a
          href="#notifications"
          className="action bell-footer-view-all"
          onClick={() => onOpenChange(false)}
        >
          View all notifications
        </a>
      </div>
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

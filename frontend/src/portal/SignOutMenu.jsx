import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LogOut } from 'lucide-react';

export default function SignOutMenu({
  open,
  onOpenChange,
  onConfirm,
  loggingOut = false,
}) {
  const [pos, setPos] = useState({ top: 72, right: 24, arrowRight: 14 });
  const [portalHost, setPortalHost] = useState(null);
  const triggerWrapRef = useRef(null);
  const dropdownRef = useRef(null);

  function computePosition(rect) {
    const top = Math.round(rect.bottom + 12);
    const triggerCenterFromRight = window.innerWidth - (rect.left + rect.width / 2);

    if (window.innerWidth <= 640) {
      const right = 12;
      const arrowRight = Math.max(16, Math.round(triggerCenterFromRight - right - 6));
      return { top, left: 12, right, width: 'auto', arrowRight };
    }

    const right = Math.max(12, Math.round(window.innerWidth - rect.right));
    const arrowRight = Math.max(14, Math.round(triggerCenterFromRight - right - 6));
    return { top, right, arrowRight };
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
      if (!insideTrigger && !insideDropdown && !loggingOut) {
        onOpenChange(false);
      }
    }

    function onKeyDown(event) {
      if (event.key === 'Escape' && !loggingOut) onOpenChange(false);
    }

    window.addEventListener('resize', updatePosition);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, loggingOut, onOpenChange]);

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

  const { arrowRight, ...boxStyle } = pos;

  const dropdown = open && (
    <div
      ref={dropdownRef}
      className="bell-dropdown signout-dropdown"
      role="dialog"
      aria-modal="false"
      aria-labelledby="signout-popover-title"
      style={{ ...boxStyle, '--signout-arrow-right': `${arrowRight}px` }}
    >
      <span className="signout-dropdown-arrow" aria-hidden="true" />
      <div className="signout-dropdown-inner">
        <div className="signout-dropdown-body">
          <strong id="signout-popover-title">Sign out of MyMentor?</strong>
          <p>Are you sure you want to sign out of your account?</p>
        </div>
        <div className="signout-dropdown-actions">
          <button
            type="button"
            className="btn pale signout-btn"
            onClick={() => onOpenChange(false)}
            disabled={loggingOut}
          >
            No
          </button>
          <button
            type="button"
            className="btn signout-btn"
            onClick={onConfirm}
            disabled={loggingOut}
          >
            {loggingOut ? 'Signing out…' : 'Yes'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="bell-menu-wrap" ref={triggerWrapRef}>
      <button
        type="button"
        className={'exit-btn' + (open ? ' open' : '')}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Sign out"
        title="Sign out"
        onClick={handleToggle}
      >
        <LogOut size={19} />
      </button>
      {portalHost && dropdown ? createPortal(dropdown, portalHost) : null}
    </div>
  );
}

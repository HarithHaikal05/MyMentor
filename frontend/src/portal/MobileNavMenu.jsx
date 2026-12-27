import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Menu, X } from 'lucide-react';

export default function MobileNavMenu({
  items,
  activePage,
  userName,
  lecturer,
  open,
  onOpenChange,
}) {
  const [topOffset, setTopOffset] = useState(68);
  const [portalHost, setPortalHost] = useState(null);
  const triggerRef = useRef(null);
  const drawerRef = useRef(null);

  useEffect(() => {
    const host = triggerRef.current?.closest('.campus');
    if (host) setPortalHost(host);
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const isTouch = window.matchMedia('(hover: none)').matches;
      const threshold = lecturer ? 1080 : 990;
      if (!isTouch && window.innerWidth > threshold) {
        onOpenChange(false);
        return;
      }
      const header = triggerRef.current?.closest('header');
      const rect = header?.getBoundingClientRect();
      if (rect) {
        setTopOffset(Math.round(rect.bottom + 8));
      }
    }

    function onPointerDown(event) {
      const insideTrigger = triggerRef.current?.contains(event.target);
      const insideDrawer = drawerRef.current?.contains(event.target);
      if (!insideTrigger && !insideDrawer) {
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
  }, [open, lecturer, onOpenChange]);

  function handleToggle() {
    if (!open) {
      const btn = triggerRef.current;
      const host = btn?.closest('.campus');
      if (host) setPortalHost(host);
      const header = btn?.closest('header');
      const rect = header?.getBoundingClientRect();
      if (rect) {
        setTopOffset(Math.round(rect.bottom + 8));
      }
    }
    onOpenChange(!open);
  }

  const drawer = open && (
    <nav
      ref={drawerRef}
      className="mobile-nav-drawer"
      aria-label="Mobile navigation"
      style={{ top: topOffset }}
    >
      <div className="mobile-nav-drawer-head">
        <strong>{userName}</strong>
        {lecturer && <span className="role-badge-lecturer">Lecturer</span>}
      </div>
      <div className="mobile-nav-drawer-list">
        {items.map(([route, label, Icon]) => {
          const active = activePage === route;
          return (
            <a
              key={route}
              href={'#' + route}
              className={'mobile-nav-link' + (active ? ' active' : '')}
              aria-current={active ? 'page' : undefined}
              onClick={() => onOpenChange(false)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={'mobile-menu-trigger' + (open ? ' open' : '')}
        aria-expanded={open}
        aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        title={open ? 'Close menu' : 'Menu'}
        onClick={handleToggle}
      >
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      {portalHost && drawer ? createPortal(drawer, portalHost) : null}
    </>
  );
}

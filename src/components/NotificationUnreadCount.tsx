
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';
import '../styles/NotificationUnreadCount.css';

export default function NotificationUnreadCount() {
  const [unread, setUnread] = useState(0);
  const location = useLocation();

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      try {
        const response = await apiFetch(
          '/api/student/notifications/unread-count'
        );

        if (!response.ok) return;

        const result = await response.json();

        if (active) {
          setUnread(Number(result.unread) || 0);
        }
      } catch {
        // Keep the previous count during temporary errors.
      }
    };

    void refresh();

    const interval = window.setInterval(() => {
      void refresh();
    }, 15000);

    const onVisible = () => {
      if (!document.hidden) void refresh();
    };

    const onNotificationsChanged = () => {
      void refresh();
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(
      'studylink:notifications-changed',
      onNotificationsChanged
    );

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(
        'studylink:notifications-changed',
        onNotificationsChanged
      );
    };
  }, [location.pathname]);

  if (unread <= 0) return null;

  return (
    <span
      className="notification-unread-badge"
      aria-label={`${unread} unread notifications`}
      title={`${unread} unread notifications`}
    >
      {unread > 99 ? '99+' : unread}
    </span>
  );
}

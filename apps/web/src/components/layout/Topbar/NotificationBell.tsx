// =============================================================================
// NotificationBell
//
// Bell icon in the Topbar with:
//   • Red badge showing unread count
//   • Click → dropdown listing latest 10 notifications
//   • Click notification → mark as read
//   • Click-outside → close dropdown
//   • Empty state when there are no notifications
// =============================================================================

import { useRef, useState, useEffect } from 'react'
import { Bell }          from 'lucide-react'
import { useNavigate }   from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useNotifications, useMarkNotificationRead } from '@/features/notifications/hooks/useNotifications'
import type { Notification } from '@/types/domain.types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins  = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days  = Math.floor(diff / 86_400_000)
  if (mins  <  1) return 'Just now'
  if (mins  < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  return `${days}d ago`
}

// ── NotificationItem ──────────────────────────────────────────────────────────

function NotificationItem({
  notification,
  onClick,
}: {
  notification: Notification
  onClick:      (n: Notification) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onClick(notification)}
      className={`w-full text-left px-4 py-3 transition-colors hover:bg-gray-50 border-b border-gray-100 last:border-0 ${
        notification.isRead ? 'opacity-70' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          {/* Unread dot */}
          {!notification.isRead && (
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
          )}
          {notification.isRead && (
            <span className="mt-1.5 h-2 w-2 shrink-0" /> /* spacer */
          )}
          <div className="min-w-0">
            <p className={`text-sm leading-snug ${notification.isRead ? 'font-normal text-gray-600' : 'font-semibold text-gray-800'}`}>
              {notification.title}
            </p>
            <p className="mt-0.5 text-xs text-gray-500 leading-snug">
              {notification.message}
            </p>
          </div>
        </div>
        <span className="shrink-0 text-xs text-gray-400 mt-0.5">
          {timeAgo(notification.createdAt)}
        </span>
      </div>
    </button>
  )
}

// ── NotificationBell ──────────────────────────────────────────────────────────

export function NotificationBell() {
  const [open, setOpen]      = useState(false)
  const containerRef         = useRef<HTMLDivElement>(null)
  const navigate             = useNavigate()
  const { t }                = useTranslation()

  const { data: notifications = [] } = useNotifications()
  const { mutate: markRead }         = useMarkNotificationRead()

  const unreadCount  = notifications.filter((n) => !n.isRead).length
  const displayList  = notifications.slice(0, 10)

  function handleNotificationClick(n: Notification) {
    // Always mark as read (fire-and-forget — don't await)
    if (!n.isRead) markRead(n.id)

    // Navigate to the complaint for any notification that carries a complaintId
    // (ASSIGNMENT, NEW_COMPLAINT, COMPLAINT_RESOLVED, FOLLOW_UP_REQUIRED, …)
    if (n.complaintId) {
      navigate(`/complaints/${n.complaintId}`)
    }

    setOpen(false)
  }

  // Close on click outside
  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      {/* Bell button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-full p-1.5 hover:bg-gray-100 transition-colors"
        aria-label="Notifications"
      >
        <Bell size={18} className="text-gray-500" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-80 rounded-xl border border-gray-200 bg-white shadow-lg overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50">
            <h3 className="text-sm font-semibold text-gray-700">{t('notifications.title')}</h3>
            {unreadCount > 0 && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-600">
                {t('notifications.new', { count: unreadCount })}
              </span>
            )}
          </div>

          {/* List */}
          <div className="max-h-80 overflow-y-auto">
            {displayList.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Bell size={24} className="text-gray-300 mb-2" />
                <p className="text-sm text-gray-400">{t('notifications.empty')}</p>
              </div>
            ) : (
              displayList.map((n) => (
                <NotificationItem
                  key={n.id}
                  notification={n}
                  onClick={handleNotificationClick}
                />
              ))
            )}
          </div>

          {/* Footer hint when list is capped */}
          {notifications.length > 10 && (
            <div className="border-t border-gray-100 px-4 py-2 text-center">
              <p className="text-xs text-gray-400">
                {t('notifications.showing', { shown: 10, total: notifications.length })}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

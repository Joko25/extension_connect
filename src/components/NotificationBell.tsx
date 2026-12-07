import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, CheckCheck, Loader2 } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { id as idLocale } from 'date-fns/locale'
import {
  useNotifications,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  useWebPushSubscription,
} from '@/hooks/useNotifications'
import { toast } from '@/hooks/useToast'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export default function NotificationBell() {
  const navigate = useNavigate()
  const { data: notifications = [] } = useNotifications()
  const markRead = useMarkNotificationRead()
  const markAllRead = useMarkAllNotificationsRead()
  const push = useWebPushSubscription()

  const unreadCount = notifications.filter((n) => !n.is_read).length

  async function handleEnablePush() {
    const res = await push.subscribe()
    toast({
      title: res.ok ? 'Push Notifikasi Aktif' : 'Info Push Notifikasi',
      description: res.message,
      variant: res.ok ? 'default' : 'destructive',
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          aria-label="Notifikasi"
          title="Notifikasi"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-80 sm:w-96 p-0 bg-white border-slate-200 shadow-xl rounded-xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-slate-900">Notifikasi</p>
            <p className="text-[11px] text-slate-500">
              {unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua sudah dibaca'}
            </p>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Tandai dibaca
            </button>
          )}
        </div>

        {/* Banner aktifkan Web Push */}
        {push.supported && !push.isSubscribed && (
          <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 text-blue-600 shrink-0" />
              <p className="text-xs text-blue-900 leading-tight">
                Aktifkan push notif agar info muncul di layar HP
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={push.loading}
              onClick={handleEnablePush}
              className="h-7 px-2.5 text-xs bg-blue-600 hover:bg-blue-500 text-white shrink-0"
            >
              {push.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Aktifkan'}
            </Button>
          </div>
        )}

        {/* Daftar Notifikasi */}
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              Belum ada notifikasi
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.is_read) markRead.mutate(n.id)
                  navigate(n.url || '/')
                }}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-2.5 ${
                  !n.is_read ? 'bg-blue-50/40' : ''
                }`}
              >
                <span
                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                    !n.is_read ? 'bg-blue-600' : 'bg-transparent'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-xs ${!n.is_read ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                    {n.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</p>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {formatDistanceToNow(new Date(n.created_at), { addSuffix: true, locale: idLocale })}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

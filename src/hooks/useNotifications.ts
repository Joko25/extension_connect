import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

export interface AppNotification {
  id: string
  perumahan_id: string
  recipient_profile_id: string
  title: string
  body: string
  url: string
  type: string
  is_read: boolean
  created_at: string
}

export interface SendNotificationPayload {
  title: string
  body: string
  url?: string
  type?: string
  roles?: string[]
  profileIds?: string[]
  allWarga?: boolean
}

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (profileId: string) => [...notificationKeys.all, 'list', profileId] as const,
}

/**
 * Kirim notifikasi In-App (Realtime Bell via RPC) + Web Push (via Edge Function `send-push`).
 * Fire-and-forget aman: tidak menggagalkan aksi utama jika push belum dikonfigurasi.
 */
export async function sendNotification(payload: SendNotificationPayload): Promise<void> {
  try {
    // 1. In-app notification via RPC (langsung muncul di ikon lonceng & realtime)
    await supabase.rpc('dispatch_in_app_notification', {
      p_title: payload.title,
      p_body: payload.body,
      p_url: payload.url ?? '/',
      p_type: payload.type ?? 'info',
      p_roles: payload.roles ?? null,
      p_profile_ids: payload.profileIds ?? null,
      p_all_warga: payload.allWarga ?? false,
    })

    // 2. Web Push via Edge Function (jika di-deploy & VAPID keys aktif)
    const { data: { session } } = await supabase.auth.getSession()
    const token = session?.access_token
    if (token) {
      await supabase.functions.invoke('send-push', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: payload,
      })
    }
  } catch {
    // Abaikan error notifikasi agar tidak mengganggu transaksi utama
  }
}

export function useNotifications() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const profileId = profile?.id ?? ''

  // Subscribe Supabase Realtime agar badge lonceng langsung bertambah tanpa refresh
  useEffect(() => {
    if (!profileId) return
    const channel = supabase
      .channel(`notif:${profileId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_profile_id=eq.${profileId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: notificationKeys.list(profileId) })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [profileId, qc])

  return useQuery({
    queryKey: notificationKeys.list(profileId),
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_profile_id', profileId)
        .order('created_at', { ascending: false })
        .limit(25)

      if (error) return []
      return (data ?? []) as AppNotification[]
    },
    enabled: !!profileId,
    staleTime: 1000 * 15,
  })
}

export function useMarkNotificationRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (notificationId: string) => {
      await supabase.from('notifications').update({ is_read: true }).eq('id', notificationId)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.all })
    },
  })
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient()
  const { profile } = useAuth()
  return useMutation({
    mutationFn: async () => {
      if (!profile?.id) return
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('recipient_profile_id', profile.id)
        .eq('is_read', false)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.all })
    },
  })
}

// ─── Web Push Registration Helper ────────────────────────────────────────────

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export function useWebPushSubscription() {
  const { profile } = useAuth()
  const [supported] = useState(
    () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window
  )
  const [permission, setPermission] = useState<NotificationPermission>(
    () => (typeof Notification !== 'undefined' ? Notification.permission : 'default')
  )
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [loading, setLoading] = useState(false)

  const rawVapidKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? ''
  const vapidPublicKey = rawVapidKey.trim().replace(/^["']|["']$/g, '') || undefined

  useEffect(() => {
    if (!supported) return
    navigator.serviceWorker.getRegistration('/sw.js').then(async (reg) => {
      if (!reg) return
      const sub = await reg.pushManager.getSubscription()
      setIsSubscribed(!!sub)
    })
  }, [supported])

  async function subscribe(): Promise<{ ok: boolean; message: string }> {
    if (!supported) {
      return { ok: false, message: 'Browser ini belum mendukung Web Push Notification.' }
    }
    if (!profile?.id) {
      return { ok: false, message: 'Silakan login terlebih dahulu.' }
    }
    if (!vapidPublicKey) {
      return {
        ok: false,
        message: 'VITE_VAPID_PUBLIC_KEY belum diset di environment variable (notifikasi lonceng in-app tetap aktif).',
      }
    }

    setLoading(true)
    try {
      const perm = await Notification.requestPermission()
      setPermission(perm)
      if (perm !== 'granted') {
        return { ok: false, message: 'Izin notifikasi ditolak di browser Anda.' }
      }

      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready

      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        })
      }

      const json = sub.toJSON()
      const p256dh = json.keys?.p256dh ?? ''
      const auth = json.keys?.auth ?? ''

      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          profile_id: profile.id,
          endpoint: sub.endpoint,
          p256dh,
          auth,
          user_agent: navigator.userAgent.slice(0, 200),
        },
        { onConflict: 'profile_id,endpoint' }
      )
      if (error) throw new Error(error.message)

      setIsSubscribed(true)
      return { ok: true, message: 'Push notifikasi berhasil diaktifkan di perangkat ini!' }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan push notifikasi'
      const hint = msg.toLowerCase().includes('push service error')
        ? 'Push service diblokir browser. Pastikan tidak di mode Incognito, atau jika memakai Brave aktifkan "Use Google services for push messaging" di brave://settings/privacy.'
        : msg
      return {
        ok: false,
        message: hint,
      }
    } finally {
      setLoading(false)
    }
  }

  return { supported, permission, isSubscribed, loading, subscribe, hasVapidKey: !!vapidPublicKey }
}

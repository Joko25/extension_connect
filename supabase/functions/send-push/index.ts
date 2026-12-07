// ============================================================
// Edge Function: send-push
// Mengirim Web Push Notification ke perangkat terdaftar pada
// perumahan yang sama (multi-tenant safe).
//
// Secrets yang perlu diset di Supabase Dashboard → Edge Functions:
//   VAPID_PUBLIC_KEY  = <public key dari `npx web-push generate-vapid-keys`>
//   VAPID_PRIVATE_KEY = <private key>
//   VAPID_SUBJECT     = mailto:admin@domain-anda.com
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js'
import webpush from 'npm:web-push@3.6.7'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method tidak diizinkan' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@terang.app'

    if (!supabaseUrl || !serviceKey) {
      return new Response(JSON.stringify({ error: 'Konfigurasi Supabase belum lengkap' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Tidak terautentikasi' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    })

    const { data: userRes } = await admin.auth.getUser(authHeader.replace('Bearer ', ''))
    if (!userRes?.user) {
      return new Response(JSON.stringify({ error: 'Token tidak valid' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: senderProfile } = await admin
      .from('profiles')
      .select('id, perumahan_id, status_warga')
      .eq('user_id', userRes.user.id)
      .maybeSingle()

    if (!senderProfile || senderProfile.status_warga !== 'aktif') {
      return new Response(JSON.stringify({ error: 'Pengguna tidak aktif' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()
    const title = String(body.title ?? 'Terang').trim()
    const message = String(body.body ?? '').trim()
    const url = String(body.url ?? '/').trim() || '/'
    const roles: string[] | undefined = Array.isArray(body.roles) ? body.roles : undefined
    const profileIds: string[] | undefined = Array.isArray(body.profileIds) ? body.profileIds : undefined
    const allWarga = Boolean(body.allWarga)

    if (!vapidPublic || !vapidPrivate) {
      return new Response(
        JSON.stringify({ sent: 0, skipped: true, reason: 'VAPID keys belum diset di Supabase Secrets' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cari target profile IDs di perumahan yang sama
    let targetQuery = admin
      .from('profiles')
      .select('id')
      .eq('perumahan_id', senderProfile.perumahan_id)
      .eq('status_warga', 'aktif')
      .neq('id', senderProfile.id)

    if (!allWarga) {
      if (profileIds && profileIds.length > 0 && roles && roles.length > 0) {
        targetQuery = targetQuery.or(`id.in.(${profileIds.join(',')}),role.in.(${roles.join(',')})`)
      } else if (profileIds && profileIds.length > 0) {
        targetQuery = targetQuery.in('id', profileIds)
      } else if (roles && roles.length > 0) {
        targetQuery = targetQuery.in('role', roles)
      } else {
        return new Response(JSON.stringify({ sent: 0 }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    const { data: targets } = await targetQuery
    const targetIds = (targets ?? []).map((t) => t.id)
    if (targetIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0 }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .in('profile_id', targetIds)

    if (!subs || subs.length === 0) {
      return new Response(JSON.stringify({ sent: 0 }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)
    const payloadStr = JSON.stringify({ title, body: message, url })

    let sent = 0
    const expiredIds: string[] = []

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: s.endpoint,
              keys: { p256dh: s.p256dh, auth: s.auth },
            },
            payloadStr
          )
          sent++
        } catch (err: any) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            expiredIds.push(s.id)
          }
        }
      })
    )

    if (expiredIds.length > 0) {
      await admin.from('push_subscriptions').delete().in('id', expiredIds)
    }

    return new Response(JSON.stringify({ sent, cleaned: expiredIds.length }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

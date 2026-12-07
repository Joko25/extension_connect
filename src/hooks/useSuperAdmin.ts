import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { StatusLangganan } from '@/types/database.types'

export interface TenantSummary {
  id: string
  slug: string
  nama: string
  alamat: string | null
  kode_undangan: string
  status_langganan: StatusLangganan
  created_at: string
  total_warga: number
  total_rumah: number
  ketua_rt_nama: string | null
}

export interface TenantUserRow {
  id: string
  nama_lengkap: string
  no_hp: string
  role: string
  status_warga: string
  created_at: string
}

export interface BlokRangeInput {
  blok: string
  dari: number
  sampai: number
}

export const superAdminKeys = {
  all: ['super-admin'] as const,
  tenants: () => [...superAdminKeys.all, 'tenants'] as const,
  tenantUsers: (tenantId: string) => [...superAdminKeys.all, 'users', tenantId] as const,
}

export function useSuperAdminPerumahanList() {
  return useQuery({
    queryKey: superAdminKeys.tenants(),
    queryFn: async (): Promise<TenantSummary[]> => {
      const { data, error } = await supabase.rpc('admin_list_perumahan')
      if (error) throw new Error(error.message)
      return (data ?? []).map((r: any) => ({
        ...r,
        total_warga: Number(r.total_warga) || 0,
        total_rumah: Number(r.total_rumah) || 0,
      }))
    },
    staleTime: 1000 * 15,
  })
}

export function useCreatePerumahan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      slug: string
      nama: string
      alamat: string
      kodeUndangan: string
      statusLangganan: StatusLangganan
      bloks: BlokRangeInput[]
    }) => {
      const { data, error } = await supabase.rpc('admin_create_perumahan', {
        p_slug: payload.slug,
        p_nama: payload.nama,
        p_alamat: payload.alamat,
        p_kode_undangan: payload.kodeUndangan,
        p_status_langganan: payload.statusLangganan,
        p_bloks: payload.bloks,
      })
      if (error) throw new Error(error.message)
      return data as string
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: superAdminKeys.all })
    },
  })
}

export function useUpdatePerumahan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      perumahanId: string
      nama: string
      alamat: string
      kodeUndangan: string
      statusLangganan: StatusLangganan
    }) => {
      const { error } = await supabase.rpc('admin_update_perumahan', {
        p_perumahan_id: payload.perumahanId,
        p_nama: payload.nama,
        p_alamat: payload.alamat,
        p_kode_undangan: payload.kodeUndangan,
        p_status_langganan: payload.statusLangganan,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: superAdminKeys.all })
    },
  })
}

export function useAddBlokRumah() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      perumahanId: string
      blok: string
      dari: number
      sampai: number
    }) => {
      const { data, error } = await supabase.rpc('admin_add_blok_rumah', {
        p_perumahan_id: payload.perumahanId,
        p_blok: payload.blok,
        p_dari: payload.dari,
        p_sampai: payload.sampai,
      })
      if (error) throw new Error(error.message)
      return Number(data) || 0
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: superAdminKeys.all })
    },
  })
}

export function useTenantUsers(perumahanId: string | null) {
  return useQuery({
    queryKey: superAdminKeys.tenantUsers(perumahanId ?? ''),
    queryFn: async (): Promise<TenantUserRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_tenant_users', {
        p_perumahan_id: perumahanId!,
      })
      if (error) throw new Error(error.message)
      return (data ?? []) as TenantUserRow[]
    },
    enabled: !!perumahanId,
  })
}

export function usePromoteKetuaRt() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (profileId: string) => {
      const { error } = await supabase.rpc('admin_promote_ketua_rt', {
        p_profile_id: profileId,
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: superAdminKeys.all })
    },
  })
}

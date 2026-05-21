import { apiClient } from '@/lib/api/client'
import { ENDPOINTS }  from '@/lib/api/endpoints'
import type { ApiResponse } from '@/types/api.types'

// ── Reference data shapes (matches GET /api/ref/* responses) ──────────────────

export interface RefDistrict {
  id:   string
  name: string
  code: string
}

export interface RefArea {
  id:         string
  name:       string
  districtId: string
}

export interface RefPestType {
  id:           string
  name:         string
  nameAr:       string | null
  followUpDays: number
  description:  string | null
}

export interface RefUnit {
  id:   string
  name: string
  code: string
}

export interface RefComplaintCategory {
  id:          string
  name:        string
  nameAr:      string | null
  description: string | null
}

export interface RefInspector {
  id:         string
  fullName:   string
  fullNameAr: string | null
  email:      string
}

export interface RefEquipmentMaterial {
  id:   string
  name: string
}

// ── Service ───────────────────────────────────────────────────────────────────

export const refService = {
  districts: (): Promise<RefDistrict[]> =>
    apiClient
      .get<ApiResponse<RefDistrict[]>>(ENDPOINTS.REF.DISTRICTS)
      .then((r) => r.data.data),

  areas: (districtId?: string): Promise<RefArea[]> =>
    apiClient
      .get<ApiResponse<RefArea[]>>(ENDPOINTS.REF.AREAS, {
        params: districtId ? { districtId } : undefined,
      })
      .then((r) => r.data.data),

  pestTypes: (): Promise<RefPestType[]> =>
    apiClient
      .get<ApiResponse<RefPestType[]>>(ENDPOINTS.REF.PEST_TYPES)
      .then((r) => r.data.data),

  units: (): Promise<RefUnit[]> =>
    apiClient
      .get<ApiResponse<RefUnit[]>>(ENDPOINTS.REF.UNITS)
      .then((r) => r.data.data),

  complaintCategories: (): Promise<RefComplaintCategory[]> =>
    apiClient
      .get<ApiResponse<RefComplaintCategory[]>>(ENDPOINTS.REF.COMPLAINT_CATEGORIES)
      .then((r) => r.data.data),

  inspectors: (): Promise<RefInspector[]> =>
    apiClient
      .get<ApiResponse<RefInspector[]>>(ENDPOINTS.REF.INSPECTORS)
      .then((r) => r.data.data),

  equipmentMaterials: (): Promise<RefEquipmentMaterial[]> =>
    apiClient
      .get<ApiResponse<RefEquipmentMaterial[]>>(ENDPOINTS.REF.EQUIPMENT_MATERIALS)
      .then((r) => r.data.data),
}

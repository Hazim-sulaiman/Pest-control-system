import { useQuery } from '@tanstack/react-query'
import { queryKeys }  from '@/constants/queryKeys'
import { refService } from '../services/ref.service'

// staleTime matches the server-side Cache-Control: private, max-age=300
const STALE_TIME = 5 * 60 * 1000

export function useDistricts() {
  return useQuery({
    queryKey: queryKeys.ref.districts(),
    queryFn:  refService.districts,
    staleTime: STALE_TIME,
  })
}

/**
 * Fetch areas, optionally filtered by district.
 * When districtId changes the query re-fetches automatically.
 * Pass undefined to fetch all areas (used when no district selected yet).
 */
export function useAreas(districtId?: string) {
  return useQuery({
    queryKey: queryKeys.ref.areas(districtId),
    queryFn:  () => refService.areas(districtId),
    staleTime: STALE_TIME,
    // Keep previous data visible while the new district's areas load
    // so the dropdown doesn't flash to empty between selections
    placeholderData: (prev) => prev,
  })
}

export function usePestTypes() {
  return useQuery({
    queryKey: queryKeys.ref.pestTypes(),
    queryFn:  refService.pestTypes,
    staleTime: STALE_TIME,
  })
}

export function useUnits() {
  return useQuery({
    queryKey: queryKeys.ref.units(),
    queryFn:  refService.units,
    staleTime: STALE_TIME,
  })
}

export function useComplaintCategories() {
  return useQuery({
    queryKey: queryKeys.ref.complaintCategories(),
    queryFn:  refService.complaintCategories,
    staleTime: STALE_TIME,
  })
}

export function useInspectors() {
  return useQuery({
    queryKey: queryKeys.ref.inspectors(),
    queryFn:  refService.inspectors,
    staleTime: 60 * 1000, // 1 min
  })
}

// Equipment / materials — Phase 5 (field report form)
export function useEquipmentMaterials() {
  return useQuery({
    queryKey: queryKeys.ref.equipmentMaterials(),
    queryFn:  refService.equipmentMaterials,
    staleTime: 60 * 60 * 1000, // 1 hour — static seed data, changes rarely
  })
}

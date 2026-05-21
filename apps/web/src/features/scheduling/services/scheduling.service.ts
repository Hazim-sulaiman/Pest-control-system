// =============================================================================
// Scheduling Service
// =============================================================================

import { apiClient } from '@/lib/api/client'
import { ENDPOINTS }  from '@/lib/api/endpoints'
import type { CalendarData, InspectorLoad, ScheduleConflict, UnavailabilityRecord } from '../types'

export interface InspectorUnavailabilityList {
  inspector: { id: string; fullName: string }
  records:   UnavailabilityRecord[]
}

export interface CalendarParams {
  start:       string   // YYYY-MM-DD
  end:         string
  inspectorId?: string
  districtId?:  string
}

export interface SchedulePayload {
  scheduledDate:        string
  scheduledTimeWindow?: 'AM' | 'PM' | 'FULL_DAY'
  force?:               boolean
}

export interface ScheduleResult {
  complaintId:         string
  scheduledDate:       string
  scheduledTimeWindow: string | undefined
  conflicts:           ScheduleConflict[]
}

export const schedulingService = {
  getCalendar: async (params: CalendarParams): Promise<CalendarData> => {
    const { data } = await apiClient.get(ENDPOINTS.SCHEDULE.CALENDAR, { params })
    return data.data
  },

  getInspectorLoad: async (date: string, districtId?: string): Promise<InspectorLoad[]> => {
    const { data } = await apiClient.get(ENDPOINTS.SCHEDULE.INSPECTOR_LOAD, {
      params: { date, ...(districtId ? { districtId } : {}) },
    })
    return data.data
  },

  schedule: async (id: string, payload: SchedulePayload): Promise<ScheduleResult> => {
    const { data } = await apiClient.post(ENDPOINTS.SCHEDULE.SCHEDULE(id), payload)
    return data.data
  },

  reschedule: async (id: string, payload: SchedulePayload & { reason?: string }): Promise<ScheduleResult> => {
    const { data } = await apiClient.post(ENDPOINTS.SCHEDULE.RESCHEDULE(id), payload)
    return data.data
  },

  unschedule: async (id: string, reason?: string): Promise<{ complaintId: string }> => {
    const { data } = await apiClient.post(ENDPOINTS.SCHEDULE.UNSCHEDULE(id), { reason })
    return data.data
  },

  listUnavailability: async (inspectorId: string, from?: string, to?: string): Promise<InspectorUnavailabilityList> => {
    const { data } = await apiClient.get(ENDPOINTS.SCHEDULE.LIST_UNAVAILABILITY, {
      params: { inspectorId, ...(from ? { from } : {}), ...(to ? { to } : {}) },
    })
    return data.data
  },

  createUnavailability: async (payload: {
    inspectorId:     string
    unavailableDate: string
    reason?:         'leave' | 'training' | 'sick' | 'other'
    notes?:          string
  }) => {
    const { data } = await apiClient.post(ENDPOINTS.SCHEDULE.UNAVAILABILITY, payload)
    return data.data
  },

  deleteUnavailability: async (id: string) => {
    const { data } = await apiClient.delete(ENDPOINTS.SCHEDULE.DEL_UNAVAILABILITY(id))
    return data.data
  },
}

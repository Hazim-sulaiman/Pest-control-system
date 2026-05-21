// =============================================================================
// Scheduling Feature Types
// =============================================================================

export type TimeWindow = 'AM' | 'PM' | 'FULL_DAY'

export interface ScheduledComplaint {
  id:                  string
  complaintNumber:     string
  status:              string
  severity:            string
  scheduledDate:       string
  scheduledTimeWindow: TimeWindow | null
  isUrgent:            boolean
  pestType:            { id: string; name: string }
  address:             {
    streetAddress: string
    district:      { id: string; name: string }
    area:          { id: string; name: string } | null
  } | null
  assignedToUser:      { id: string; fullName: string; districtId: string | null } | null
}

export interface UnscheduledComplaint {
  id:              string
  complaintNumber: string
  status:          string
  severity:        string
  isUrgent:        boolean
  assignedAt:      string | null
  pestType:        { id: string; name: string }
  assignedToUser:  { id: string; fullName: string } | null
  address:         {
    streetAddress: string
    district:      { id: string; name: string }
  } | null
}

export interface InspectorUnavailability {
  id:              string
  inspectorId:     string
  unavailableDate: string
  reason:          string | null
  notes:           string | null
}

export interface UnavailabilityRecord {
  id:              string
  unavailableDate: string
  reason:          string | null
  notes:           string | null
  createdAt:       string
}

export interface CalendarInspector {
  id:               string
  fullName:         string
  employeeId:       string | null
  districtId:       string | null
  district:         { id: string; name: string } | null
  complaints:       ScheduledComplaint[]
  unavailabilities: InspectorUnavailability[]
}

export interface CalendarData {
  inspectors:   CalendarInspector[]
  unscheduled:  UnscheduledComplaint[]
}

export interface InspectorLoad {
  id:             string
  fullName:       string
  employeeId:     string | null
  districtId:     string | null
  district:       { id: string; name: string } | null
  scheduledCount: number
  capacitySoft:   number
  capacityHard:   number
  isUnavailable:  boolean
}

export interface ScheduleConflict {
  code:     string
  severity: 'ERROR' | 'WARNING'
  message:  string
}

// Drag-and-drop payload
export interface DragPayload {
  complaintId:     string
  complaintNumber: string
  severity:        string
  fromDate:        string | null
  fromTimeWindow:  TimeWindow | null
  fromInspectorId: string | null
}

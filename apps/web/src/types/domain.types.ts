import type { Role } from './permissions.types'

// ── Enums ─────────────────────────────────────────────────────────────────────

export type ComplaintStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_FOLLOW_UP'
  | 'RESOLVED'
  | 'CLOSED'
  | 'POSTPONED'
  | 'CANCELLED'

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

// ── Core Entities ─────────────────────────────────────────────────────────────

export interface User {
  id:         string
  fullName:   string
  fullNameAr: string | null
  email:      string
  role:       Role
  districtId: string | null
  isActive:   boolean
  lastLogin:  string | null
  createdAt:  string
}

export interface AuthUser extends User {
  permissions:        string[]
  mustChangePassword: boolean
}

export interface Complainant {
  id:          string
  fullName:    string
  phoneNumber: string
}

// Address exactly as returned by the API (relational, not flat)
export interface ComplaintAddress {
  id:             string
  streetAddress:  string
  buildingNumber: string | null
  gpsLatitude:    number | null
  gpsLongitude:   number | null
  locationNotes:  string | null
  district:       { id: string; name: string; code: string }
  area:           { id: string; name: string } | null
}

export interface StatusHistoryEntry {
  id:         string
  fromStatus: ComplaintStatus | null
  toStatus:   ComplaintStatus
  changedBy:  Pick<User, 'id' | 'fullName' | 'fullNameAr'>
  changedAt:  string
  notes:      string | null
  metadata:   Record<string, unknown>
}

// Complaint list item — matches GET /api/complaints response shape
export interface Complaint {
  id:                  string
  complaintNumber:     string
  status:              ComplaintStatus
  severity:            Severity
  description:         string
  isRepeatInfestation: boolean
  isUrgent:            boolean
  receivedAt:          string
  createdAt:           string
  updatedAt:           string
  pestType:            { id: string; name: string; nameAr: string | null }
  address:             ComplaintAddress
  complainant:         Complainant | null
  createdByUser:       Pick<User, 'id' | 'fullName' | 'fullNameAr'>
  assignedToUser:      Pick<User, 'id' | 'fullName' | 'fullNameAr'> | null
  // Operational fields (Phase 4/4B)
  unit:            Unit | null
  unitNumber:      string | null   // "1"–"200" or "Hospital" (Phase 4B)
  unitLocation:    string | null
  reporterName:    string | null
  receivedByUser:  Pick<User, 'id' | 'fullName' | 'fullNameAr'> | null
  actionDate:        string | null
  category:          ComplaintCategory | null
  actionNotes:       string | null
  latestWorkPeriod:  'DAY' | 'NIGHT' | null
}

// Full detail — extends list item with audit trail and scheduling
export interface ComplaintDetail extends Complaint {
  closureNotes:        string | null
  scheduledDate:       string | null
  scheduledTimeWindow: 'AM' | 'PM' | 'FULL_DAY' | null
  assignedAt:          string | null
  resolvedAt:          string | null
  closedAt:            string | null
  cancelledAt:         string | null
  cancelReason:        string | null
  postponedAt:         string | null
  postponedReason:     string | null
  assignedByUser:      Pick<User, 'id' | 'fullName' | 'fullNameAr'> | null
  resolvedByUser:      Pick<User, 'id' | 'fullName' | 'fullNameAr'> | null
  closedByUser:        Pick<User, 'id' | 'fullName' | 'fullNameAr'> | null
  cancelledByUser:     Pick<User, 'id' | 'fullName' | 'fullNameAr'> | null
  statusHistory:       StatusHistoryEntry[]
}

// ── Supporting Entities (Phase 3+) ────────────────────────────────────────────

export interface Worker {
  id:       string
  fullName: string
}

export interface FollowUp {
  id:          string
  dueDate:     string
  completedAt: string | null
  notes:       string | null
}

// ── Equipment / Material (Phase 5) ───────────────────────────────────────────

export interface EquipmentMaterial {
  id:   string
  name: string
}

export interface FieldReportItem {
  id:                  string
  quantity:            number
  unit:                string
  mixingType:          string | null
  mixingQuantity:      number | null
  materialName:        string | null
  equipmentMaterial:   EquipmentMaterial
}

export interface FieldReport {
  id:               string
  complaintId:      string
  visitDate:        string
  findings:         string
  treatmentApplied: string
  chemicalsUsed:    string | null
  areaSqm:          number | null
  followUpRequired: boolean
  followUpDueDate:  string | null
  workPeriod:       'DAY' | 'NIGHT' | null
  executedAt:       string | null   // ISO timestamp
  workers:          Worker[]
  notes:            string | null
  submittedAt:      string
  createdAt:        string
  inspector:        Pick<User, 'id' | 'fullName' | 'fullNameAr'> & { role: string }
  followUp:         FollowUp | null
  // Phase 5 — [] for pre-existing reports
  items:            FieldReportItem[]
}

export interface UpdateFieldReportDto {
  findings?:         string
  treatmentApplied?: string
  chemicalsUsed?:    string | null
  areaSqm?:          number | null
  notes?:            string | null
  workers?:          string[]
  workPeriod?:       'DAY' | 'NIGHT' | null
  executedAt?:       string | null   // ISO datetime string, or null to clear
}

export interface FieldReportItemDto {
  equipmentMaterialId: string
  quantity:            number
  unit:                string
  materialName?:       string
  mixingType?:         string
  mixingQuantity?:     number
}

export interface CreateFieldReportDto {
  visitDate:        string   // YYYY-MM-DD
  findings:         string
  treatmentApplied: string
  chemicalsUsed?:   string
  areaSqm?:         number
  followUpRequired: boolean
  workers?:         string[]
  notes?:           string
  workPeriod?:      'DAY' | 'NIGHT'
  executedAt?:      string   // ISO datetime string
  // Phase 5 — equipment / material items (optional, additive)
  items?:           FieldReportItemDto[]
}

export interface Assignment {
  id:                  string
  complaintId:         string
  inspectorId:         string
  inspector:           Pick<User, 'id' | 'fullName' | 'fullNameAr'>
  assignedById:        string
  assignedAt:          string
  scheduledDate:       string
  scheduledTimeWindow: string
}

export interface Approval {
  id:         string
  complaintId:string
  approverId: string
  approver:   Pick<User, 'id' | 'fullName' | 'fullNameAr'>
  decision:   'APPROVED' | 'RETURNED'
  decisionAt: string
  notes:      string
}

export interface AuditLogEntry {
  id:         string
  entityType: string
  entityId:   string
  action:     string
  actor:      Pick<User, 'id' | 'fullName' | 'fullNameAr'>
  oldValue:   unknown
  newValue:   unknown
  timestamp:  string
}

export interface Note {
  id:        string
  content:   string
  authorId:  string
  author:    Pick<User, 'id' | 'fullName' | 'fullNameAr'>
  createdAt: string
}

export interface District {
  id:   string
  name: string
  code: string
}

export interface Unit {
  id:   string
  name: string
  code: string
}

export interface ComplaintCategory {
  id:     string
  name:   string
  nameAr: string | null
}

export interface Notification {
  id:          string
  title:       string
  message:     string
  type:        string
  isRead:      boolean
  complaintId: string | null
  createdAt:   string
}

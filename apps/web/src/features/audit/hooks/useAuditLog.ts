// =============================================================================
// useAuditLog — apps/web/src/features/audit/hooks/useAuditLog.ts
// =============================================================================

import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/constants/queryKeys'
import { auditService, type AuditListParams } from '../services/audit.service'

export function useAuditLog(params: AuditListParams) {
  return useQuery({
    queryKey: queryKeys.auditLog.list(params as Record<string, unknown>),
    queryFn:  () => auditService.list(params),
    staleTime: 30 * 1000,
    placeholderData: (prev) => prev,  // keep previous data while loading next page
  })
}

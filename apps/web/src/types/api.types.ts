export interface ApiResponse<T> {
  success: true
  data:    T
  meta?:   PaginationMeta
}

export interface ApiError {
  success: false
  error: {
    code:     string
    message:  string
    field?:   string
    details?: unknown
  }
}

export interface PaginationMeta {
  total:      number
  page:       number
  limit:      number
  totalPages: number
}

export interface PaginatedResponse<T> {
  data:  T[]
  meta:  PaginationMeta
}

export interface ListParams {
  page?:   number
  limit?:  number
  search?: string
  sortBy?: string
  sortDir?: 'asc' | 'desc'
}

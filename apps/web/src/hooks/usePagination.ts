import { useState } from 'react'
import { CONFIG } from '@/constants/config'

export function usePagination(initialPage = 1, initialLimit = CONFIG.DEFAULT_PAGE_SIZE) {
  const [page,  setPage]  = useState(initialPage)
  const [limit, setLimit] = useState(initialLimit)

  function goToPage(p: number)   { setPage(p) }
  function nextPage()            { setPage((p) => p + 1) }
  function prevPage()            { setPage((p) => Math.max(1, p - 1)) }
  function resetPage()           { setPage(1) }
  function changeLimit(l: number){ setLimit(l); setPage(1) }

  return { page, limit, goToPage, nextPage, prevPage, resetPage, changeLimit }
}

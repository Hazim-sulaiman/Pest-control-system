// =============================================================================
// useLocalized — helpers for rendering bilingual database-driven values
//
// Usage:
//   const { name, userName } = useLocalized()
//
//   // Pest type, category, unit — anything with { name, nameAr }
//   name(pestType)          // → Arabic string when lang=ar, else English
//
//   // User references — anything with { fullName, fullNameAr }
//   userName(assignedToUser) // → Arabic when lang=ar, else English
// =============================================================================

import { useTranslation } from 'react-i18next'

interface WithName {
  name:   string
  nameAr?: string | null
}

interface WithFullName {
  fullName:   string
  fullNameAr?: string | null
}

export function useLocalized() {
  const { i18n } = useTranslation()
  const isAr = i18n.language === 'ar'

  /**
   * Resolve the display name for a reference entity (pest type, category, etc.)
   * Falls back to the English `name` when `nameAr` is absent.
   */
  function name(item: WithName): string {
    return (isAr && item.nameAr) ? item.nameAr : item.name
  }

  /**
   * Resolve the display name for a user reference.
   * Falls back to the English `fullName` when `fullNameAr` is absent.
   */
  function userName(user: WithFullName): string {
    return (isAr && user.fullNameAr) ? user.fullNameAr : user.fullName
  }

  return { name, userName, isAr }
}

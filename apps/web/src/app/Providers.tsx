import { ReactNode }         from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster }             from 'sonner'
import { I18nextProvider }     from 'react-i18next'
import { queryClient }         from '@/lib/queryClient'
import i18n                    from '@/lib/i18n/i18n' // side-effect: initialises i18next

interface ProvidersProps {
  children: ReactNode
}

export function Providers({ children }: ProvidersProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster position="top-right" richColors closeButton />
      </QueryClientProvider>
    </I18nextProvider>
  )
}

import { useNavigate } from 'react-router-dom'
import { ShieldOff } from 'lucide-react'

export function UnauthorizedPage() {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 text-center px-4">
      <ShieldOff size={48} className="text-gray-300 mb-4" />
      <p className="text-5xl font-bold text-gray-200">403</p>
      <h1 className="mt-4 text-lg font-semibold text-gray-700">Access Denied</h1>
      <p className="mt-2 text-sm text-gray-500">
        You don't have permission to view this page.
      </p>
      <button
        onClick={() => navigate('/')}
        className="mt-6 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
      >
        Back to Dashboard
      </button>
    </div>
  )
}

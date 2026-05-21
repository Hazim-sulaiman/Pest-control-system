import { Modal } from '../Modal/Modal'

interface ConfirmDialogProps {
  isOpen:       boolean
  onClose:      () => void
  onConfirm:    () => void | Promise<void>
  title:        string
  description:  string
  confirmLabel?: string
  variant?:     'danger' | 'warning' | 'default'
  isLoading?:   boolean
}

const VARIANT_CLASSES = {
  danger:  'bg-red-600 hover:bg-red-700 text-white',
  warning: 'bg-amber-500 hover:bg-amber-600 text-white',
  default: 'bg-brand-600 hover:bg-brand-700 text-white',
}

export function ConfirmDialog({
  isOpen, onClose, onConfirm,
  title, description,
  confirmLabel = 'Confirm',
  variant = 'default',
  isLoading = false,
}: ConfirmDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className={`rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50 transition-colors ${VARIANT_CLASSES[variant]}`}
          >
            {isLoading ? 'Processing...' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-gray-600">{description}</p>
    </Modal>
  )
}

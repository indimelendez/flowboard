import { useEffect, useRef, type ReactNode } from 'react'

interface ModalProps {
  /** ID of the heading that names the dialog. */
  labelledBy: string
  onClose: () => void
  /** Blocks Escape, for example while saving. */
  isBusy?: boolean
  children: ReactNode
}

export function Modal({ labelledBy, onClose, isBusy = false, children }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  // showModal() provides the backdrop, focus containment and Escape to close.
  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        if (isBusy) event.preventDefault()
      }}
      // The event arrives late, so skip it if the dialog has been reopened (StrictMode).
      onClose={() => {
        if (!dialogRef.current?.open) onClose()
      }}
    >
      {children}
    </dialog>
  )
}

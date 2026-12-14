import { useEffect, useRef } from 'react';

export function Dialog({ children, label, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="modal-overlay app-dialog" aria-label={label} onCancel={event => {
      event.preventDefault();
      onClose();
    }}>
      {children}
    </dialog>
  );
}

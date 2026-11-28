import { useEffect, useId, useRef } from 'react';
import Icon from './Icon';

/** Native <dialog>: gives focus trapping and Escape-to-close. */
export default function Modal({ title, children, onClose, wide }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    return () => el.open && el.close();
  }, []);
  return (
    <dialog ref={ref} className={`modal${wide ? ' wide' : ''}`} aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </header>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

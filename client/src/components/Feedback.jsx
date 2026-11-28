import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Modal from './Modal';

const FeedbackContext = createContext(null);
export const useFeedback = () => useContext(FeedbackContext);

/** Toast notifications plus a promise-based confirmation dialog. */
export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const nextId = useRef(0);

  const toast = useCallback((message, type = 'success') => {
    const id = ++nextId.current;
    setToasts((list) => [...list, { id, message, type }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), type === 'error' ? 7000 : 4000);
  }, []);

  const confirm = useCallback((options) => new Promise((resolve) => setDialog({ ...options, resolve })), []);
  const answer = (value) => { dialog.resolve(value); setDialog(null); };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}
      {dialog && (
        <Modal title={dialog.title} onClose={() => answer(false)}>
          <p>{dialog.message}</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => answer(false)}>Cancel</button>
            <button className={`btn ${dialog.danger ? 'danger' : 'primary'}`} onClick={() => answer(true)}>{dialog.confirmLabel || 'Confirm'}</button>
          </div>
        </Modal>
      )}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.message}</div>)}
      </div>
    </FeedbackContext.Provider>
  );
}

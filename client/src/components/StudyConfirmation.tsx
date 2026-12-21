import { useEffect, useRef } from 'react';

export function StudyConfirmation({ title, message, action, onCancel, onConfirm }: {
  title: string;
  message: string;
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="study-confirmation-title" aria-describedby="study-confirmation-message"
      className="m-auto w-11/12 max-w-md rounded-xl bg-white p-5 text-gray-900 shadow-xl backdrop:bg-black/50"
      onCancel={event => { event.preventDefault(); onCancel(); }}>
      <h2 id="study-confirmation-title" className="text-lg font-bold">{title}</h2>
      <p id="study-confirmation-message" className="my-4 text-sm">{message}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus className="min-h-11 rounded-lg px-3 font-semibold" onClick={onCancel}>Cancelar</button>
        <button type="button" className="min-h-11 rounded-lg bg-indigo-700 px-3 font-bold text-white" onClick={onConfirm}>{action}</button>
      </div>
    </dialog>
  );
}

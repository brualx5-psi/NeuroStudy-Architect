import React, { useState } from 'react';
import { REVIEW_INTERVALS, reviewSeries } from '../services/reviewSchedule';
import { X } from './Icons';

interface ReviewSchedulerModalProps {
  onClose: () => void;
  onSchedule: (dates: number[], openCalendar: boolean) => void;
  studyTitle?: string;
}

export const ReviewSchedulerModal: React.FC<ReviewSchedulerModalProps> = ({ onClose, onSchedule, studyTitle }) => {
  const [dates] = useState(() => reviewSeries());
  const [addToCalendar, setAddToCalendar] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="review-title" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <h3 id="review-title" className="text-lg font-bold">Agendar série de revisões</h3>
          <button type="button" aria-label="Fechar" onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        {studyTitle && <p className="mt-1 break-words text-sm text-gray-700">{studyTitle}</p>}
        <p className="mt-3 text-sm text-gray-700">As cinco datas serão salvas na Central de Revisões. Tente recuperar o conteúdo em cada sessão e use os erros para escolher o que revisar.</p>
        <ol className="my-4 divide-y divide-gray-200">
          {dates.map((timestamp, index) => <li key={timestamp} className="flex justify-between gap-3 py-2 text-sm">
            <span>Em {REVIEW_INTERVALS[index]} {index === 0 ? 'dia' : 'dias'}</span>
            <time dateTime={new Date(timestamp).toISOString()}>{new Date(timestamp).toLocaleDateString('pt-BR')}</time>
          </li>)}
        </ol>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={addToCalendar} onChange={event => setAddToCalendar(event.target.checked)} /> Abrir a primeira revisão no Google Agenda</label>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-3 font-semibold">Cancelar</button>
          <button type="button" onClick={() => { onSchedule(dates, addToCalendar); onClose(); }} className="min-h-11 rounded-lg bg-indigo-700 px-4 font-semibold text-white">Salvar série</button>
        </div>
      </section>
    </div>
  );
};

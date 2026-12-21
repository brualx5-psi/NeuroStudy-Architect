import { dateAfterDays, REVIEW_INTERVALS } from '../services/reviewSchedule';

import React, { useState, useEffect, useMemo } from 'react';
import { Flashcard, FlashcardDifficulty } from '../types';
import { Layers, ChevronRight, RefreshCw, Sparkles, Check, Target, Filter } from './Icons';

interface FlashcardsViewProps {
  cards: Flashcard[];
  onGenerate: () => void;
  insufficient?: boolean;
  onUpdateCards?: (cards: Flashcard[]) => void;
}

type FilterType = 'all' | FlashcardDifficulty;

const DIFFICULTY_CONFIG = {
  easy: { label: 'Fácil', color: 'emerald', emoji: '🟢', bgClass: 'from-emerald-500 to-green-600' },
  medium: { label: 'Médio', color: 'amber', emoji: '🟡', bgClass: 'from-amber-500 to-orange-500' },
  hard: { label: 'Difícil', color: 'rose', emoji: '🔴', bgClass: 'from-rose-500 to-red-600' },
  unrated: { label: 'Não Avaliado', color: 'gray', emoji: '⚪', bgClass: 'from-gray-400 to-gray-500' }
};

export const FlashcardsView: React.FC<FlashcardsViewProps> = ({ cards: initialCards, onGenerate, onUpdateCards, insufficient }) => {
  // Ensure all cards have IDs
  const [cards, setCards] = useState<Flashcard[]>(() =>
    initialCards.map((card, idx) => ({
      ...card,
      id: card.id || `fc-${idx}`,
      difficulty: card.difficulty || 'unrated'
    }))
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null>(null);

  // Sync with parent when initialCards change
  useEffect(() => {
    setCards(initialCards.map((card, idx) => ({
      ...card,
      id: card.id || `fc-${idx}`,
      difficulty: card.difficulty || 'unrated'
    })));
  }, [initialCards]);

  // Filtered cards based on current filter
  const filteredCards = useMemo(() => {
    if (filter === 'all') return cards;
    return cards.filter(c => c.difficulty === filter);
  }, [cards, filter]);

  // Stats for progress
  const stats = useMemo(() => {
    const total = cards.length;
    const easy = cards.filter(c => c.difficulty === 'easy').length;
    const medium = cards.filter(c => c.difficulty === 'medium').length;
    const hard = cards.filter(c => c.difficulty === 'hard').length;
    const unrated = cards.filter(c => c.difficulty === 'unrated').length;
    const easyPercent = total > 0 ? Math.round((easy / total) * 100) : 0;
    return { total, easy, medium, hard, unrated, easyPercent };
  }, [cards]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyboard = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('button, input, textarea, select, [contenteditable], [tabindex="0"]')) return;
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
      if (e.key === ' ') { e.preventDefault(); setIsFlipped(!isFlipped); }
      if (e.key === '1' && isFlipped) handleRate('hard');
      if (e.key === '2' && isFlipped) handleRate('medium');
      if (e.key === '3' && isFlipped) handleRate('easy');
    };
    window.addEventListener('keydown', handleKeyboard);
    return () => window.removeEventListener('keydown', handleKeyboard);
  }, [currentIndex, isFlipped, filteredCards]);

  const handleRate = (difficulty: FlashcardDifficulty) => {
    const currentCard = filteredCards[Math.min(currentIndex, filteredCards.length - 1)];
    if (!currentCard) return;

    const now = Date.now();
    const interval = { hard: REVIEW_INTERVALS[0], medium: REVIEW_INTERVALS[1], easy: REVIEW_INTERVALS[2], unrated: REVIEW_INTERVALS[0] }[difficulty];
    const updatedCards = cards.map(c => c.id === currentCard.id
      ? { ...c, difficulty, lastReviewedAt: now, nextReviewAt: dateAfterDays(interval, now) }
      : c);
    setCards(updatedCards);
    onUpdateCards?.(updatedCards);
    setIsFlipped(false);
    const nextLength = filter === 'all' ? updatedCards.length : updatedCards.filter(item => item.difficulty === filter).length;
    const staysInFilter = filter === 'all' || filter === difficulty;
    setCurrentIndex(nextLength ? (currentIndex + Number(staysInFilter)) % nextLength : 0);
  };

  const navigate = (direction: number) => {
    if (!filteredCards.length) return;
    setIsFlipped(false);
    setCurrentIndex((Math.min(currentIndex, filteredCards.length - 1) + direction + filteredCards.length) % filteredCards.length);
  };
  const handlePrev = () => navigate(-1);
  const handleNext = () => navigate(1);

  const exportDeck = (format: 'csv' | 'tsv') => {
    const csv = (value: string) => '"' + (/^\s*[=+@-]/.test(value) ? "'" + value : value).replace(/"/g, '""') + '"';
    const anki = (value: string) => value.replace(/[\t\r\n]+/g, ' ');
    const body = format === 'csv'
      ? 'Frente,Verso,Próxima revisão\r\n' + cards.map(item => [
        item.front, item.back, item.nextReviewAt ? new Date(item.nextReviewAt).toLocaleDateString('pt-BR') : ''
      ].map(csv).join(',')).join('\r\n')
      : cards.map(item => [item.front, item.back].map(anki).join('\t')).join('\n');
    const url = URL.createObjectURL(new Blob([body], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'flashcards-neurostudy.' + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (insufficient) return <p role="status" className="rounded-xl bg-white p-5 text-gray-800">A fonte não sustenta cartões distintos. Adicione material ao estudo para montar o baralho.</p>;

  // Empty state
  if (!cards || cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center animate-fade-in px-4">
        <div className="relative inline-block mb-8">
          <div className="absolute inset-0 bg-gradient-to-r from-indigo-400 to-purple-400 rounded-full blur-2xl opacity-30 animate-pulse"></div>
          <Layers className="w-24 h-24 text-indigo-400 relative" />
        </div>
        <h3 className="text-2xl font-bold text-gray-800 mb-3">Flashcards de Memorização</h3>
        <p className="text-gray-600 mb-8 max-w-md leading-relaxed">
          Pratique a recuperação ativa com perguntas curtas e revise os cartões em outros dias.
        </p>
        <button
          onClick={onGenerate}
          className="px-8 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-xl font-bold hover:shadow-2xl hover:shadow-purple-300 transition-all shadow-lg shadow-indigo-200 flex items-center gap-3 group"
        >
          <Sparkles className="w-5 h-5 group-hover:scale-110 transition-transform" />
          Gerar Flashcards
        </button>
      </div>
    );
  }

  // No cards in current filter
  if (filteredCards.length === 0) {
    return (
      <div className="w-full max-w-3xl mx-auto space-y-6 pb-12 animate-fade-in flex flex-col items-center px-4">
        <FilterBar
          filter={filter}
          setFilter={setFilter}
          stats={stats}
          showFilters={showFilters}
          setShowFilters={setShowFilters}
          onGenerate={onGenerate}
        />
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Target className="w-16 h-16 text-gray-300 mb-4" />
          <h3 className="text-xl font-bold text-gray-600 mb-2">Nenhum cartão nesta categoria</h3>
          <p className="text-gray-500 mb-4">Todos os cartões "{DIFFICULTY_CONFIG[filter as FlashcardDifficulty]?.label}" já foram movidos.</p>
          <button
            onClick={() => setFilter('all')}
            className="px-4 py-2 bg-indigo-100 text-indigo-700 rounded-lg font-medium hover:bg-indigo-200 transition-all"
          >
            Ver todos os cartões
          </button>
        </div>
      </div>
    );
  }

  const card = filteredCards[Math.min(currentIndex, filteredCards.length - 1)];
  const progress = ((currentIndex + 1) / filteredCards.length) * 100;

  return (
    <div className="w-full max-w-3xl mx-auto space-y-6 pb-12 animate-fade-in flex flex-col items-center px-4">
      {/* Filter bar and progress */}
      <FilterBar
        filter={filter}
        setFilter={setFilter}
        stats={stats}
        showFilters={showFilters}
        setShowFilters={setShowFilters}
        onGenerate={onGenerate}
      />

      {/* Goal Progress */}
      <div className="w-full bg-gradient-to-r from-emerald-50 to-green-50 border border-emerald-200 rounded-xl p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-bold text-emerald-700 flex items-center gap-2">
            <Target className="w-4 h-4" />
            Cartões lembrados
          </span>
          <span className="text-lg font-bold text-emerald-600">{stats.easyPercent}%</span>
        </div>
        <div className="w-full bg-emerald-100 rounded-full h-3 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-green-500 transition-all duration-700 rounded-full"
            style={{ width: `${stats.easyPercent}%` }}
          />
        </div>
        <p className="text-xs text-emerald-600 mt-2">
          {stats.easy} de {stats.total} cartões avaliados como lembrados
          {stats.easyPercent === 100 && ' 🎉 Parabéns!'}
        </p>
      </div>

      {/* Progress bar for current filter */}
      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-purple-600 transition-all duration-500 rounded-full"
          style={{ width: `${progress}%` }}
        />
      </div>

      <section className="grid w-full min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] h-[clamp(16rem,52dvh,31rem)] rounded-2xl border border-indigo-200 bg-white shadow-sm" aria-label={isFlipped ? 'Verso' : 'Frente'}>
        <div className="flex items-center justify-between gap-3 border-b border-indigo-100 px-4 py-3 text-sm font-bold text-indigo-900">
          <span>{isFlipped ? 'Verso' : 'Frente'}</span>
          <span>{card.nextReviewAt ? 'Revisar ' + new Date(card.nextReviewAt).toLocaleDateString('pt-BR') : card.difficulty && card.difficulty !== 'unrated' ? DIFFICULTY_CONFIG[card.difficulty].label : ''}</span>
        </div>
        <div key={isFlipped ? 'back' : 'front'} tabIndex={0} className="min-h-0 min-w-0 overflow-y-auto overscroll-contain px-4 py-4 text-base leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-gray-900 focus-visible:outline-indigo-600 sm:px-8 sm:text-xl">
          {isFlipped ? card.back : card.front}
        </div>
        <button type="button" onClick={() => setIsFlipped(value => !value)}
          className="min-h-11 rounded-b-2xl border-t border-indigo-100 bg-indigo-50 px-4 font-bold text-indigo-900 hover:bg-indigo-100">
          {isFlipped ? 'Voltar à frente' : 'Revelar resposta'}
        </button>
      </section>

      {isFlipped && (
        <div className="grid w-full grid-cols-3 gap-2 text-sm sm:text-base">
          <button type="button" onClick={() => handleRate('hard')} className="min-h-11 rounded-lg bg-rose-100 px-1 font-bold text-rose-900">Não lembrei</button>
          <button type="button" onClick={() => handleRate('medium')} className="min-h-11 rounded-lg bg-amber-100 px-1 font-bold text-amber-900">Quase</button>
          <button type="button" onClick={() => handleRate('easy')} className="min-h-11 rounded-lg bg-emerald-100 px-1 font-bold text-emerald-900">Lembrei</button>
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center gap-8 justify-center">
        <button
          onClick={handlePrev}
          aria-label="Cartão anterior"
          className="p-4 rounded-full bg-white border-2 border-gray-200 shadow-lg hover:bg-gray-50 hover:border-gray-300 text-gray-600 transition-all active:scale-95 group"
        >
          <ChevronRight className="w-6 h-6 group-hover:-translate-x-1 transition-transform rotate-180" />
        </button>

        <div className="flex flex-col items-center text-sm">
          <span className="font-bold text-gray-700 text-lg">{Math.min(currentIndex + 1, filteredCards.length)}</span>
          <span className="text-gray-400 text-xs">de {filteredCards.length}</span>
        </div>

        <button
          onClick={handleNext}
          aria-label="Próximo cartão"
          className="p-4 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 shadow-xl shadow-indigo-300 hover:shadow-2xl hover:shadow-purple-400 text-white transition-all active:scale-95 group"
        >
          <ChevronRight className="w-6 h-6 group-hover:translate-x-1 transition-transform" />
        </button>
      </div>

      <details className="w-full rounded-xl border border-gray-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-bold">Ver baralho · {cards.length} cartões</summary>
        <div className="mt-2 flex flex-wrap gap-3">
          <button type="button" onClick={() => exportDeck('csv')} className="min-h-11 font-semibold text-indigo-800">Baixar CSV</button>
          <button type="button" onClick={() => exportDeck('tsv')} className="min-h-11 font-semibold text-indigo-800">Baixar para Anki (TSV)</button>
        </div>
        <ul className="divide-y divide-gray-200">
          {cards.map(item => <li key={item.id} className="flex items-start justify-between gap-2 py-2 text-sm">
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <p className="font-medium">{item.front}</p>
              {item.nextReviewAt && <p className="text-gray-700">Próxima revisão · {new Date(item.nextReviewAt).toLocaleDateString('pt-BR')}</p>}
            </div>
            <button type="button" onClick={() => setEditing({ ...item })} className="rounded border border-indigo-300 px-2 py-1 font-semibold text-indigo-900">Editar</button>
          </li>)}
        </ul>
        {editing && (
          <form className="mt-4 space-y-2" onSubmit={event => {
            event.preventDefault();
            if (!editing.front.trim() || !editing.back.trim()) return;
            const updated = cards.map(item => item.id === editing.id ? { ...editing, front: editing.front.trim(), back: editing.back.trim() } : item);
            setCards(updated);
            onUpdateCards?.(updated);
            setEditing(null);
          }}>
            <label className="block text-sm font-semibold">Editar frente<textarea required value={editing.front} onChange={event => setEditing({ ...editing, front: event.target.value })} className="block w-full rounded border border-gray-400 p-2" /></label>
            <label className="block text-sm font-semibold">Editar verso<textarea required value={editing.back} onChange={event => setEditing({ ...editing, back: event.target.value })} className="block w-full rounded border border-gray-400 p-2" /></label>
            <button type="submit" className="min-h-11 rounded bg-indigo-700 px-3 font-semibold text-white">Salvar cartão</button>
            <button type="button" onClick={() => setEditing(null)} className="min-h-11 px-3">Cancelar</button>
          </form>
        )}
      </details>

      {/* Keyboard hint */}
      <p className="text-xs text-gray-400 text-center">
        <kbd className="px-2 py-1 bg-gray-100 rounded text-gray-600 font-mono">←</kbd> <kbd className="px-2 py-1 bg-gray-100 rounded text-gray-600 font-mono">→</kbd> navegar • <kbd className="px-2 py-1 bg-gray-100 rounded text-gray-600 font-mono">Espaço</kbd> virar • <kbd className="px-2 py-1 bg-gray-100 rounded text-gray-600 font-mono">1</kbd><kbd className="px-2 py-1 bg-gray-100 rounded text-gray-600 font-mono">2</kbd><kbd className="px-2 py-1 bg-gray-100 rounded text-gray-600 font-mono">3</kbd> avaliar
      </p>
    </div>
  );
};

// Subcomponent: Filter Bar
interface FilterBarProps {
  filter: FilterType;
  setFilter: (f: FilterType) => void;
  stats: { total: number; easy: number; medium: number; hard: number; unrated: number; easyPercent: number };
  showFilters: boolean;
  setShowFilters: (v: boolean) => void;
  onGenerate: () => void;
}

const FilterBar: React.FC<FilterBarProps> = ({ filter, setFilter, stats, showFilters, setShowFilters, onGenerate }) => (
  <div className="w-full space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-lg shadow-lg shadow-indigo-200">
          <Layers className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-bold text-gray-800 text-lg">Flashcards</h2>
          <p className="text-xs text-gray-500">{stats.total} cartões</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all ${showFilters ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
        >
          <Filter className="w-4 h-4" />
          Filtros
        </button>
        <button
          onClick={onGenerate}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-indigo-50 to-purple-50 hover:from-indigo-100 hover:to-purple-100 text-indigo-700 rounded-lg text-sm font-bold transition-all shadow-sm"
        >
          <RefreshCw className="w-4 h-4" />
          Regerar
        </button>
      </div>
    </div>

    {/* Filter pills */}
    {showFilters && (
      <div className="flex flex-wrap gap-2 animate-fade-in">
        <FilterPill active={filter === 'all'} onClick={() => setFilter('all')} count={stats.total}>
          Todos
        </FilterPill>
        <FilterPill active={filter === 'easy'} onClick={() => setFilter('easy')} count={stats.easy} color="emerald">
          🟢 Fácil
        </FilterPill>
        <FilterPill active={filter === 'medium'} onClick={() => setFilter('medium')} count={stats.medium} color="amber">
          🟡 Médio
        </FilterPill>
        <FilterPill active={filter === 'hard'} onClick={() => setFilter('hard')} count={stats.hard} color="rose">
          🔴 Difícil
        </FilterPill>
        <FilterPill active={filter === 'unrated'} onClick={() => setFilter('unrated')} count={stats.unrated} color="gray">
          ⚪ Não Avaliados
        </FilterPill>
      </div>
    )}
  </div>
);

// Subcomponent: Filter Pill
interface FilterPillProps {
  active: boolean;
  onClick: () => void;
  count: number;
  color?: string;
  children: React.ReactNode;
}

const FilterPill: React.FC<FilterPillProps> = ({ active, onClick, count, color = 'indigo', children }) => (
  <button
    onClick={onClick}
    className={`px-3 py-1.5 rounded-full text-sm font-medium transition-all flex items-center gap-1.5 ${active
        ? `bg-${color}-100 text-${color}-700 ring-2 ring-${color}-300`
        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
      }`}
  >
    {children}
    <span className={`text-xs px-1.5 py-0.5 rounded-full ${active ? `bg-${color}-200` : 'bg-gray-200'}`}>
      {count}
    </span>
  </button>
);

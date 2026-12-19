import React, { useState } from 'react';
import { StudyArea, Purpose, ExamType } from '../types';
import { saveProfile, LABELS } from '../services/userProfileService';
import { ActionError } from './ActionError';
import { EXAMPLE_GUIDE, EXAMPLE_SOURCE_NAME } from '../config/exampleStudy';
import { Sparkles } from './Icons';

interface OnboardingModalProps {
    onComplete: () => void;
    onOpenExample: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ onComplete, onOpenExample }) => {
    const [personalize, setPersonalize] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const [studyArea, setStudyArea] = useState<StudyArea | null>(null);
    const [purpose, setPurpose] = useState<Purpose | null>(null);
    const [examType, setExamType] = useState<ExamType | null>(null);
    const canProceed = studyArea && purpose && (purpose !== 'exam' || examType);

    const handleComplete = () => {
        if (!studyArea || !purpose || !canProceed) return;
        try {
            saveProfile({
                studyArea, purpose, examType: purpose === 'exam' ? examType || 'none' : undefined,
                primarySourceType: 'text', preferredSource: studyArea === 'health' ? 'pubmed' : 'auto',
                hasCompletedOnboarding: true,
            });
            onOpenExample();
        } catch (error) {
            console.error('[onboarding.profile]', error);
            setSaveFailed(true);
        }
    };

    if (!personalize) {
        return (
            <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-teal-950/70 p-3">
                <section role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="max-h-[95dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-stone-900 shadow-xl sm:p-8">
                    <h2 id="welcome-title" className="font-serif text-2xl font-bold">Conheça seu primeiro roteiro</h2>
                    <p className="mt-3">Abra um estudo pronto para ver a fonte, responder uma pergunta e agendar uma revisão.</p>
                    <div className="my-5 rounded-xl bg-teal-50 p-4 text-teal-950">
                        <p className="text-sm">{EXAMPLE_SOURCE_NAME}</p>
                        <p className="mt-1 font-bold">{EXAMPLE_GUIDE.title}</p>
                    </div>
                    <button autoFocus type="button" onClick={onOpenExample}
                        className="min-h-12 w-full rounded-xl bg-teal-800 px-4 font-bold text-white hover:bg-teal-900">Abrir estudo de exemplo</button>
                    <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm">
                        <button type="button" onClick={() => setPersonalize(true)} className="min-h-11 font-medium text-teal-800 underline">Personalizar meu perfil</button>
                        <button type="button" onClick={onComplete} className="min-h-11 font-medium text-stone-700">Criar meu próprio estudo</button>
                    </div>
                </section>
            </div>
        );
    }

    const AreaCard = ({ area, label, selected }: { area: StudyArea; label: string; selected: boolean }) => (
        <button
            onClick={() => setStudyArea(area)}
            className={`p-3 rounded-lg border-2 text-left transition-all hover:shadow-md ${selected ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200' : 'border-gray-200 hover:border-indigo-300'}`}
        >
            <span className="text-xl mb-1 block">{label.split(' ')[0]}</span>
            <span className="text-xs font-medium text-gray-700">{label.split(' ').slice(1).join(' ')}</span>
        </button>
    );

    const PurposeCard = ({ purposeVal, label, selected }: { purposeVal: Purpose; label: string; selected: boolean }) => (
        <button
            onClick={() => setPurpose(purposeVal)}
            className={`p-3 rounded-lg border-2 text-left transition-all hover:shadow-md ${selected ? 'border-purple-500 bg-purple-50 ring-2 ring-purple-200' : 'border-gray-200 hover:border-purple-300'}`}
        >
            <span className="text-xl mb-1 block">{label.split(' ')[0]}</span>
            <span className="text-xs font-medium text-gray-700">{label.split(' ').slice(1).join(' ')}</span>
        </button>
    );

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gradient-to-br from-indigo-900/90 to-purple-900/90 backdrop-blur-sm">
            <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300 flex flex-col">

                {/* Header */}
                <div className="bg-gradient-to-r from-indigo-600 to-purple-600 p-4 text-white flex-shrink-0">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <Sparkles className="w-5 h-5" />
                            <span className="font-bold text-base">Bem-vindo ao NeuroStudy!</span>
                        </div>
                    </div>
                </div>

                {/* Conteúdo */}
                <div className="p-5 overflow-y-auto flex-1">
                    <div className="space-y-5 animate-in fade-in slide-in-from-right duration-300">
                        <div>
                            <h2 className="text-lg font-bold text-gray-800 mb-2">Qual é sua área de estudo?</h2>
                            <p className="text-sm text-gray-500 mb-3">Isso nos ajuda a encontrar as melhores fontes para você.</p>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                {(Object.entries(LABELS.studyArea) as [StudyArea, string][]).map(([area, label]) => (
                                    <AreaCard key={area} area={area} label={label} selected={studyArea === area} />
                                ))}
                            </div>
                        </div>

                        <div>
                            <h2 className="text-lg font-bold text-gray-800 mb-2">Qual seu objetivo?</h2>
                            <p className="text-sm text-gray-500 mb-3">Personalizamos o tom e profundidade do conteúdo.</p>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                                {(Object.entries(LABELS.purpose) as [Purpose, string][]).map(([p, label]) => (
                                    <PurposeCard key={p} purposeVal={p} label={label} selected={purpose === p} />
                                ))}
                            </div>
                        </div>

                        {purpose === 'exam' && (
                            <div className="animate-in fade-in slide-in-from-bottom">
                                <h2 className="text-lg font-bold text-gray-800 mb-2">Qual prova?</h2>
                                <div className="flex flex-wrap gap-2">
                                    {(Object.entries(LABELS.examType) as [ExamType, string][]).map(([t, label]) => (
                                        <button
                                            key={t}
                                            onClick={() => setExamType(t)}
                                            className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${examType === t ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {saveFailed && <ActionError message="Não foi possível salvar suas preferências. Tente novamente ou volte para abrir o exemplo." onRetry={handleComplete} />}
                {!canProceed && <p id="profile-requirements" className="px-5 pb-2 text-sm text-stone-700">Escolha a área, o objetivo e, se for estudar para prova, o tipo de prova.</p>}
                {/* Footer */}
                <div className="bg-gray-50 px-5 py-3 flex flex-wrap gap-3 justify-between items-center border-t flex-shrink-0">
                    <button type="button" onClick={() => setPersonalize(false)} className="min-h-11 font-semibold text-teal-800">Voltar</button>
                    <button
                        onClick={handleComplete}
                        disabled={!canProceed}
                        aria-describedby={!canProceed ? "profile-requirements" : undefined}
                        className="flex items-center gap-2 px-8 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        Salvar perfil e abrir exemplo
                    </button>
                </div>
            </div>
        </div>
    );
};

import { missionProgress, practiceCapacity } from './services/missionProgress';
import { dateAfterDays } from './services/reviewSchedule';
import { Capacitor } from '@capacitor/core';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { InputType, ProcessingState, StudyGuide, StudySession, Folder, StudySource, StudyMode, SlideContent, PdfPageSelectionMetadata } from './types';
import { generateStudyGuide, generateSlides, generateQuiz, generateFlashcards, uploadFileForTranscription, transcribeMedia, isUsageLimitError } from './services/geminiService';
import { createStudySession, downloadStudyBackup, isCloudMode } from './services/storage';
import { importAsCopies, type StudyPersistence, type StudySnapshot } from './services/studyPersistence';
import { visibleLibrary, validDestination, splitStudy, studyTitle, studyModeLabel, hasStudyName, withGeneratedGuide, withoutFolder } from './services/studyLibrary';
import { legacyQuizRecommendation } from './services/quizDefaults';
import { StudyBackups } from './components/StudyBackups';
import { hasCompletedOnboarding, loadProfile } from './services/userProfileService';
import { ResultsView } from './components/ResultsView';
import { SlidesView } from './components/SlidesView';
import { QuizView } from './components/QuizView';
import { FlashcardsView } from './components/FlashcardsView';
import { MindMapView } from './components/MindMapView';
import { ConnectionsView } from './components/ConnectionsView';
import { ChatWidget } from './components/ChatWidget';
import { Sidebar } from './components/Sidebar';
import { MethodologyModal } from './components/MethodologyModal';
import { ProcessingStatus } from './components/ProcessingStatus';
import { PomodoroTimer } from './components/PomodoroTimer';
import { ReviewSchedulerModal } from './components/ReviewSchedulerModal';
import { NotificationCenter } from './components/NotificationCenter';
import { SourcePreviewModal } from './components/SourcePreviewModal';
import { SearchResourcesModal } from './components/SearchResourcesModal';
import { OnboardingModal } from './components/OnboardingModal';
import { SubscriptionModal } from './components/SubscriptionModal';
import { SettingsModal } from './components/SettingsModal';
import { UsageBadge } from './components/UsageBadge';
import { UsageLimitModal } from './components/UsageLimitModal';
import { useAuth, AuthProvider } from './contexts/AuthContext';
import { useSettings, SettingsProvider } from './contexts/SettingsContext';
import { PublicRequestError } from './services/requestError';
import { ActionError } from './components/ActionError';
import { StudyConfirmation } from './components/StudyConfirmation';
import { acknowledgeCheckpointDrafts, restoreCheckpointDrafts, saveCheckpointDraft } from './services/checkpointDrafts';
import { PublicPage, isInfoPage } from './pages/PublicPages';
import { EXAMPLE_GUIDE, EXAMPLE_SOURCE, EXAMPLE_SOURCE_NAME } from './config/exampleStudy';
import { LoginPage } from './pages/LoginPage';
import { NeuroLogo, UploadCloud, FileText, Search, BookOpen, Monitor, Plus, Trash, Link, Rocket, BatteryCharging, Activity, Globe, Edit, CheckCircle, Layers, Target, Menu, Bell, Calendar, GenerateIcon, Eye, Settings, Play, X, Lock, ChevronRight, Zap, HelpCircle, Sparkles, Loader2 } from './components/Icons';
import { canPerformAction, LimitReason } from './services/usageLimits';
import { extractTextFromPdfBase64, extractTextFromPdfFile } from './services/textExtraction';
import { looksLikeVideoUrl, isSupportedVideoUrl } from './utils/videoUrlUtils';
import { UnsupportedLinkModal } from './components/UnsupportedLinkModal';
import { PageSelectorModal, PageSelection } from './components/PageSelectorModal';
import { extractPdfPages, getPdfPageCount } from './services/pdfPageExtractor';
import { buildStudyGuideMarkdown, getMarkdownFilename } from './services/markdownExport';
import { exportGuidePdf } from './services/guidePdfExport';

// IDs de admin que podem usar qualquer link sem restrição
const ADMIN_USER_IDS = ['9e067f66-6452-48f5-a85a-3bfa8b8aa500', 'ac8ee945-5443-416e-b9fe-d0266915e44d'];
const PRIMARY_SOURCE_CONTEXT_CHAR_LIMIT = 100_000;
const REVIEW_NOTIFICATION_STORAGE_KEY = 'neurostudy_review_notifications_v1';

type SaveStatus = {
    state: 'idle' | 'saving' | 'saved' | 'error';
    retryable?: boolean;
    message?: string;
    updatedAt?: number;
};

const getEndOfTodayTimestamp = () => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return end.getTime();
};

const getLocalDateKey = (timestamp: number) => {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getReviewDisplayTitle = (study: StudySession) => studyTitle(study);

export function AppContent({ onReload }: { onReload: () => void }) {
    const { user, loading, signOut, isPaid, planName, limits, canCreateStudy, usage, isAdmin: isAdminFromProfile } = useAuth();
    const { settings, updateSettings } = useSettings();
    const isAdmin = Boolean(isAdminFromProfile || (user?.id && ADMIN_USER_IDS.includes(user.id)));
    // Estado da view - começa como 'app' se usuário logado
    const [view, setView] = useState<'landing' | 'app'>('app');

    // Permite usuário logado acessar landing (3 cards) ou app
    const effectiveView = !user ? 'landing' : view;
    const [folders, setFolders] = useState<Folder[]>([]);
    const [studies, setStudies] = useState<StudySession[]>([]);
    const [activeStudyId, setActiveStudyId] = useState<string | null>(null);
    const [targetFolderId, setTargetFolderId] = useState<string>('root-neuro');

    const handleRequestNewStudy = (folderId: string) => {
        if (!isOnboardingComplete) {
            setShowOnboarding(true);
            return;
        }

        setTargetFolderId(folderId);
        setActiveStudyId(null);
        setDraftTitle('');
        setSelectedMode(folderId === 'root-pareto' ? StudyMode.PARETO : StudyMode.NORMAL);
        setView('app');
    };

    // ATUALIZADO: Adicionadas as abas 'map' e 'connections'
    const [activeTab, setActiveTab] = useState<'sources' | 'guide' | 'slides' | 'quiz' | 'flashcards' | 'map' | 'connections'>('sources');

    const scrollArea = useRef<HTMLDivElement>(null);
    useEffect(() => { scrollArea.current?.scrollTo({ top: 0, behavior: 'instant' }); }, [activeTab, activeStudyId]);

    const [draftTitle, setDraftTitle] = useState('');
    const [inputText, setInputText] = useState('');
    const [inputType, setInputType] = useState<InputType>(InputType.TEXT);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [selectedMode, setSelectedMode] = useState<StudyMode>(StudyMode.NORMAL);
    const [quickInputMode, setQuickInputMode] = useState<'none' | 'text'>('none');
    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const [editTitleInput, setEditTitleInput] = useState('');
    const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
    const [editSourceName, setEditSourceName] = useState('');
    const [previewSource, setPreviewSource] = useState<StudySource | null>(null);
    const [showMethodologyModal, setShowMethodologyModal] = useState(false);
    const [showReviewScheduler, setShowReviewScheduler] = useState(false);
    const [showNotifications, setShowNotifications] = useState(false);
    const [showSearchModal, setShowSearchModal] = useState(false);
    const [headerActionsOpen, setHeaderActionsOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const initialOnboardingComplete = hasCompletedOnboarding();
    const [isOnboardingComplete, setIsOnboardingComplete] = useState(initialOnboardingComplete);
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [isOnboardingLoading, setIsOnboardingLoading] = useState(false);
    const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
    const [usageLimit, setUsageLimit] = useState<{ isOpen: boolean; reason: LimitReason | null }>({ isOpen: false, reason: null });
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [initialSettingsTab, setInitialSettingsTab] = useState<'search' | 'productivity' | 'account'>('search');
    const [processingState, setProcessingState] = useState<ProcessingState>({ isLoading: false, error: null, step: 'idle' });
    const generationPending = useRef(false);
    const [confirmation, setConfirmation] = useState<{ title: string; message: string; action: string; run: () => void } | null>(null);
    useLayoutEffect(() => {
        if (processingState.isLoading || processingState.error || processingState.notice) scrollArea.current?.scrollTo({ top: 0, behavior: 'instant' });
    }, [processingState.isLoading, processingState.error, processingState.notice]);

    const [saveStatus, setSaveStatus] = useState<SaveStatus>({ state: 'idle' });
    const [showUnsupportedLinkModal, setShowUnsupportedLinkModal] = useState(false);

    // Page Selector Modal states
    const [showPageSelectorModal, setShowPageSelectorModal] = useState(false);
    const [pendingPdfFile, setPendingPdfFile] = useState<{ file: File; type: InputType; mode: StudyMode; isPareto: boolean; isBook: boolean } | null>(null);
    // Estado para PDF pendente ao adicionar fonte DENTRO de um estudo existente
    const [pendingSourceFile, setPendingSourceFile] = useState<{ file: File } | null>(null);
    const [showSourcePageModal, setShowSourcePageModal] = useState(false);

    // Refs precisam ser declarados antes de qualquer return condicional
    const sessionRef = useRef<StudyPersistence | null>(null);
    const [dataLoading, setDataLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const retryCount = useRef(0);
    const activeIdRef = useRef(activeStudyId);
    useLayoutEffect(() => { activeIdRef.current = activeStudyId; }, [activeStudyId]);
    const saveSequenceRef = useRef(0);
    const hasLoadedRef = useRef<boolean>(false); // Flag para prevenir save antes do load
    const studiesRef = useRef<StudySession[]>([]);
    const foldersRef = useRef<Folder[]>([]);
    const paretoInputRef = useRef<HTMLInputElement>(null);
    const bookInputRef = useRef<HTMLInputElement>(null);
    const notifiedReviewKeysRef = useRef<Record<string, string>>({});

    const persistSnapshot = async (nextStudies = studiesRef.current, nextFolders = foldersRef.current, reason: 'auto' | 'critical' | 'retry' = 'auto') => {
        const session = sessionRef.current;
        if (!hasLoadedRef.current || !session || session.userId !== user?.id) return;
        const sequence = ++saveSequenceRef.current;
        setSaveStatus({ state: 'saving', message: 'Salvando estudo...', updatedAt: Date.now() });
        let result;
        try {
            result = await session.save({ studies: nextStudies, folders: nextFolders }, reason === 'retry');
        } catch {
            result = { localSaved: false, cloudSaved: false, retryable: false, error: 'Dados inválidos. Baixe uma cópia agora.' };
        }
        if (sessionRef.current !== session || sequence !== saveSequenceRef.current) return;

        if (result.cloudSaved) {
            acknowledgeCheckpointDrafts(session.userId, nextStudies);
            retryCount.current = 0;
            setSaveStatus({ state: 'saved', message: 'Salvo na nuvem', updatedAt: Date.now() });
            return;
        }

        setSaveStatus({ state: 'error', retryable: result.retryable, updatedAt: Date.now(),
            message: (result.localSaved ? 'Cópia local salva. ' : 'Sem cópia local desta edição! Baixe agora antes de sair. ') + result.error });
    };

    useEffect(() => {
        if (!saveStatus.retryable || saveStatus.state !== 'error') return;
        const session = sessionRef.current;
        const sequence = saveSequenceRef.current;
        const retry = () => {
            if (sessionRef.current !== session || sequence !== saveSequenceRef.current) return;
            retryCount.current += 1;
            void persistSnapshot(studiesRef.current, foldersRef.current, 'retry');
        };
        const timer = window.setTimeout(retry, Math.min(60000, 2500 * 2 ** Math.min(5, retryCount.current)));
        window.addEventListener('online', retry);
        return () => { window.clearTimeout(timer); window.removeEventListener('online', retry); };
    }, [saveStatus]);

    const setStudiesAndPersist = (nextStudies: StudySession[], reason: 'auto' | 'critical' = 'critical') => {
        studiesRef.current = nextStudies;
        setStudies(nextStudies);
        void persistSnapshot(nextStudies, foldersRef.current, reason);
    };

    const setFoldersAndPersist = (nextFolders: Folder[], reason: 'auto' | 'critical' = 'critical') => {
        foldersRef.current = nextFolders;
        setFolders(nextFolders);
        void persistSnapshot(studiesRef.current, nextFolders, reason);
    };

    // TODOS os useEffect precisam vir antes de qualquer return condicional
    useEffect(() => {
        let cancelled = false;

        if (loading) return () => {
            cancelled = true;
        };

        if (!user?.id) {
            setIsOnboardingLoading(false);
            setIsOnboardingComplete(false);
            setShowOnboarding(false);
            return () => {
                cancelled = true;
            };
        }

        const syncOnboardingProfile = async () => {
            setIsOnboardingLoading(true);
            const profile = await loadProfile(user.id);
            if (cancelled) return;

            let completed = Boolean(profile?.hasCompletedOnboarding);
            try { completed ||= localStorage.getItem(`neurostudy:welcome:${user.id}`) === '1'; } catch { /* Optional local preference. */ }
            setIsOnboardingComplete(completed);
            setShowOnboarding(!completed);
            setIsOnboardingLoading(false);
        };

        syncOnboardingProfile();

        return () => {
            cancelled = true;
        };
    }, [loading, user?.id]);

    useEffect(() => {
        hasLoadedRef.current = false;
        if (!user?.id) { setDataLoading(false); return; }
        const session = createStudySession(user.id);
        sessionRef.current = session;
        setDataLoading(true);
        setLoadError('');
        void session.load().then(data => {
            if (sessionRef.current !== session) return;
            studiesRef.current = data.studies;
            foldersRef.current = data.folders;
            setStudies(restoreCheckpointDrafts(session.userId, data.studies));
            setFolders(data.folders);
            hasLoadedRef.current = true;
            setDataLoading(false);
            setSaveStatus({ state: 'idle' });
            if (data.studies.length) setView('app');
        }).catch(error => {
            if (sessionRef.current !== session) return;
            console.error('[library.load]', error);
            setLoadError('Não foi possível carregar os estudos. Confira a conexão.');
            setDataLoading(false);
        });
        return () => {
            hasLoadedRef.current = false;
            sessionRef.current = null;
            session.dispose();
        };
    }, [user?.id]);

    useLayoutEffect(() => {
        const session = sessionRef.current;
        if (!hasLoadedRef.current || !session || session.userId !== user?.id) return;
        // Loading and critical saves already assigned both refs. Only debounce other edits.
        if (studiesRef.current === studies && foldersRef.current === folders) return;
        studiesRef.current = studies;
        foldersRef.current = folders;
        const sequence = ++saveSequenceRef.current;
        setSaveStatus({ state: 'saving', message: 'Sincronizando estudos...' });
        void session.backup({ studies, folders }).then(saved => {
            if (!saved && session === sessionRef.current && sequence === saveSequenceRef.current)
                setSaveStatus({ state: 'saving', message: 'Sem cópia local. Aguarde a nuvem.' });
        });
        const timer = setTimeout(() => { void persistSnapshot(studies, folders, 'auto'); }, 500);
        return () => clearTimeout(timer);
    }, [studies, folders, user?.id]);

    useEffect(() => {
        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!processingState.isLoading && saveStatus.state !== 'saving' && saveStatus.state !== 'error') return;
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [saveStatus.state, processingState.isLoading]);

    useEffect(() => {
        if (!settings.notifications.reviewReminders) return;
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

        const endOfToday = getEndOfTodayTimestamp();
        const dueToday = studies.filter(study => study.nextReviewDate && study.nextReviewDate <= endOfToday);
        if (dueToday.length === 0) return;

        let notifiedKeys = notifiedReviewKeysRef.current;
        if (Object.keys(notifiedKeys).length === 0) {
            try {
                notifiedKeys = JSON.parse(localStorage.getItem(REVIEW_NOTIFICATION_STORAGE_KEY) || '{}') as Record<string, string>;
                notifiedReviewKeysRef.current = notifiedKeys;
            } catch (error) {
                console.warn('[Reviews] Falha ao ler notificações já emitidas:', error);
                notifiedKeys = {};
                notifiedReviewKeysRef.current = notifiedKeys;
            }
        }

        let changed = false;
        dueToday.forEach(study => {
            if (!study.nextReviewDate) return;
            const reviewDateKey = getLocalDateKey(study.nextReviewDate);
            if (notifiedKeys[study.id] === reviewDateKey) return;

            const title = getReviewDisplayTitle(study);
            try {
                const notification = new Notification('Revisão do NeuroStudy', {
                    body: `${title} está na Central das Revisões. Clique para abrir o roteiro.`,
                    tag: `neurostudy-review-${study.id}-${reviewDateKey}`,
                });
                notification.onclick = () => {
                    window.focus();
                    setActiveStudyId(study.id);
                    setActiveTab(study.guide ? 'guide' : 'sources');
                };

                notifiedKeys[study.id] = reviewDateKey;
                changed = true;
            } catch (error) {
                console.warn('[Reviews] Falha ao emitir notificação de revisão:', error);
            }
        });

        if (changed) {
            try {
                localStorage.setItem(REVIEW_NOTIFICATION_STORAGE_KEY, JSON.stringify(notifiedKeys));
            } catch (error) {
                console.warn('[Reviews] Falha ao salvar notificações emitidas:', error);
            }
        }
    }, [studies, settings.notifications.reviewReminders]);

    useEffect(() => {
        setProcessingState(previous => previous.error || previous.notice ? { isLoading: false, error: null, step: 'idle' } : previous);
        setIsEditingTitle(false);
        setEditTitleInput('');
        setIsMobileMenuOpen(false);
        setEditingSourceId(null);
    }, [activeStudyId]);

    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    if (isInfoPage(path)) return <PublicPage path={path} />;

    // Se estiver carregando a sessão/perfil, mostra um loading bonito
    if (loading || (Boolean(user) && (isOnboardingLoading || dataLoading))) {
        return (
            <div className="min-h-screen bg-paper flex flex-col items-center justify-center gap-4">
                <div className="bg-white p-4 rounded-2xl shadow-xl shadow-indigo-100/50">
                    <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
                </div>
                <p className="text-slate-400 font-bold animate-pulse">Sincronizando neurônios...</p>
            </div>
        );
    }

    // Se não houver usuário, redireciona para o login
    if (!user) {
        return Capacitor.isNativePlatform() || path === '/entrar' ? <LoginPage /> : <PublicPage path="/" />;
    }

    if (loadError) {
        return <div className="min-h-screen bg-paper flex flex-col items-center justify-center p-6 gap-4 text-center">
            <h1 className="text-xl font-bold">Seus estudos ainda não foram carregados</h1>
            <ActionError message={loadError + ' O salvamento está pausado para proteger seus estudos.'} onRetry={onReload} />
            <StudyBackups userId={user.id} />
        </div>;
    }

    const library = visibleLibrary({ studies, folders });
    const restoreCopies = (recovered: StudySnapshot) => {
        const merged = importAsCopies({ studies: studiesRef.current, folders: foldersRef.current }, recovered);
        studiesRef.current = merged.studies;
        foldersRef.current = merged.folders;
        setStudies(merged.studies);
        setFolders(merged.folders);
        setView('app');
        void persistSnapshot(merged.studies, merged.folders, 'critical');
    };
    const backupControls = <StudyBackups userId={user.id} snapshot={{ studies, folders }} onRestore={saveStatus.state === 'error' ? undefined : restoreCopies} />;
    const saveErrorBanner = saveStatus.state === 'error' && <div role="alert" className="bg-amber-50 text-amber-900 border-b border-amber-200 p-4">
        <p>{saveStatus.message}</p>
        <div className="flex flex-wrap gap-4 mt-2">
            <button className="underline font-bold" onClick={() => downloadStudyBackup({ studies: studiesRef.current, folders: foldersRef.current }, user.id)}>Baixar cópia atual</button>
            {saveStatus.retryable && <button className="underline" onClick={() => void persistSnapshot(studiesRef.current, foldersRef.current, 'retry')}>Tentar sincronizar agora</button>}
            <button className="underline" onClick={() => {
                if (window.confirm('Guarde uma cópia antes de continuar. Reabrir carrega a versão da nuvem. Edições sem cópia local serão perdidas. Continuar?')) onReload();
            }}>Reabrir estudos da nuvem</button>
        </div>
    </div>;

    const activeStudy = studies.find(s => s.id === activeStudyId) || null;
    const isParetoStudy = activeStudy?.mode === StudyMode.PARETO;

    const mission = activeStudy?.guide ? missionProgress(activeStudy) : null;
    const totalCheckpoints = activeStudy?.guide?.checkpoints?.length || 0;
    const completedCheckpoints = activeStudy?.guide?.checkpoints?.filter(c => c.completed).length || 0;
    const isGuideComplete = totalCheckpoints > 0 && totalCheckpoints === completedCheckpoints;
    const dueReviewsCount = studies.filter(s => s.nextReviewDate && s.nextReviewDate <= getEndOfTodayTimestamp()).length;

    const openUsageLimitModal = (reason: LimitReason) => setUsageLimit({ isOpen: true, reason });
    const closeUsageLimitModal = () => setUsageLimit({ isOpen: false, reason: null });

    const handleViewPlans = () => {
        setShowSubscriptionModal(true);
        closeUsageLimitModal();
    };

    const handleRemoveSources = () => {
        setActiveTab('sources');
        closeUsageLimitModal();
    };

    const getSourceTextLength = (source: StudySource) => {
        if (source.textContent) return source.textContent.length;
        if (source.type === InputType.PDF) return extractTextFromPdfBase64(source.content).length;
        return (source.content || '').length;
    };

    const getPrimarySourceContextLength = (source: StudySource) => {
        return (source.textContent || source.content || '').length;
    };

    const buildPdfPageSelectionMetadata = async (
        originalFile: File,
        processedFile: File,
        pageSelection?: PageSelection
    ): Promise<PdfPageSelectionMetadata> => {
        const [originalPageCount, processedPageCount] = await Promise.all([
            getPdfPageCount(originalFile).catch(() => undefined),
            getPdfPageCount(processedFile).catch(() => undefined)
        ]);
        const selectedPages = pageSelection?.parsedPages ? [...pageSelection.parsedPages] : undefined;
        const selectedPageCount = selectedPages?.length || processedPageCount || originalPageCount;

        return {
            mode: pageSelection?.mode || 'all',
            pageRanges: pageSelection?.pageRanges,
            selectedPages,
            selectedPageCount,
            originalPageCount,
            processedPageCount,
            isPageSelectionApplied: Boolean(pageSelection && pageSelection.mode !== 'all' && selectedPages?.length)
        };
    };

    const getPdfSelectionLabel = (source: StudySource) => {
        const metadata = source.pdfPageSelection;
        if (!metadata) return null;
        const count = metadata.processedPageCount || metadata.selectedPageCount || metadata.originalPageCount;
        if (metadata.mode === 'all' || !metadata.isPageSelectionApplied) {
            return `PDF completo${count ? `: ${count} pág.` : ''}`;
        }
        return `PDF recortado${count ? `: ${count} pág.` : ''}${metadata.pageRanges ? ` • ${metadata.pageRanges}` : ''}`;
    };

    const handleSplitRoadmap = () => {
        if (!activeStudy) return;
        const sources = activeStudy.sources;
        if (sources.length < 2) return;

        const parts = splitStudy(activeStudy, getSourceTextLength);
        if (!parts.length) return;
        setStudiesAndPersist([...studiesRef.current, ...parts]);
        setActiveStudyId(parts[0].id);
        setActiveTab('sources');
        closeUsageLimitModal();
    };

    const getMediaDurationMinutes = (file: File): Promise<number | null> => {
        return new Promise((resolve) => {
            const url = URL.createObjectURL(file);
            const media = document.createElement('video');
            media.preload = 'metadata';
            media.onloadedmetadata = () => {
                const duration = Number.isFinite(media.duration) ? media.duration : 0;
                URL.revokeObjectURL(url);
                resolve(duration ? Math.ceil(duration / 60) : null);
            };
            media.onerror = () => {
                URL.revokeObjectURL(url);
                resolve(null);
            };
            media.src = url;
        });
    };



    const handleGoToHome = () => { setIsMobileMenuOpen(false); setActiveStudyId(null); setView('landing'); };

    const createFolder = (name: string, parentId?: string, description?: string) => {
        const newFolder: Folder = { id: crypto.randomUUID(), name, parentId };
        if (description && description.trim().length > 0) {
            newFolder.description = description.trim();
        }
        setFoldersAndPersist([...foldersRef.current, newFolder], 'critical');
        return newFolder.id;
    };

    const renameFolder = (id: string, newName: string, description?: string) => {
        const nextFolders = foldersRef.current.map(f => {
            if (f.id !== id) return f;
            const next: Folder = { ...f, name: newName };
            if (description === undefined) {
                // signature legada: não mexe na descrição existente.
                return next;
            }
            const trimmed = description.trim();
            if (trimmed.length > 0) {
                next.description = trimmed;
            } else {
                delete next.description;
            }
            return next;
        });
        setFoldersAndPersist(nextFolders, 'critical');
    };

    const getFolderModuleContext = (folderId?: string) => {
        if (!folderId) return undefined;
        const foldersById = new Map(folders.map(folder => [folder.id, folder]));
        const chain: Folder[] = [];
        const visited = new Set<string>();
        let current = foldersById.get(folderId);

        while (current && !visited.has(current.id)) {
            visited.add(current.id);
            chain.push(current);
            current = current.parentId ? foldersById.get(current.parentId) : undefined;
        }

        const context = chain
            .flatMap(folder => {
                const description = folder.description?.trim();
                return description ? [`${folder.name}: ${description}`] : [];
            })
            .join('\n');

        return context || undefined;
    };

    const canDelete = () => {
        if (saveStatus.state === 'error' || saveStatus.state === 'saving' || processingState.isLoading) {
            alert('Aguarde a conclusão da geração e da sincronização antes de excluir.');
            return false;
        }
        return true;
    };
    const deleteFolder = (id: string) => {
        const current = { studies: studiesRef.current, folders: foldersRef.current };
        const folder = current.folders.find(f => f.id === id);
        if (!folder || !canDelete()) return;
        const next = withoutFolder(current, id);
        if (!window.confirm('Mover “' + folder.name + '” para a lixeira por 30 dias? Inclui ' +
            (current.folders.length - next.folders.length - 1) + ' subpasta(s) e ' +
            (current.studies.length - next.studies.length) + ' estudo(s).')) return;
        foldersRef.current = next.folders;
        setFolders(next.folders);
        setStudiesAndPersist(next.studies);
        if (!next.studies.some(s => s.id === activeStudyId)) setActiveStudyId(null);
        if (!validDestination(next.folders, targetFolderId)) setTargetFolderId('root-neuro');
    };
    const moveFolder = (folderId: string, targetParentId: string | undefined) => {
        const target = targetParentId ?? 'root-neuro';
        if (!validDestination(foldersRef.current, target, folderId)) {
            alert('Escolha uma pasta fora desta árvore. Uma pasta não pode ficar dentro de si mesma ou de uma subpasta.');
            return;
        }
        setFoldersAndPersist(foldersRef.current.map(f => f.id === folderId ? { ...f, parentId: target } : f));
    };
    const moveStudy = (studyId: string, targetFolderId: string) => {
        const nextStudies = studiesRef.current.map(s => s.id === studyId ? { ...s, folderId: targetFolderId, updatedAt: Date.now() } : s);
        setStudiesAndPersist(nextStudies, 'critical');
    };

    const createStudy = (folderId: string, title: string, mode: StudyMode = selectedMode, isBook: boolean = false, titleIsCustom = false) => {
        // Verificação de limite de roteiros
        if (!canCreateStudy()) {
            openUsageLimitModal('monthly_limit');
            return null;
        }

        const newStudy: StudySession = {
            id: crypto.randomUUID(), folderId, title, titleIsCustom, sources: [], mode, isBook,
            guide: null, slides: null, quiz: null, flashcards: null, createdAt: Date.now(), updatedAt: Date.now(),
            reviewStep: 0
        };
        setStudiesAndPersist([...studiesRef.current, newStudy], 'critical');
        setActiveStudyId(newStudy.id);
        setActiveTab('sources');
        setSelectedMode(mode);
        return newStudy;
    };

    const deleteStudy = (id: string) => {
        const target = studiesRef.current.find(s => s.id === id);
        if (!target || !canDelete() || !window.confirm('Mover “' + target.title + '” para a lixeira por 30 dias?')) return;
        const nextStudies = studiesRef.current.filter(s => s.id !== id);
        setStudiesAndPersist(nextStudies, 'critical');
        if (activeStudyId === id) setActiveStudyId(null);
    };
    const updateStudyGuide = (studyId: string, newGuide: StudyGuide) => {
        const nextStudies = studiesRef.current.map(s => s.id === studyId ? { ...s, guide: newGuide, updatedAt: Date.now() } : s);
        setStudiesAndPersist(nextStudies, 'critical');
    };
    const updateStudyMode = (studyId: string, mode: StudyMode) => {
        const nextStudies = studiesRef.current.map(s => s.id === studyId ? { ...s, mode: mode, updatedAt: Date.now() } : s);
        setStudiesAndPersist(nextStudies, 'critical');
    };
    const handleSaveTitle = () => {
        if (activeStudyId && editTitleInput.trim()) {
            const nextStudies = studiesRef.current.map(s => s.id === activeStudyId ? { ...s, title: editTitleInput.trim(), titleIsCustom: true, guide: s.guide && { ...s.guide, title: editTitleInput.trim() }, updatedAt: Date.now() } : s);
            setStudiesAndPersist(nextStudies, 'critical');
        }
        setIsEditingTitle(false);
    };
    const reportProcessingError = (error: unknown, message: string, retry: () => void) => {
        console.error('[study.action]', error);
        setProcessingState({ isLoading: false, error: error instanceof PublicRequestError ? error.message : message, retry, step: 'idle' });
    };

    const addSourceToStudy = async (options?: { bypassUnsupportedUrlCheck?: boolean }) => {
        try {
            await addSource(options);
        } catch (error) {
            reportProcessingError(error, 'Não conseguimos ler a fonte. Confira o arquivo ou link e tente novamente.', () => void addSourceToStudy(options));
        }
    };

    const addSource = async (options?: { bypassUnsupportedUrlCheck?: boolean }) => {
        if (!activeStudyId || !activeStudy) return;

        // Verificação de limite de fontes por roteiro (admin bypassa)
        const maxSources = limits.sources_per_study;
        if (!isAdmin && activeStudy.sources.length >= maxSources) {
            openUsageLimitModal('too_many_sources');
            return;
        }

        let content = ''; let mimeType = ''; let name = ''; let finalType = inputType;
        let textContent: string | undefined;
        let durationMinutes: number | undefined;
        if (inputType === InputType.TEXT || inputType === InputType.DOI || inputType === InputType.URL) {
            if (!inputText.trim()) return;

            // NOVO: Validação de links de vídeo não suportados
            if (inputType === InputType.URL) {
                const urlLooksLikeVideo = looksLikeVideoUrl(inputText);
                const urlIsSupported = isSupportedVideoUrl(inputText);

                // Se parece ser vídeo mas não é YouTube/Vimeo, bloquear (exceto admin)
                if (urlLooksLikeVideo && !urlIsSupported && !isAdmin && !options?.bypassUnsupportedUrlCheck) {
                    setShowUnsupportedLinkModal(true);
                    return;
                }
            }

            // Verificação de limite de páginas para texto (Free: 30 pág ~ 75.000 chars)
            const maxChars = limits.pages_per_source * 2500;
            if (!isAdmin && inputText.length > maxChars) {
                alert(`Texto muito longo! Seu plano suporta até ${limits.pages_per_source} páginas (aprox. ${maxChars.toLocaleString()} caracteres).`);
                return;
            }

            content = inputText; mimeType = 'text/plain';
            textContent = content;
            if (inputType === InputType.DOI) name = `DOI: ${inputText.slice(0, 20)}...`;
            else if (inputType === InputType.URL) name = `Link: ${inputText.slice(0, 30)}...`;
            else name = `Nota de Texto ${new Date().toLocaleTimeString()}`;
        } else {
            if (!selectedFile) return;

            // INTERCEPTAÇÃO: Se for PDF, mostrar modal de seleção de páginas
            if (inputType === InputType.PDF && selectedFile.type.includes('pdf')) {
                setPendingSourceFile({ file: selectedFile });
                setShowSourcePageModal(true);
                return; // Parar aqui - processamento continua após escolha no modal
            }

            // Lógica de Transcrição Automática para Vídeo/Áudio
            if (inputType === InputType.VIDEO) {
                const detectedMinutes = await getMediaDurationMinutes(selectedFile);
                const minutes = detectedMinutes ?? limits.youtube_minutes_per_video;
                const youtubeCheck = canPerformAction(planName, usage, [], 'youtube', { youtubeMinutes: minutes, isAdmin });
                if (!youtubeCheck.allowed) {
                    openUsageLimitModal(youtubeCheck.reason || 'monthly_limit');
                    return;
                }

                setProcessingState({ isLoading: true, error: null, step: 'transcribing' });
                try {
                    // Otimização: Upload direto do arquivo binário (sem converter para base64 antes)
                    // Isso permite arquivos gigantes (60min+) sem travar o navegador e é muito mais rápido.
                    // 1. Upload para IA (para gerar URI)
                    const { fileUri, fileName } = await uploadFileForTranscription(selectedFile, selectedFile.type, minutes);
                    // 2. Transcrever
                    const transcript = await transcribeMedia(fileUri, fileName, selectedFile.type, minutes);

                    // 3. Salvar como Fonte de TEXTO
                    content = transcript;
                    mimeType = 'text/plain';
                    name = `[Transcrição] ${selectedFile.name}`;
                    finalType = InputType.TEXT; // Muda para Texto pois agora é uma transcrição

                    textContent = transcript;
                    durationMinutes = minutes;

                    setProcessingState({ isLoading: false, error: null, step: 'idle' });
                } catch (err: any) {
                    if (isUsageLimitError(err)) {
                        openUsageLimitModal(err.reason as LimitReason);
                        setProcessingState({ isLoading: false, error: null, step: 'idle' });
                        return;
                    }
                    reportProcessingError(err, 'Não conseguimos transcrever o arquivo. Tente enviá-lo novamente ou adicione a transcrição como texto.', () => void addSourceToStudy(options));
                    return;
                }
            } else {
                const base64Content = await fileToBase64(selectedFile);
                content = base64Content; mimeType = selectedFile.type; name = selectedFile.name;
                if (inputType === InputType.PDF) {
                    if (name.toLowerCase().endsWith('.epub')) finalType = InputType.EPUB;
                    else if (name.toLowerCase().endsWith('.mobi')) finalType = InputType.MOBI;
                    if (finalType === InputType.PDF) {
                        const extracted = await extractTextFromPdfFile(selectedFile) || extractTextFromPdfBase64(base64Content);
                        if (extracted) {
                            // Limite de páginas removido - permite PDF de qualquer tamanho
                            textContent = extracted;
                        }
                    }
                }
            }
        }
        const isFirstSource = (!activeStudy?.sources || activeStudy.sources.length === 0);
        const newSource: StudySource = { id: crypto.randomUUID(), type: finalType, name, content, textContent, durationMinutes, mimeType, dateAdded: Date.now(), isPrimary: isFirstSource };
        const nextStudies = studiesRef.current.map(s => {
            if (s.id === activeStudyId) return { ...s, sources: [...s.sources, newSource], updatedAt: Date.now() };
            return s;
        });
        setStudiesAndPersist(nextStudies, 'critical');
        setInputText(''); setSelectedFile(null);
    };

    const handleSetPrimarySource = (sourceId: string) => {
        if (!activeStudyId) return;
        setStudies(prev => prev.map(s => {
            if (s.id === activeStudyId) {
                return {
                    ...s,
                    sources: s.sources.map(src => ({ ...src, isPrimary: src.id === sourceId }))
                };
            }
            return s;
        }));
    };

    const handleAddSearchSource = (name: string, content: string, type: InputType) => {
        if (!activeStudyId || !activeStudy) return;
        if (!isAdmin && activeStudy.sources.length >= limits.sources_per_study) {
            openUsageLimitModal('too_many_sources');
            return;
        }
        const newSource: StudySource = {
            id: crypto.randomUUID(), type, name, content, textContent: content, mimeType: 'text/plain', dateAdded: Date.now()
        };
        const nextStudies = studiesRef.current.map(s => {
            if (s.id === activeStudyId) return { ...s, sources: [...s.sources, newSource], updatedAt: Date.now() };
            return s;
        });
        setStudiesAndPersist(nextStudies, 'critical');
    };

    const removeSource = (sourceId: string) => { if (!activeStudyId) return; setStudies(prev => prev.map(s => { if (s.id === activeStudyId) return { ...s, sources: s.sources.filter(src => src.id !== sourceId) }; return s; })); };
    const handleStartRenamingSource = (source: StudySource) => { setEditingSourceId(source.id); setEditSourceName(source.name); };
    const handleSaveSourceRename = () => { if (!activeStudyId || !editingSourceId) return; setStudies(prev => prev.map(s => { if (s.id === activeStudyId) return { ...s, sources: s.sources.map(src => src.id === editingSourceId ? { ...src, name: editSourceName } : src) }; return s; })); setEditingSourceId(null); setEditSourceName(''); };

    const handleQuickStart = async (content: string | File, type: InputType, mode: StudyMode = StudyMode.NORMAL, autoGenerate: boolean = false, isBook: boolean = false, pageSelection?: PageSelection) => {
        if (!isOnboardingComplete) {
            setShowOnboarding(true);
            return;
        }

        // Usa targetFolderId do estado se não for especificação especial
        // Isso preserva a pasta customizada onde o usuário estava
        let effectiveFolderId = targetFolderId;
        if (isBook && targetFolderId !== 'root-books' && !folders.find(f => f.id === targetFolderId)) {
            effectiveFolderId = 'root-books';
        } else if (mode === StudyMode.PARETO && targetFolderId !== 'root-pareto' && !folders.find(f => f.id === targetFolderId)) {
            effectiveFolderId = 'root-pareto';
        } else if (targetFolderId === 'root-neuro' || targetFolderId === 'root-books' || targetFolderId === 'root-pareto') {
            // Se está em pasta root, mantém lógica original
            if (isBook) effectiveFolderId = 'root-books';
            else if (mode === StudyMode.PARETO) effectiveFolderId = 'root-pareto';
        }
        // Se está em pasta customizada, mantém essa pasta

        // Se for PDF com seleção de páginas específicas, extrai antes
        let processedFile = content;
        const originalPdfFile = content instanceof File && type === InputType.PDF ? content : null;
        if (originalPdfFile && (pageSelection?.mode === 'range' || pageSelection?.mode === 'visual') && pageSelection.parsedPages && pageSelection.parsedPages.length > 0) {
            try {
                console.log(`📄 Extraindo ${pageSelection.parsedPages.length} páginas: ${pageSelection.pageRanges}`);
                processedFile = await extractPdfPages(originalPdfFile, pageSelection.parsedPages);
                console.log(`✅ PDF reduzido: ${originalPdfFile.name} → ${(processedFile as File).name}`);
            } catch (error) {
                console.error('Erro ao extrair páginas:', error);
                alert('Não consegui recortar o PDF selecionado. Nada foi enviado ainda. Tente novamente ou use todas as páginas.');
                return;
            }
        }

        const fileName = processedFile instanceof File ? processedFile.name : 'Novo Estudo';
        let title = isBook ? `Livro: ${fileName}` : mode === StudyMode.PARETO ? `Pareto 80/20: ${fileName}` : `Estudo: ${fileName}`;

        if (!canCreateStudy()) { openUsageLimitModal('monthly_limit'); return; }

        try {
            let sourceContent = ''; let mimeType = 'text/plain'; let name = ''; let textContent: string | undefined;
            let quickSourceType = type;
            let durationMinutes: number | undefined;
            let pdfPageSelection: PdfPageSelectionMetadata | undefined;
            if (processedFile instanceof File) {
                name = processedFile.name;
                if (type === InputType.VIDEO) {
                    const detectedMinutes = await getMediaDurationMinutes(processedFile);
                    const minutes = detectedMinutes ?? limits.youtube_minutes_per_video;
                    const youtubeCheck = canPerformAction(planName, usage, [], 'youtube', { youtubeMinutes: minutes, isAdmin });
                    if (!youtubeCheck.allowed) {
                        openUsageLimitModal(youtubeCheck.reason || 'monthly_limit');
                        return;
                    }

                    setProcessingState({ isLoading: true, error: null, step: 'transcribing' });
                    try {
                        const { fileUri, fileName } = await uploadFileForTranscription(processedFile, processedFile.type, minutes);
                        const transcript = await transcribeMedia(fileUri, fileName, processedFile.type, minutes);
                        sourceContent = transcript;
                        textContent = transcript;
                        mimeType = 'text/plain';
                        name = `[Transcrição] ${processedFile.name}`;
                        quickSourceType = InputType.TEXT;
                        durationMinutes = minutes;
                        setProcessingState({ isLoading: false, error: null, step: 'idle' });
                    } catch (err: any) {
                        if (isUsageLimitError(err)) {
                            openUsageLimitModal(err.reason as LimitReason);
                            setProcessingState({ isLoading: false, error: null, step: 'idle' });
                            return;
                        }
                        throw err;
                    }
                } else {
                    sourceContent = await fileToBase64(processedFile); mimeType = processedFile.type;
                    if (type === InputType.PDF) {
                        const originalPageNumbers = pageSelection?.mode !== 'all' ? pageSelection?.parsedPages : undefined;
                        const extracted = await extractTextFromPdfFile(processedFile, originalPageNumbers) || extractTextFromPdfBase64(sourceContent);
                        if (extracted) textContent = extracted;
                        if (originalPdfFile) {
                            pdfPageSelection = await buildPdfPageSelectionMetadata(originalPdfFile, processedFile, pageSelection);
                        }
                    }
                }
            } else {
                sourceContent = processedFile; textContent = processedFile;
                if (type === InputType.DOI) name = 'DOI Link'; else if (type === InputType.URL) name = 'Website Link'; else name = 'Texto Colado';
            }

            const newStudy = createStudy(effectiveFolderId, title, mode, isBook);
            if (!newStudy) return;
            const newSource: StudySource = { id: crypto.randomUUID(), type: quickSourceType, name, content: sourceContent, textContent, durationMinutes, mimeType, dateAdded: Date.now(), isPrimary: true, pdfPageSelection };
            const nextStudies = studiesRef.current.map(s => {
                if (s.id === newStudy.id) return { ...s, sources: [newSource], updatedAt: Date.now() };
                return s;
            });
            setStudiesAndPersist(nextStudies, 'critical');

            setQuickInputMode('none'); setInputText(''); setView('app');
            if (autoGenerate) {
                const folderContext = getFolderModuleContext(effectiveFolderId);
                setTimeout(() => handleGenerateGuideForStudy(newStudy.id, [newSource], mode, isBook, folderContext), 100);
            }
        } catch (error) {
            setView('app');
            reportProcessingError(error, 'Não conseguimos preparar a fonte. Confira o arquivo ou tente novamente.', () => void handleQuickStart(content, type, mode, autoGenerate, isBook, pageSelection));
        }
    };

    const handleParetoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            let type = InputType.TEXT;
            if (file.type.includes('pdf')) type = InputType.PDF;
            else if (file.name.endsWith('.epub')) type = InputType.EPUB;
            else if (file.name.endsWith('.mobi')) type = InputType.MOBI;
            else if (file.type.includes('video') || file.type.includes('audio')) type = InputType.VIDEO;
            else if (file.type.includes('image')) type = InputType.IMAGE;

            // Se for PDF, mostra modal de seleção de páginas
            if (type === InputType.PDF) {
                setPendingPdfFile({ file, type, mode: StudyMode.PARETO, isPareto: true, isBook: false });
                setShowPageSelectorModal(true);
            } else {
                handleQuickStart(file, type, StudyMode.PARETO, true, false);
            }
        }
        // Limpa o input para permitir reupload do mesmo arquivo
        e.target.value = '';
    };

    const handleBookUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            let type = InputType.PDF;
            if (file.name.endsWith('.epub')) type = InputType.EPUB;
            if (file.name.endsWith('.mobi')) type = InputType.MOBI;

            // Se for PDF, mostra modal de seleção de páginas
            if (type === InputType.PDF) {
                setPendingPdfFile({ file, type, mode: StudyMode.NORMAL, isPareto: false, isBook: true });
                setShowPageSelectorModal(true);
            } else {
                handleQuickStart(file, type, StudyMode.NORMAL, false, true);
            }
        }
        // Limpa o input para permitir reupload do mesmo arquivo
        e.target.value = '';
    };

    // Handler para confirmação de seleção de páginas
    const handlePageSelectionConfirm = (selection: PageSelection) => {
        if (pendingPdfFile) {
            const { file, type, mode, isPareto, isBook } = pendingPdfFile;
            // Por enquanto, ignora a seleção de páginas e processa o arquivo todo
            // TODO: Implementar extração de páginas específicas no backend
            handleQuickStart(file, type, mode, isPareto, isBook, selection);
            setPendingPdfFile(null);
            setShowPageSelectorModal(false);
        }
    };

    // Handler para seleção de páginas ao adicionar fonte DENTRO de um estudo
    const handleSourcePageConfirm = async (selection: PageSelection) => {
        setShowSourcePageModal(false);
        try {
            await addPdfSelection(selection);
        } catch (error) {
            reportProcessingError(error, 'Não conseguimos preparar as páginas selecionadas. Confira o PDF e tente novamente.', () => void handleSourcePageConfirm(selection));
        }
    };

    const addPdfSelection = async (selection: PageSelection) => {
        if (!pendingSourceFile || !activeStudyId || !activeStudy) return;

        let fileToProcess = pendingSourceFile.file;

        // Se selecionou páginas específicas, extrai antes
        if ((selection.mode === 'range' || selection.mode === 'visual') && selection.parsedPages && selection.parsedPages.length > 0) {
            fileToProcess = await extractPdfPages(pendingSourceFile.file, selection.parsedPages);
        }

        const pdfPageSelection = await buildPdfPageSelectionMetadata(pendingSourceFile.file, fileToProcess, selection);

        // Processa o PDF (igual ao fluxo original)
        const base64Content = await fileToBase64(fileToProcess);
        const originalPageNumbers = selection.mode !== 'all' ? selection.parsedPages : undefined;
        const extracted = await extractTextFromPdfFile(fileToProcess, originalPageNumbers) || extractTextFromPdfBase64(base64Content);

        const isFirstSource = (!activeStudy.sources || activeStudy.sources.length === 0);
        const newSource: StudySource = {
            id: crypto.randomUUID(),
            type: InputType.PDF,
            name: fileToProcess.name,
            content: base64Content,
            textContent: extracted || undefined,
            mimeType: 'application/pdf',
            dateAdded: Date.now(),
            isPrimary: isFirstSource,
            pdfPageSelection
        };

        const nextStudies = studiesRef.current.map(s => {
            if (s.id === activeStudyId) return { ...s, sources: [...s.sources, newSource], updatedAt: Date.now() };
            return s;
        });
        setStudiesAndPersist(nextStudies, 'critical');

        // Limpa estados
        setPendingSourceFile(null);
        setShowSourcePageModal(false);
        setSelectedFile(null);
    };

    const fileToBase64 = (file: File): Promise<string> => { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.readAsDataURL(file); reader.onload = () => { const result = reader.result as string; const base64 = result.split(',')[1]; resolve(base64); }; reader.onerror = (error) => reject(error); }); };

    const handleExportGuidePdf = async () => {
        if (!activeStudy?.guide) return;
        try {
            await exportGuidePdf(activeStudy.guide);
        } catch (e) {
            reportProcessingError(e, 'Não conseguimos exportar o PDF. Confira se o download está liberado e tente novamente.', () => void handleExportGuidePdf());
        }
    };

    const handleExportGuideMarkdown = () => {
        if (!activeStudy?.guide) return;
        try {
            const guide = activeStudy.guide;
            const markdown = buildStudyGuideMarkdown(guide);
            const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = getMarkdownFilename(guide.title);
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (e) {
            reportProcessingError(e, 'Não conseguimos exportar o arquivo. Confira se o download está liberado e tente novamente.', handleExportGuideMarkdown);
        }
    };

    const handleGenerateGuideForStudy = async (studyId: string, sources: StudySource[], mode: StudyMode, isBook: boolean, moduleContext?: string, acceptedTruncation = false) => {
        // ADMIN BYPASS
        if (generationPending.current) return;
        const original = studiesRef.current.find(s => s.id === studyId);
        const session = sessionRef.current;
        if (!original || !session || !hasLoadedRef.current) {
            reportProcessingError(null, 'O estudo ainda não está disponível. Abra-o novamente e tente gerar o roteiro.', handleGenerateGuide);
            return;
        }
        const roadmapCheck = canPerformAction(planName, usage, sources, 'roadmap', { isAdmin });

        if (!roadmapCheck.allowed) {
            openUsageLimitModal(roadmapCheck.reason || 'monthly_limit');
            return;
        }

        // Encontra a fonte primária para definir o passo inicial (transcribing vs analyzing)
        const primarySource = sources.find(s => s.isPrimary) || sources[0];
        const primarySourceLength = primarySource ? getPrimarySourceContextLength(primarySource) : 0;
        if (!acceptedTruncation && primarySourceLength > PRIMARY_SOURCE_CONTEXT_CHAR_LIMIT) {
            const advice = primarySource?.type === InputType.VIDEO
                ? 'Para não perder o final da fala do professor, divida a transcrição em estudos menores.'
                : 'O restante da fonte ficará de fora. Para cobrir o material completo, divida-o em estudos menores.';
            setConfirmation({
                title: 'Gerar com parte da fonte?',
                message: `O roteiro usará os primeiros ${PRIMARY_SOURCE_CONTEXT_CHAR_LIMIT.toLocaleString('pt-BR')} caracteres da fonte principal. ${advice}`,
                action: 'Gerar com esse trecho',
                run: () => void handleGenerateGuideForStudy(studyId, sources, mode, isBook, moduleContext, true),
            });
            return;
        }
        const isVideo = primarySource?.type === InputType.VIDEO;
        const isBinary = sources.some(s => s.type === InputType.PDF || s.type === InputType.EPUB || s.type === InputType.MOBI); // Simplificação

        generationPending.current = true;
        setProcessingState({ isLoading: true, error: null, step: isVideo ? 'transcribing' : 'analyzing' });
        const progressTimer = setTimeout(() => { setProcessingState(prev => ({ ...prev, step: 'generating' })); }, 3500);
        try {

            // ATENÇÃO: Agora passamos o ARRAY de fontes para o geminiService
            const guide = await generateStudyGuide(sources, mode, isBinary, isBook, moduleContext);

            if (sessionRef.current !== session || !hasLoadedRef.current) return;
            if (guide.sourceGrounded && !guide.coreConcepts?.length && !guide.supportConcepts?.length &&
                !guide.checkpoints?.length && !guide.bookChapters?.some(chapter => chapter.coreConcepts?.length || chapter.supportConcepts?.length)) {
                setProcessingState({ isLoading: false, error: null, step: 'idle',
                    notice: { message: 'As fontes não ofereceram trechos verificáveis suficientes para montar um roteiro. Confira as fontes ou tente gerar de novo.',
                        previousContent: Boolean(original.guide) },
                    retry: () => void handleGenerateGuideForStudy(studyId, sources, mode, isBook, moduleContext, acceptedTruncation) });
                return;
            }
            const generated = withGeneratedGuide(studiesRef.current, original, guide);
            setStudiesAndPersist(generated.studies);
            setProcessingState({ isLoading: false, error: null, step: 'idle' });
            if (activeIdRef.current === studyId) {
                setActiveStudyId(generated.result.id);
                setActiveTab('guide');
            }
        } catch (err) {
            if (sessionRef.current !== session) return;
            if (isUsageLimitError(err)) {
                openUsageLimitModal(err.reason as LimitReason);
                setProcessingState({ isLoading: false, error: null, step: 'idle' });
                return;
            }
            reportProcessingError(err, 'Não foi possível gerar o roteiro agora. Suas fontes foram salvas.',
                () => void handleGenerateGuideForStudy(studyId, sources, mode, isBook, moduleContext, acceptedTruncation));
        } finally {
            generationPending.current = false;
            clearTimeout(progressTimer);
            setProcessingState(previous => previous.isLoading ? { isLoading: false, error: null, step: 'idle' } : previous);
        }
    };

    const handleGenerateGuide = () => {
        if (generationPending.current) return;
        const study = studiesRef.current.find(item => item.id === activeIdRef.current);
        if (!study?.sources.length) {
            setActiveTab('sources');
            reportProcessingError(null, 'Adicione uma fonte na aba Fontes para gerar o roteiro.', handleGenerateGuide);
            return;
        }
        const run = () => void handleGenerateGuideForStudy(study.id, study.sources, study.mode, Boolean(study.isBook), getFolderModuleContext(study.folderId));
        if (study.guide || study.quiz?.length || study.slides?.length || study.flashcards?.length) {
            setConfirmation({ title: 'Regenerar roteiro?', message: 'O novo roteiro será salvo como uma nova versão. Seu estudo, suas respostas e suas revisões atuais continuarão na biblioteca.', action: 'Gerar nova versão', run });
        } else run();
    };

    const handleGenerateFormat = <T,>(
        format: 'slides' | 'quiz' | 'flashcards', label: string,
        request: (study: StudySession, guide: StudyGuide) => Promise<T[]>,
        update: (study: StudySession, items: T[]) => Partial<StudySession>,
    ) => {
        const studyId = activeIdRef.current;
        const previousContent = Boolean(studiesRef.current.find(study => study.id === studyId)?.[format]?.length);
        const run = async () => {
            if (generationPending.current) return;
            const study = studiesRef.current.find(item => item.id === studyId);
            const guide = study?.guide;
            const session = sessionRef.current;
            if (!study || !guide || !session) {
                reportProcessingError(null, 'Gere ou abra o roteiro deste estudo antes de criar atividades.', () => void run());
                return;
            }
            if (format === 'slides' && !isPaid) {
                setShowSubscriptionModal(true);
                return;
            }
            if (format !== 'slides') {
                const check = canPerformAction(planName, usage, study.sources, format, { textInput: JSON.stringify(guide), isAdmin });
                if (!check.allowed) {
                    openUsageLimitModal(check.reason || 'monthly_tokens_exhausted');
                    return;
                }
            }
            generationPending.current = true;
            setProcessingState({ isLoading: true, error: null, step: format });
            try {
                const items = await request(study, guide);
                if (sessionRef.current !== session) return;
                if (!items.length) {
                    setProcessingState({ isLoading: false, error: null, step: 'idle',
                        notice: { message: `O roteiro não ofereceu material suficiente para gerar ${label}. Adicione fontes ao estudo ou tente novamente.`, previousContent },
                        retry: () => void run() });
                    return;
                }
                const next = studiesRef.current.map(item => item.id === studyId ? { ...item, ...update(item, items), updatedAt: Date.now() } : item);
                setStudiesAndPersist(next);
            } catch (error) {
                if (sessionRef.current !== session) return;
                if (isUsageLimitError(error)) openUsageLimitModal(error.reason as LimitReason);
                else {
                    reportProcessingError(error, `Não foi possível gerar ${label} agora. Tente novamente em instantes.`, () => void run());
                    setProcessingState(previous => ({ ...previous, previousContent }));
                }
            } finally {
                generationPending.current = false;
                setProcessingState(previous => previous.isLoading ? { isLoading: false, error: null, step: 'idle' } : previous);
            }
        };
        if (previousContent) {
            setConfirmation({ title: `Regenerar ${label}?`, message: 'O material atual só será substituído quando a nova geração tiver sucesso.', action: 'Gerar nova versão', run: () => void run() });
        } else void run();
    };

    const handleGenerateSlides = () => handleGenerateFormat('slides', 'slides',
        (_, guide) => generateSlides(guide), (_, slides) => ({ slides }));
    const handleGenerateQuiz = (config?: Parameters<typeof generateQuiz>[2]) => handleGenerateFormat('quiz', 'quiz',
        (study, guide) => generateQuiz({ ...guide, flashcards: study.flashcards ?? undefined }, study.mode || StudyMode.NORMAL, config),
        (study, quiz) => ({ quiz, quizPractice: undefined, practiceCapacity: practiceCapacity(study, quiz.length) }));
    const handleGenerateFlashcards = () => handleGenerateFormat('flashcards', 'flashcards',
        (study, guide) => generateFlashcards({ ...guide, quiz: study.quiz ?? undefined }),
        (study, flashcards) => ({ flashcards, practiceCapacity: practiceCapacity(study, 0, flashcards.length) }));

    const handleClearQuiz = () => {
        const id = activeIdRef.current;
        if (!id) return;
        setConfirmation({ title: 'Limpar o quiz?', message: 'As questões e as respostas deste quiz serão removidas.', action: 'Limpar quiz',
            run: () => setStudiesAndPersist(studiesRef.current.map(study => study.id === id
                ? { ...study, practiceCapacity: practiceCapacity(study), quiz: null, quizPractice: undefined, updatedAt: Date.now() } : study)) });
    };
    const handleStartSession = () => {
        if (!isOnboardingComplete) {
            setShowOnboarding(true);
            return;
        }

        const isBook = targetFolderId === 'root-books';
        const isPareto = targetFolderId === 'root-pareto';
        const mode = isPareto ? StudyMode.PARETO : selectedMode;
        const name = draftTitle.trim();
        const existing = studiesRef.current.find(study => study.folderId === targetFolderId &&
            !hasStudyName(study) && !study.sources.length && !study.guide);

        if (!existing) {
            createStudy(targetFolderId, name || 'Novo Estudo', mode, isBook, Boolean(name));
            return;
        }

        setStudiesAndPersist(studiesRef.current.map(study => study.id === existing.id
            ? { ...study, title: name || study.title, titleIsCustom: Boolean(name), mode, isBook, updatedAt: Date.now() }
            : study));
        setActiveStudyId(existing.id);
        setActiveTab('sources');
    };

    const finishWelcome = () => {
        try { localStorage.setItem(`neurostudy:welcome:${user.id}`, '1'); } catch { /* Optional local preference. */ }
        setIsOnboardingComplete(true);
        setShowOnboarding(false);
    };

    const openExampleStudy = () => {
        const existing = studiesRef.current.find(study => study.isExample);
        if (existing) {
            setActiveStudyId(existing.id);
        } else {
            const now = Date.now();
            const example: StudySession = {
                id: crypto.randomUUID(), folderId: 'root-neuro', title: EXAMPLE_GUIDE.title,
                titleIsCustom: true, isExample: true, mode: StudyMode.NORMAL, guide: EXAMPLE_GUIDE,
                sources: [{
                    id: crypto.randomUUID(), name: EXAMPLE_SOURCE_NAME, type: InputType.TEXT,
                    content: EXAMPLE_SOURCE, textContent: EXAMPLE_SOURCE, dateAdded: now, isPrimary: true,
                }],
                slides: null, quiz: null, flashcards: null, createdAt: now, updatedAt: now, reviewStep: 0,
            };
            setStudiesAndPersist([...studiesRef.current, example]);
            setActiveStudyId(example.id);
        }
        setActiveTab(existing && !existing.guide ? 'sources' : 'guide');
        setView('app');
        finishWelcome();
    };
    const handleFolderExam = (fid: string) => {
        // Feature "Provão" (Folder Exam) placeholder
        alert('🚀 Provão Geral: Em breve você poderá gerar simulados de pastas inteiras! Estamos finalizando esta IA.');
    };

    const handleOpenStudyGuide = (studyId: string) => {
        const study = studies.find(s => s.id === studyId);
        setActiveStudyId(studyId);
        setActiveTab(study?.guide ? 'guide' : 'sources');
    };

    const handleMarkReviewDone = (studyId: string) => {
        const next = studiesRef.current.map(study => {
            if (study.id !== studyId) return study;
            const dates = (study.reviewDates ?? (study.nextReviewDate ? [study.nextReviewDate] : [])).slice(1);
            return { ...study, reviewDates: dates, nextReviewDate: dates[0], updatedAt: Date.now() };
        });
        setStudiesAndPersist(next);
    };

    const openGoogleCalendar = (title: string, date: Date) => {
        const start = new Date(date);
        start.setHours(9, 0, 0, 0);
        const end = new Date(date);
        end.setHours(10, 0, 0, 0);

        const format = (d: Date) => d.toISOString().replace(/-|:|\.\d\d\d/g, "");

        const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`Revisão: ${title}`)}&dates=${format(start)}/${format(end)}&details=${encodeURIComponent("Revisão espaçada recomendada pelo NeuroStudy Architect. O roteiro também fica salvo na Central das Revisões do NeuroStudy.")}&sf=true&output=xml`;

        window.open(url, '_blank');
    };

    const ensureReviewReminderNotification = async () => {
        if (typeof Notification === 'undefined') return;
        let permission = Notification.permission;
        if (permission === 'default') {
            permission = await Notification.requestPermission();
        }
        if (permission === 'granted' && !settings.notifications.reviewReminders) {
            updateSettings({ notifications: { ...settings.notifications, reviewReminders: true } });
        }
    };

    const handleInitialSchedule = (studyId: string) => {
        const study = studies.find(s => s.id === studyId);
        if (study) {
            setActiveStudyId(studyId);
            setShowReviewScheduler(true);
        }
    };

    const handleSnoozeReview = (studyId: string) => {
        const tomorrow = dateAfterDays(1);
        const next = studiesRef.current.map(study => {
            if (study.id !== studyId) return study;
            const dates = [tomorrow, ...(study.reviewDates ?? []).slice(1)].sort((a, b) => a - b);
            return { ...study, nextReviewDate: dates[0], reviewDates: dates, updatedAt: Date.now() };
        });
        setStudiesAndPersist(next);
    };

    const handleDeleteReview = (studyId: string) => {
        setStudiesAndPersist(studiesRef.current.map(study => study.id === studyId
            ? { ...study, nextReviewDate: undefined, reviewDates: [], updatedAt: Date.now() } : study));
    };

    const handleScheduleReview = (dates: number[], openCalendar = false) => {
        if (!activeStudy || !dates.length) return;
        setStudiesAndPersist(studiesRef.current.map(study => study.id === activeStudy.id
            ? { ...study, nextReviewDate: dates[0], reviewDates: dates, updatedAt: Date.now() } : study));
        void ensureReviewReminderNotification();
        if (openCalendar) openGoogleCalendar(getReviewDisplayTitle(activeStudy), new Date(dates[0]));
    };

    if (effectiveView === 'landing') {
        return (
            <div className="min-h-screen bg-paper flex flex-col font-sans text-ink">
                <header className="px-8 py-6 flex justify-between items-center bg-white border-b border-gray-200">
                    <div className="flex items-center gap-2">
                        <NeuroLogo size={40} className="text-indigo-600" />
                        <span className="font-extrabold text-slate-900 tracking-tight text-xl">NeuroStudy</span>
                        {isCloudMode() && <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-green-50 text-green-600 border border-green-100 uppercase tracking-wider">Cloud Sync</span>}
                    </div>
                    <button onClick={() => setView('app')} className="text-gray-500 hover:text-indigo-600 font-medium text-sm transition-colors">Entrar no Painel →</button>
                    {backupControls}
                </header>
                {saveErrorBanner}

                <main className="flex-1 flex flex-col items-center justify-center p-6 text-center animate-fade-in">
                    <div className="max-w-5xl mx-auto space-y-12">
                        <div className="space-y-4">
                            <span className="inline-block py-1 px-3 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold uppercase tracking-widest border border-indigo-100">IA + Neurociência</span>
                            <div className="flex justify-center mb-8"><NeuroLogo size={130} className="drop-shadow-2xl" /></div>
                            <h1 className="text-4xl md:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">Escolha como estudar</h1>
                        </div>

                        <div className="flex flex-col md:flex-row items-center justify-center gap-6">
                            <button onClick={() => setView('app')} className="group relative flex flex-col items-start p-6 bg-white hover:bg-indigo-50 border-2 border-gray-200 hover:border-indigo-200 rounded-2xl transition-all w-full md:w-80 shadow-sm hover:shadow-xl hover:-translate-y-1">
                                <div className="bg-indigo-100 p-3 rounded-xl text-indigo-600 mb-4 group-hover:scale-110 transition-transform"><Layers className="w-8 h-8" /></div>
                                <h3 className="text-lg font-bold text-gray-900">Método NeuroStudy</h3>
                                <p className="text-sm text-gray-500 mt-2 text-left flex-1">Acesso completo. Pastas, roteiros, flashcards e professor virtual.</p>
                                <span className="mt-4 w-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center gap-1 px-4 py-3 rounded-lg group-hover:bg-indigo-700 transition-colors">Iniciar <ChevronRight className="w-4 h-4" /></span>
                            </button>

                            <div className="relative group w-full md:w-80">
                                <input type="file" ref={bookInputRef} className="hidden" onChange={handleBookUpload} accept=".pdf,.epub,.mobi" />
                                <button
                                    onClick={() => isPaid ? bookInputRef.current?.click() : setShowSubscriptionModal(true)}
                                    className={`relative flex flex-col items-start p-6 bg-white border-2 rounded-2xl transition-all w-full shadow-sm overflow-hidden ${isPaid ? 'hover:bg-orange-50 border-orange-100 hover:border-orange-200 hover:shadow-xl hover:-translate-y-1' : 'border-gray-200 opacity-80'}`}
                                >
                                    {/* Lock overlay for free users */}
                                    {!isPaid && (
                                        <div className="absolute inset-0 bg-white/60 backdrop-blur-[2px] z-10 flex items-center justify-center">
                                            <div className="bg-gray-900/80 text-white px-3 py-2 rounded-full flex items-center gap-2 text-sm font-bold shadow-lg">
                                                <Lock className="w-4 h-4" />
                                                Starter / Pro
                                            </div>
                                        </div>
                                    )}
                                    <div className="absolute top-0 left-0 w-1 h-full bg-orange-500"></div>
                                    <div className="bg-orange-100 p-3 rounded-xl text-orange-600 mb-4 group-hover:scale-110 transition-transform"><BookOpen className="w-8 h-8" /></div>
                                    <h3 className="text-lg font-bold text-gray-900">Resumo de Livros</h3>
                                    <p className="text-sm text-gray-500 mt-2 text-left flex-1">Analise livros inteiros. Modos Sobrevivência, Normal e Hard.</p>
                                    <span className={`mt-4 w-full font-bold text-sm flex items-center justify-center gap-1 px-4 py-3 rounded-lg transition-colors ${isPaid ? 'bg-orange-500 text-white group-hover:bg-orange-600' : 'bg-gray-300 text-gray-600'}`}>
                                        {isPaid ? 'Iniciar' : '🔒 Assinar'} <ChevronRight className="w-4 h-4" />
                                    </span>
                                </button>
                            </div>

                            <div className="relative group w-full md:w-80">
                                <input type="file" ref={paretoInputRef} className="hidden" onChange={handleParetoUpload} accept=".pdf, video/*, audio/*, image/*, .epub, .mobi" />
                                <button
                                    onClick={() => isPaid ? paretoInputRef.current?.click() : setShowSubscriptionModal(true)}
                                    className={`relative flex flex-col items-start p-6 bg-white border-2 rounded-2xl transition-all w-full shadow-sm overflow-hidden ${isPaid ? 'hover:bg-red-50 border-red-100 hover:border-red-200 hover:shadow-xl hover:-translate-y-1' : 'border-gray-200 opacity-80'}`}
                                >
                                    {/* Lock overlay for free users */}
                                    {!isPaid && (
                                        <div className="absolute inset-0 bg-white/60 backdrop-blur-[2px] z-10 flex items-center justify-center">
                                            <div className="bg-gray-900/80 text-white px-3 py-2 rounded-full flex items-center gap-2 text-sm font-bold shadow-lg">
                                                <Lock className="w-4 h-4" />
                                                Starter / Pro
                                            </div>
                                        </div>
                                    )}
                                    <div className="absolute top-0 left-0 w-1 h-full bg-red-500"></div>
                                    <div className="bg-red-100 p-3 rounded-xl text-red-600 mb-4 group-hover:scale-110 transition-transform"><Target className="w-8 h-8" /></div>
                                    <h3 className="text-lg font-bold text-gray-900">Método Pareto 80/20</h3>
                                    <p className="text-sm text-gray-500 mt-2 text-left flex-1">Extração Rápida. Ideal para consultas ágeis e tirar dúvidas pontuais.</p>
                                    <span className={`mt-4 w-full font-bold text-sm flex items-center justify-center gap-1 px-4 py-3 rounded-lg transition-colors ${isPaid ? 'bg-red-600 text-white group-hover:bg-red-700' : 'bg-gray-300 text-gray-600'}`}>
                                        {isPaid ? 'Iniciar' : '🔒 Assinar'} <ChevronRight className="w-4 h-4" />
                                    </span>
                                </button>
                            </div>
                        </div>
                    </div>
                </main>
                <footer className="py-6 text-center border-t border-gray-200 bg-white">
                    <p className="text-sm text-gray-500 font-medium">Desenvolvido por <span className="text-gray-900 font-bold">Bruno Alexandre</span></p>
                    <div className="mt-2"><span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-600 border border-indigo-100 uppercase tracking-wider">Versão Beta</span></div>
                </footer>
                {showSubscriptionModal && <SubscriptionModal isOpen onClose={() => setShowSubscriptionModal(false)} />}
            </div>
        );
    }

    return (
        <div className="flex h-[100dvh] bg-paper dark:bg-stone-900 font-sans text-ink dark:text-stone-100 overflow-hidden animate-in fade-in duration-500">
            <Sidebar
                folders={library.folders} studies={library.studies} activeStudyId={activeStudyId}
                pendingChanges={saveStatus.state === 'saving' || saveStatus.state === 'error' || processingState.isLoading}
                onSelectStudy={id => { setActiveStudyId(id); setActiveTab(studiesRef.current.find(study => study.id === id)?.guide ? 'guide' : 'sources'); }} onCreateFolder={createFolder}
                onRenameFolder={renameFolder} onCreateStudy={createStudy}
                onDeleteStudy={deleteStudy} onDeleteFolder={deleteFolder}
                onMoveFolder={moveFolder} onMoveStudy={moveStudy}
                onOpenMethodology={() => setShowMethodologyModal(true)}
                onFolderExam={handleFolderExam} onRequestNewStudy={handleRequestNewStudy}
                onGoToHome={handleGoToHome}
                isOpen={isMobileMenuOpen}
                onClose={() => setIsMobileMenuOpen(false)}
            />

            <div className="flex min-w-0 flex-1 flex-col h-full overflow-hidden relative">
                <header className="relative z-20 shrink-0 border-b border-stone-200 bg-white px-3 py-2 dark:border-stone-700 dark:bg-stone-900 sm:px-5">
                    <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap sm:gap-3">
                        <button type="button" aria-label="Abrir biblioteca" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-stone-700 hover:bg-stone-100 dark:text-stone-100 md:hidden" onClick={() => setIsMobileMenuOpen(true)}><Menu className="h-6 w-6" /></button>
                        <div className="order-last min-w-0 basis-full py-1 sm:order-none sm:flex-1 sm:basis-auto">
                            {activeStudy ? (
                                <>
                                    {isEditingTitle ? (
                                        <input autoFocus aria-label="Nome do estudo" maxLength={160} value={editTitleInput} onChange={event => setEditTitleInput(event.target.value)}
                                            onBlur={handleSaveTitle} onKeyDown={event => { if (event.key === 'Enter') handleSaveTitle(); }}
                                            className="min-h-10 w-full rounded border border-teal-600 bg-transparent px-2 text-lg font-bold" />
                                    ) : (
                                        <h1 className="text-base font-bold leading-snug sm:text-xl">
                                            <button type="button" className="flex min-h-8 max-w-full items-start gap-2 rounded text-left"
                                                title={studyTitle(activeStudy)}
                                                onClick={() => { setEditTitleInput(studyTitle(activeStudy)); setIsEditingTitle(true); }}>
                                                <span className="min-w-0 [overflow-wrap:anywhere]">{studyTitle(activeStudy)}</span><Edit aria-label="Renomear" className="mt-1 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
                                            </button>
                                        </h1>
                                    )}
                                    <p className="text-xs text-stone-600 dark:text-stone-300">{studyModeLabel(activeStudy)} · {new Date(activeStudy.createdAt || activeStudy.updatedAt).toLocaleDateString('pt-BR')}</p>
                                </>
                            ) : <h1 className="pt-2 text-lg font-bold">Biblioteca</h1>}
                        </div>
                        <div className="relative ml-auto flex shrink-0 items-center gap-1">
                <ChatWidget
                    studyId={activeStudy?.id}
                    studyGuide={activeStudy?.guide || null}
                    sources={activeStudy?.sources || []}
                    onUsageLimit={openUsageLimitModal}
                    onApplyGuideEdit={activeStudy ? (updatedGuide) => updateStudyGuide(activeStudy.id, updatedGuide) : undefined}
                />

                            <button type="button" aria-label="Central de revisões" aria-expanded={showNotifications}
                                className="relative grid h-11 w-11 place-items-center rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800"
                                onClick={() => { setShowNotifications(!showNotifications); setHeaderActionsOpen(false); }}>
                                <Bell className="h-5 w-5" />
                                {dueReviewsCount > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-red-600" />}
                            </button>
                            <button type="button" aria-expanded={headerActionsOpen} aria-controls="study-actions" aria-label="Mais ações do estudo"
                                className="grid h-11 w-11 place-items-center rounded-lg border border-stone-200 text-xl font-bold hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
                                onClick={() => { setHeaderActionsOpen(!headerActionsOpen); setShowNotifications(false); }}>⋯</button>
                        </div>
                    </div>
                    {headerActionsOpen && (
                        <>
                            <button type="button" aria-label="Fechar ações" tabIndex={-1} className="fixed inset-0 z-30 cursor-default" onClick={() => setHeaderActionsOpen(false)} />
                            <div id="study-actions" onKeyDown={event => { if (event.key === 'Escape') setHeaderActionsOpen(false); }}
                                className="absolute right-3 top-full z-40 w-72 max-w-[calc(100vw-1.5rem)] space-y-1 rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-900 shadow-xl">
                                {activeStudy && <button type="button" onClick={() => { setHeaderActionsOpen(false); setShowReviewScheduler(true); }} className="block min-h-11 w-full rounded-lg px-3 text-left font-semibold hover:bg-stone-100">Agendar revisão</button>}
                                <button type="button" onClick={() => { setHeaderActionsOpen(false); setInitialSettingsTab('productivity'); setShowSettingsModal(true); }} className="block min-h-11 w-full rounded-lg px-3 text-left hover:bg-stone-100">Foco e Pomodoro</button>
                                <button type="button" onClick={() => { setHeaderActionsOpen(false); setInitialSettingsTab('search'); setShowSettingsModal(true); }} className="block min-h-11 w-full rounded-lg px-3 text-left hover:bg-stone-100">Configurações</button>
                                <div className="flex flex-wrap items-center gap-3 border-t border-stone-200 pt-2">{backupControls}<UsageBadge /></div>
                            </div>
                        </>
                    )}
                    {showNotifications && (
                        <>
                            <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)}></div>
                            <NotificationCenter studies={studies} onSelectStudy={handleOpenStudyGuide} onClose={() => setShowNotifications(false)}
                                onMarkDone={handleMarkReviewDone} onSnooze={handleSnoozeReview} onDeleteReview={handleDeleteReview} onEditReview={handleInitialSchedule} />
                        </>
                    )}
                    {(saveStatus.state === 'saving' || saveStatus.state === 'saved') &&
                        <p role="status" className="ml-12 text-xs font-medium text-stone-600 dark:text-stone-300 md:ml-0">{saveStatus.message}</p>}
                </header>
                {saveErrorBanner}

                <div ref={scrollArea} className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-900 px-4 pb-24 md:px-8">

                    {processingState.error && <ActionError message={processingState.error}
                        onRetry={processingState.retry}
                        dismissLabel={processingState.previousContent ? 'Voltar ao conteúdo anterior' : undefined}
                        onDismiss={() => setProcessingState({ isLoading: false, error: null, step: 'idle' })} />}
                    {processingState.notice && <div role="status" className="mx-auto mb-4 mt-3 max-w-4xl rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                        <p>{processingState.notice.message}</p>
                        {processingState.notice.previousContent && <p className="mt-1">O conteúdo anterior continua disponível.</p>}
                        <div className="flex flex-wrap gap-4">
                            <button type="button" className="min-h-11 font-bold underline" onClick={processingState.retry}>Gerar novamente</button>
                            <button type="button" className="min-h-11 font-semibold" onClick={() => setProcessingState({ isLoading: false, error: null, step: 'idle' })}>
                                {processingState.notice.previousContent ? 'Voltar ao conteúdo anterior' : 'Fechar aviso'}
                            </button>
                        </div>
                    </div>}

                    {activeStudy ? (
                        processingState.isLoading ? (
                            <div role="status" aria-label="Gerando material de estudo" className="flex items-center justify-center min-h-[50vh]">
                                <ProcessingStatus step={processingState.step} size="large" mode={activeStudy.mode} isBook={activeStudy.isBook} />
                            </div>
                        ) : (
                            activeStudy.isBook && !activeStudy.guide ? (
                                <div className="flex flex-col items-center justify-center min-h-[50vh] animate-fade-in">
                                    <div className="text-center mb-8">
                                        <div className="w-20 h-20 bg-orange-100 text-orange-600 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-sm border border-orange-200">
                                            <BookOpen className="w-10 h-10" />
                                        </div>
                                        <h2 className="text-3xl font-bold text-gray-900 mb-2">Configurar Resumo do Livro</h2>
                                        <p className="text-gray-500 max-w-md mx-auto">Selecione o nível de profundidade que deseja para a análise desta obra.</p>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-4xl w-full px-4">
                                        <button onClick={() => updateStudyMode(activeStudy.id, StudyMode.SURVIVAL)} className={`p-6 rounded-2xl border-2 text-left transition-all hover:-translate-y-1 ${activeStudy.mode === StudyMode.SURVIVAL ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-300' : 'border-gray-200 bg-white hover:border-orange-300'}`}>
                                            <div className="flex items-center gap-3 mb-3">
                                                <div className="p-2 bg-white rounded-lg shadow-sm text-orange-500"><BatteryCharging className="w-6 h-6" /></div>
                                                <h3 className="font-bold text-gray-900">Sobrevivência</h3>
                                            </div>
                                            <p className="text-xs text-gray-600 leading-relaxed mb-2 font-semibold">Foco Absoluto (20/80)</p>
                                            <p className="text-xs text-gray-500 leading-relaxed">Analisa a obra inteira de uma vez para extrair apenas a tese central e os pilares globais.</p>
                                        </button>

                                        <button onClick={() => updateStudyMode(activeStudy.id, StudyMode.NORMAL)} className={`p-6 rounded-2xl border-2 text-left transition-all hover:-translate-y-1 ${activeStudy.mode === StudyMode.NORMAL ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-300' : 'border-gray-200 bg-white hover:border-orange-300'}`}>
                                            <div className="flex items-center gap-3 mb-3">
                                                <div className="p-2 bg-white rounded-lg shadow-sm text-orange-500"><Activity className="w-6 h-6" /></div>
                                                <h3 className="font-bold text-gray-900">Normal</h3>
                                            </div>
                                            <p className="text-xs text-gray-600 leading-relaxed mb-2 font-semibold">Capítulo a Capítulo</p>
                                            <p className="text-xs text-gray-500 leading-relaxed">Extrai os conceitos chave e a aplicação prática de cada parte.</p>
                                        </button>

                                        <button onClick={() => updateStudyMode(activeStudy.id, StudyMode.HARD)} className={`p-6 rounded-2xl border-2 text-left transition-all hover:-translate-y-1 ${activeStudy.mode === StudyMode.HARD ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-300' : 'border-gray-200 bg-white hover:border-orange-300'}`}>
                                            <div className="flex items-center gap-3 mb-3">
                                                <div className="p-2 bg-white rounded-lg shadow-sm text-orange-500"><Rocket className="w-6 h-6" /></div>
                                                <h3 className="font-bold text-gray-900">Hard</h3>
                                            </div>
                                            <p className="text-xs text-gray-600 leading-relaxed mb-2 font-semibold">Deep Dive (Profundo)</p>
                                            <p className="text-xs text-gray-500 leading-relaxed">Análise profunda e hierárquica.</p>
                                        </button>
                                    </div>

                                    <div className="mt-8 w-full max-w-4xl px-4">
                                        <div className="bg-white border border-orange-100 rounded-2xl p-6 shadow-sm">
                                            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-2 mb-4">
                                                <div>
                                                    <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                                        <UploadCloud className="w-5 h-5 text-orange-500" />
                                                        Subir livro
                                                    </h3>
                                                    <p className="text-sm text-gray-500 mt-1">Envie o PDF, EPUB ou MOBI antes de gerar o resumo do livro.</p>
                                                </div>
                                                {activeStudy.sources.length > 0 && (
                                                    <span className="text-[11px] font-bold px-2 py-1 rounded-full bg-green-50 text-green-700 border border-green-200 self-start">
                                                        {activeStudy.sources.length} fonte{activeStudy.sources.length > 1 ? 's' : ''} carregada{activeStudy.sources.length > 1 ? 's' : ''}
                                                    </span>
                                                )}
                                            </div>

                                            {activeStudy.sources.length > 0 && (
                                                <div className="space-y-2 mb-4">
                                                    {activeStudy.sources.map((source, idx) => (
                                                        <div key={source.id} className="flex items-center justify-between gap-3 bg-orange-50/60 border border-orange-100 rounded-xl p-3">
                                                            <button onClick={() => setPreviewSource(source)} className="flex items-center gap-3 min-w-0 text-left flex-1 hover:text-orange-700 transition-colors">
                                                                <div className="w-8 h-8 rounded-full bg-white text-orange-600 flex items-center justify-center font-bold shrink-0 border border-orange-100">{idx + 1}</div>
                                                                <div className="min-w-0">
                                                                    <p className="font-bold text-gray-800 truncate">{source.name}</p>
                                                                    <p className="text-[11px] text-gray-500 uppercase tracking-wider font-bold">{source.type} • Fonte do livro</p>
                                                                </div>
                                                            </button>
                                                            <button onClick={() => removeSource(source.id)} className="text-gray-400 hover:text-red-500 p-2 rounded-lg hover:bg-white" title="Remover livro/fonte">
                                                                <Trash className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            <div className="border-2 border-dashed border-orange-200 rounded-xl p-6 text-center hover:bg-orange-50/50 transition-colors cursor-pointer relative">
                                                <input
                                                    type="file"
                                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                                    onChange={(e) => { setInputType(InputType.PDF); setSelectedFile(e.target.files?.[0] || null); }}
                                                    accept=".pdf,.epub,.mobi"
                                                />
                                                <div className="flex flex-col items-center gap-2 text-gray-500">
                                                    {selectedFile ? (
                                                        <>
                                                            <FileText className="w-8 h-8 text-orange-500" />
                                                            <span className="font-medium text-gray-900">{selectedFile.name}</span>
                                                            <span className="text-xs">Clique para trocar o arquivo</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <UploadCloud className="w-8 h-8 text-orange-400" />
                                                            <span className="font-medium">Clique ou arraste o livro aqui</span>
                                                            <span className="text-xs">Suporta PDF, EPUB e MOBI</span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex flex-col sm:flex-row gap-3 mt-4">
                                                <button onClick={() => addSourceToStudy()} disabled={!selectedFile} className="flex-1 bg-gray-900 text-white px-5 py-3 rounded-xl font-bold hover:bg-black transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                                                    Adicionar livro à lista
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    {activeStudy.sources.length === 0 && <p className="mt-5 text-sm text-stone-700">Adicione uma fonte para gerar o roteiro do livro.</p>}
                                    <button onClick={handleGenerateGuide} disabled={activeStudy.sources.length === 0} className="mt-8 bg-orange-500 text-white px-8 py-4 rounded-xl font-bold text-lg shadow-lg shadow-orange-200 hover:bg-orange-600 hover:-translate-y-1 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:bg-orange-500">
                                        <Play className="w-5 h-5 fill-current" />
                                        {activeStudy.sources.length > 0 ? 'Gerar Resumo do Livro' : 'Suba o livro para gerar'}
                                    </button>
                                </div>
                            ) : (
                                <div className="max-w-5xl mx-auto space-y-6">
                                    <div className="sticky top-0 z-10 flex gap-2 overflow-x-auto bg-slate-50 py-2 scrollbar-thin dark:bg-slate-900" role="navigation" aria-label="Abas do estudo">
                                        <button onClick={() => setActiveTab('sources')} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'sources' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700'}`}><UploadCloud className="w-4 h-4" /> Fontes</button>
                                        <button onClick={() => setActiveTab('guide')} disabled={!activeStudy.guide} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'guide' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50'}`}><FileText className="w-4 h-4" /> Roteiro</button>
                                        {!isParetoStudy && (
                                            <>
                                                <button onClick={() => setActiveTab('slides')} disabled={!activeStudy.guide} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'slides' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50'}`}><Monitor className="w-4 h-4" /> Slides</button>
                                                <button onClick={() => setActiveTab('quiz')} disabled={!activeStudy.guide} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'quiz' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50'}`}>{activeStudy.quiz ? <CheckCircle className="w-4 h-4" /> : <Lock className="w-4 h-4" />} Quiz</button>
                                                <button onClick={() => setActiveTab('flashcards')} disabled={!activeStudy.guide} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'flashcards' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50'}`}>{activeStudy.flashcards ? <Layers className="w-4 h-4" /> : <Lock className="w-4 h-4" />} Flashcards</button>
                                                {/* NOVAS ABAS */}
                                                <button onClick={() => setActiveTab('map')} disabled={!activeStudy.guide} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'map' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50'}`}><Zap className="w-4 h-4" /> Mapa Mental</button>
                                                <button onClick={() => setActiveTab('connections')} disabled={!activeStudy.guide} className={`min-h-11 px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${activeTab === 'connections' ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100' : 'text-gray-500 hover:bg-white hover:text-gray-700 disabled:opacity-50'}`}><Globe className="w-4 h-4" /> Conexões</button>
                                            </>
                                        )}
                                    </div>

                                    {activeTab === 'map' && activeStudy.guide && (
                                        <MindMapView guide={activeStudy.guide} onUpdateGuide={(g) => updateStudyGuide(activeStudy.id, g)} onUsageLimit={openUsageLimitModal} />
                                    )}

                                    {mission && (mission.total > 0 || !!activeStudy.slides?.length) && (
                                        <section aria-label="Progresso da Missão" className="rounded-xl border border-indigo-200 bg-white p-3 text-sm text-indigo-950">
                                            <div className="flex flex-wrap items-center justify-between gap-1 font-semibold">
                                                <span>Progresso da Missão</span>{mission.total > 0 && <span>{mission.percent}% · {mission.done}/{mission.total}</span>}
                                            </div>
                                            {mission.total > 0 && <>
                                                <progress className="mt-1 w-full accent-indigo-700" aria-label="Atividades praticadas" value={mission.done} max={mission.total} />
                                                <p>{mission.checkpointsDone}/{mission.checkpoints} checkpoints · {mission.quizDone}/{mission.questions} questões · {mission.cardsDone}/{mission.cards} cartões</p>
                                                <p className="mt-1 text-xs text-indigo-800">Formatos maiores podem aumentar a meta. Remover ou trocar um material não reduz a meta.</p>
                                            </>}
                                            {!!activeStudy.slides?.length && <p className="mt-1">Slides prontos para consulta</p>}
                                        </section>
                                    )}
                                    {activeTab !== 'map' && <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">
                                        {!activeStudy.guide && <p className="mb-4 text-sm text-stone-700 dark:text-stone-300">Gere o roteiro na aba Fontes para liberar as atividades.</p>}
                                    {activeTab === 'sources' && (
                                            <div className="space-y-6">
                                                {/* ÁREA DE INPUT: Só mostra se NÃO for Pareto COM fonte já adicionada */}
                                                {(!isParetoStudy || activeStudy.sources.length === 0) ? (
                                                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                                                        <h2 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2"><UploadCloud className="w-5 h-5 text-indigo-500" /> Adicionar Conteúdo</h2>
                                                        <div className="flex flex-wrap gap-2 mb-4 bg-gray-50 p-1.5 rounded-xl w-full">
                                                            <button onClick={() => setInputType(InputType.TEXT)} className={`flex-1 min-w-[80px] px-3 py-2 rounded-lg text-sm font-bold transition-all ${inputType === InputType.TEXT ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>Texto</button>
                                                            <button onClick={() => setInputType(InputType.PDF)} className={`flex-1 min-w-[100px] px-3 py-2 rounded-lg text-sm font-bold transition-all ${inputType === InputType.PDF ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>PDF / E-book</button>
                                                            <button onClick={() => setInputType(InputType.VIDEO)} className={`flex-1 min-w-[80px] px-3 py-2 rounded-lg text-sm font-bold transition-all ${inputType === InputType.VIDEO ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>Vídeo</button>
                                                            <button onClick={() => setInputType(InputType.IMAGE)} className={`flex-1 min-w-[100px] px-3 py-2 rounded-lg text-sm font-bold transition-all ${inputType === InputType.IMAGE ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>Img/Caderno</button>
                                                            <button onClick={() => setInputType(InputType.URL)} className={`flex-1 min-w-[80px] px-3 py-2 rounded-lg text-sm font-bold transition-all ${inputType === InputType.URL ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>Link</button>
                                                            <button onClick={() => setInputType(InputType.DOI)} className={`flex-1 min-w-[80px] px-3 py-2 rounded-lg text-sm font-bold transition-all ${inputType === InputType.DOI ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>DOI/Artigo</button>
                                                            <button onClick={() => setShowSearchModal(true)} className={`flex-1 min-w-[120px] px-3 py-2 rounded-lg text-sm font-bold transition-all bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm flex items-center justify-center gap-2`}><Globe className="w-4 h-4" /> Pesquisar Web</button>
                                                        </div>
                                                        {inputType === InputType.URL && (
                                                            <div className="mb-4 bg-indigo-50 text-indigo-800 p-3 rounded-lg text-xs flex items-start gap-2 border border-indigo-100">
                                                                <HelpCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                                                <p><strong>📎 Links públicos:</strong> YouTube, Vimeo, sites e PDFs acessíveis. <strong>Plataformas com login não funcionam</strong> (Hotmart, Udemy, etc.) — para esses casos, faça upload do arquivo ou cole a transcrição. Ao fazer upload, você declara ter direito de uso do material.</p>
                                                            </div>
                                                        )}
                                                        <div className="space-y-4">
                                                            {inputType === InputType.TEXT || inputType === InputType.DOI || inputType === InputType.URL ? (
                                                                <textarea value={inputText} onChange={(e) => setInputText(e.target.value)} className="w-full h-32 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none resize-none font-sans text-sm" placeholder={inputType === InputType.URL ? "Cole o link aqui..." : inputType === InputType.DOI ? "Ex: 10.1038/s41586-020-2649-2" : "Cole suas anotações ou texto aqui..."} />
                                                            ) : (
                                                                <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:bg-gray-50 transition-colors cursor-pointer relative">
                                                                    <input type="file" className="absolute inset-0 opacity-0 cursor-pointer" onChange={(e) => setSelectedFile(e.target.files?.[0] || null)} accept={inputType === InputType.PDF ? ".pdf,.epub,.mobi" : inputType === InputType.VIDEO ? "video/*,audio/*" : "image/*"} />
                                                                    <div className="flex flex-col items-center gap-2 text-gray-500">
                                                                        {selectedFile ? (<><FileText className="w-8 h-8 text-indigo-500" /><span className="font-medium text-gray-900">{selectedFile.name}</span><span className="text-xs">Clique para trocar</span></>) : (<><UploadCloud className="w-8 h-8" /><span className="font-medium">Clique ou arraste o arquivo aqui</span><span className="text-xs">Suporta {inputType === InputType.PDF ? 'PDF, EPUB, MOBI' : inputType === InputType.VIDEO ? 'Vídeo/Áudio' : 'Imagens (Cadernos/Lousas)'}</span></>)}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            <button onClick={() => addSourceToStudy()} disabled={(!inputText && !selectedFile)} className="bg-gray-900 text-white px-6 py-2 rounded-lg font-bold hover:bg-black transition-all disabled:opacity-50 disabled:cursor-not-allowed">Adicionar à Lista</button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    /* CARD DE ARQUIVO PRONTO (Modo Pareto) */
                                                    <div className="bg-green-50 p-6 rounded-xl border border-green-200 text-center animate-in fade-in">
                                                        <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
                                                        <h3 className="text-lg font-bold text-green-800">Arquivo Carregado</h3>
                                                        <p className="text-green-700">O Modo Pareto usa apenas uma fonte principal.</p>
                                                    </div>
                                                )}

                                                {activeStudy.sources.length > 0 && (
                                                    <div className="space-y-4">
                                                        {activeStudy.sources.map((source, idx) => (
                                                            <div key={source.id} className="flex items-center justify-between bg-white p-4 rounded-xl border border-gray-200 shadow-sm animate-in slide-in-from-top-2 group hover:border-indigo-200 transition-colors">
                                                                <div className="flex items-center gap-4 flex-1">
                                                                    <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600 font-bold shrink-0">{idx + 1}</div>
                                                                    <div className="flex-1 min-w-0">
                                                                        {editingSourceId === source.id ? (
                                                                            <div className="flex items-center gap-2"><input autoFocus value={editSourceName} onChange={(e) => setEditSourceName(e.target.value)} onBlur={handleSaveSourceRename} onKeyDown={(e) => e.key === 'Enter' && handleSaveSourceRename()} className="w-full text-sm font-bold text-gray-800 border-b border-indigo-500 outline-none bg-transparent" /></div>
                                                                        ) : (
                                                                            <div className="flex items-center gap-2">
                                                                                <h3 className="font-bold text-gray-800 truncate cursor-pointer hover:text-indigo-600 transition-colors" title="Clique para visualizar" onClick={() => setPreviewSource(source)}>{source.name}</h3>
                                                                                {/* Esconde botão renomear em Pareto */}
                                                                                {!isParetoStudy && <button onClick={() => handleStartRenamingSource(source)} className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-indigo-600 transition-opacity" title="Renomear Fonte"><Edit className="w-3 h-3" /></button>}
                                                                            </div>
                                                                        )}
                                                                        <div className="flex items-center gap-2 mt-1">
                                                                            <button onClick={() => handleSetPrimarySource(source.id)} className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition-colors flex items-center gap-1 border ${source.isPrimary ? 'bg-yellow-100 text-yellow-700 border-yellow-300' : 'bg-gray-100 text-gray-500 border-gray-200 hover:bg-gray-200'}`}>
                                                                                <Sparkles className={`w-3 h-3 ${source.isPrimary ? 'fill-yellow-500 text-yellow-500' : 'text-gray-400'}`} />
                                                                                {source.isPrimary ? 'Fonte Principal' : 'Complementar'}
                                                                            </button>
                                                                            <span className="text-xs text-gray-300">|</span>
                                                                            <span className="text-xs text-gray-500 uppercase tracking-wider font-bold">{source.type} • {new Date(source.dateAdded).toLocaleTimeString()}</span>
                                                                            {getPdfSelectionLabel(source) && (
                                                                                <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-bold" title="Confirmação das páginas salvas nesta fonte">
                                                                                    {getPdfSelectionLabel(source)}
                                                                                </span>
                                                                            )}
                                                                            <button onClick={() => setPreviewSource(source)} className="flex items-center gap-1 text-[10px] text-indigo-500 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded transition-colors"><Eye className="w-3 h-3" /> Ver</button>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                                {/* Esconde lixeira em Pareto */}
                                                                {!isParetoStudy && <button onClick={() => removeSource(source.id)} className="text-gray-400 hover:text-red-500 p-2 ml-2"><Trash className="w-5 h-5" /></button>}
                                                            </div>
                                                        ))}

                                                        {!activeStudy.isBook && (
                                                            <div className="flex flex-col gap-4 justify-end pt-4 border-t border-gray-100 mt-4">
                                                                <div className="flex items-center justify-end gap-2 text-sm text-gray-600">
                                                                    {/* Seleção de Modo escondida se já estamos em Pareto (assumindo que não troca) ou apenas travada? 
                                                                        O usuário disse "unica opcao é voltar". Se eu deixar trocar de modo, ele sai da restrição.
                                                                        Vou manter visível, mas se ele mudar pra NORMAL, as opções voltam. 
                                                                        Mas se ele começou como Pareto, melhor manter. 
                                                                        Vou deixar visível por enquanto.
                                                                        */}
                                                                    <Settings className="w-4 h-4 text-gray-400" />
                                                                    <span className="font-bold">Modo:</span>
                                                                    <select value={activeStudy.mode} onChange={(e) => updateStudyMode(activeStudy.id, e.target.value as StudyMode)} className="bg-white border border-gray-300 rounded px-2 py-1 text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none">
                                                                        <option value={StudyMode.SURVIVAL}>Sobrevivência</option>
                                                                        <option value={StudyMode.NORMAL}>Normal</option>
                                                                        <option value={StudyMode.HARD}>Hard</option>
                                                                        <option value={StudyMode.PARETO}>Pareto 80/20</option>
                                                                    </select>
                                                                </div>

                                                                <button onClick={handleGenerateGuide} className={`group relative text-white px-8 py-3 rounded-xl font-bold text-lg shadow-lg hover:-translate-y-1 transition-all flex items-center justify-center gap-3 overflow-hidden w-full ${isParetoStudy
                                                                    ? 'bg-gradient-to-r from-red-600 to-red-500 hover:shadow-red-200'
                                                                    : activeStudy.isBook
                                                                        ? 'bg-gradient-to-r from-orange-500 to-amber-500 hover:shadow-orange-200'
                                                                        : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:shadow-indigo-200'
                                                                    }`}>
                                                                    <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
                                                                    <GenerateIcon className="w-8 h-8 animate-pulse" />
                                                                    <span className="relative">{activeStudy.guide ? 'Regenerar roteiro' : isParetoStudy ? 'Gerar Resumo 80/20' : 'Gerar Roteiro NeuroStudy'}</span>
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {activeTab === 'guide' && !processingState.isLoading && activeStudy.guide && (
                                            <ResultsView
                                                guide={activeStudy.guide}
                                                onReset={handleGenerateGuide}
                                                hasQuiz={Boolean(activeStudy.quiz?.length)}
                                                hasFlashcards={Boolean(activeStudy.flashcards?.length)}
                                                onCheckpointChange={(id, patch) => {
                                                    const next = studiesRef.current.map(study => {
                                                        if (study.id !== activeStudy.id || !study.guide) return study;
                                                        const checkpoints = study.guide.checkpoints?.map(item => {
                                                            if (item.id !== id) return item;
                                                            const answerEditedAt = patch.answer === undefined ? item.answerEditedAt
                                                                : saveCheckpointDraft(user.id, study.id, item, patch.answer);
                                                            return { ...item, ...patch, answerEditedAt };
                                                        });
                                                        return { ...study, guide: { ...study.guide, checkpoints }, updatedAt: Date.now() };
                                                    });
                                                    if (patch.answer !== undefined) setStudies(next);
                                                    else setStudiesAndPersist(next);
                                                }}
                                                onGenerateQuiz={() => setActiveTab('quiz')}
                                                onGoToFlashcards={() => setActiveTab('flashcards')}
                                                onUpdateGuide={(g) => updateStudyGuide(activeStudy.id, g)}
                                                isParetoOnly={activeStudy.mode === StudyMode.PARETO}
                                                onScheduleReview={() => handleInitialSchedule(activeStudy.id)}
                                                isReviewScheduled={!!activeStudy.nextReviewDate}
                                                onOpenSubscription={() => setShowSubscriptionModal(true)}
                                                onExportPdf={handleExportGuidePdf}
                                                onExportMarkdown={handleExportGuideMarkdown}
                                                onUsageLimit={openUsageLimitModal}
                                            />
                                        )}

                                        {activeTab === 'slides' && !processingState.isLoading && (<div className="space-y-6">{activeStudy.slides?.length ? (<SlidesView key={activeStudy.id} slides={activeStudy.slides} onRegenerate={handleGenerateSlides} onUpdateSlides={(newSlides) => setStudies(prev => prev.map(s => s.id === activeStudyId ? { ...s, slides: newSlides } : s))} />) : (<div className="text-center py-20 bg-white rounded-xl border border-gray-200 border-dashed"><Monitor className="w-16 h-16 text-gray-300 mx-auto mb-4" /><h3 className="text-xl font-bold text-gray-700 mb-2">Slides de Aula</h3><p className="text-gray-500 mb-6 max-w-md mx-auto">Transforme o roteiro em uma apresentação estruturada.</p><button onClick={handleGenerateSlides} className="bg-indigo-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-indigo-700 transition-colors">Gerar Slides com IA</button></div>)}</div>)}
                                        {activeTab === 'quiz' && !processingState.isLoading && (<div className="space-y-6">{(activeStudy.quiz || activeStudy.guide) ? (<QuizView key={activeStudy.id} questions={activeStudy.quiz || []} maxQuestions={activeStudy.guide?.sourceBudget?.quiz}
                                            suggestedQuestions={activeStudy.guide?.sourceBudget?.quiz === undefined && !activeStudy.quiz?.length ? legacyQuizRecommendation(activeStudy.sources) : undefined}
                                            practice={activeStudy.quizPractice} onPracticeChange={update => {
                                               const ids = activeStudy.quiz?.map(q => q.id).join('|');
                                               setStudies(prev => prev.map(study => study.id === activeStudy.id && study.quiz?.map(q => q.id).join('|') === ids
                                                   ? { ...study, quizPractice: update(study.quizPractice ?? {}), updatedAt: Date.now() } : study));
                                            }} onGenerate={handleGenerateQuiz} onClear={handleClearQuiz} onUsageLimit={openUsageLimitModal} />) : (<div className="text-center py-20 bg-white rounded-xl border border-gray-200 border-dashed"><CheckCircle className="w-16 h-16 text-gray-300 mx-auto mb-4" /><h3 className="text-xl font-bold text-gray-700 mb-2">Quiz de Recuperação Ativa</h3><p className="text-gray-500 mb-6 max-w-md mx-auto">Teste seu conhecimento para fortalecer as conexões neurais.</p><div className="inline-flex items-center gap-2 bg-yellow-50 text-yellow-800 px-4 py-2 rounded-lg text-sm font-bold border border-yellow-200"><Lock className="w-4 h-4" /> Gere o Roteiro primeiro</div></div>)}</div>)}
                                        {activeTab === 'flashcards' && !processingState.isLoading && (<div className="space-y-6">{(activeStudy.flashcards || activeStudy.guide) ? (<FlashcardsView key={activeStudy.id} cards={activeStudy.flashcards || []} onGenerate={handleGenerateFlashcards} onUpdateCards={updatedCards => setStudiesAndPersist(studiesRef.current.map(s => s.id === activeStudy.id ? { ...s, flashcards: updatedCards, updatedAt: Date.now() } : s))} />) : (<div className="text-center py-20 bg-white rounded-xl border border-gray-200 border-dashed"><Layers className="w-16 h-16 text-gray-300 mx-auto mb-4" /><h3 className="text-xl font-bold text-gray-700 mb-2">Flashcards</h3><p className="text-gray-500 mb-6 max-w-md mx-auto">Pratique a recuperação ativa com cartões.</p><div className="inline-flex items-center gap-2 bg-yellow-50 text-yellow-800 px-4 py-2 rounded-lg text-sm font-bold border border-yellow-200"><Lock className="w-4 h-4" /> Gere o Roteiro primeiro</div></div>)}</div>)}

                                        {activeTab === 'connections' && !processingState.isLoading && activeStudy.guide && (
                                            <ConnectionsView guide={activeStudy.guide} onUpdateGuide={(g) => updateStudyGuide(activeStudy.id, g)} onUsageLimit={openUsageLimitModal} />
                                        )}
                                    </div>}
                                </div>
                            ))
                    ) : (
                        <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 items-center justify-center animate-in fade-in slide-in-from-bottom-4">
                            <div className="max-w-4xl mx-auto w-full px-6 py-4 space-y-6">
                                <div className="text-center">
                                    <img src="/logo.png" alt="NeuroStudy" className="w-16 h-16 mx-auto mb-3" />
                                    <h2 className="text-3xl font-bold text-gray-900">Novo Estudo</h2>
                                    <p className="text-gray-500">Escolha o nível de profundidade e sua fonte para começar.</p>
                                </div>
                                <div className="max-w-md mx-auto">
                                    <label htmlFor="study-name-input" className="block text-sm font-medium text-gray-700 mb-1">Nome do estudo (opcional)</label>
                                    <input
                                        type="text"
                                        placeholder="Ex: Anatomia do Sistema Nervoso"
                                        className="w-full px-4 py-3 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                                        id="study-name-input" value={draftTitle} maxLength={160}
                                        onChange={event => setDraftTitle(event.target.value)}
                                        onKeyDown={event => { if (event.key === 'Enter') handleStartSession(); }}
                                    />
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <button onClick={() => setSelectedMode(StudyMode.SURVIVAL)} className={`p-4 rounded-xl border-2 transition-all flex flex-col gap-2 text-left ${selectedMode === StudyMode.SURVIVAL ? 'border-green-500 bg-green-50 shadow-md ring-1 ring-green-200' : 'border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/50'}`}><div className="bg-green-100 w-10 h-10 rounded-lg flex items-center justify-center text-green-600"><BatteryCharging className="w-6 h-6" /></div><div><span className="block font-bold text-gray-900">Sobrevivência</span><span className="text-xs text-gray-500">Apenas o essencial. Rápido e direto.</span></div></button>
                                    <button onClick={() => setSelectedMode(StudyMode.NORMAL)} className={`p-4 rounded-xl border-2 transition-all flex flex-col gap-2 text-left ${selectedMode === StudyMode.NORMAL ? 'border-indigo-500 bg-indigo-50 shadow-md ring-1 ring-indigo-200' : 'border-gray-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50'}`}><div className="bg-indigo-100 w-10 h-10 rounded-lg flex items-center justify-center text-indigo-600"><Activity className="w-6 h-6" /></div><div><span className="block font-bold text-gray-900">Normal</span><span className="text-xs text-gray-500">Equilíbrio ideal entre teoria e prática.</span></div></button>
                                    <button onClick={() => setSelectedMode(StudyMode.HARD)} className={`p-4 rounded-xl border-2 transition-all flex flex-col gap-2 text-left ${selectedMode === StudyMode.HARD ? 'border-purple-500 bg-purple-50 shadow-md ring-1 ring-purple-200' : 'border-gray-200 bg-white hover:border-purple-300 hover:bg-purple-50/50'}`}><div className="bg-purple-100 w-10 h-10 rounded-lg flex items-center justify-center text-purple-600"><Rocket className="w-6 h-6" /></div><div><span className="block font-bold text-gray-900">Hard</span><span className="text-xs text-gray-500">Profundidade máxima e detalhes.</span></div></button>
                                </div>
                                <div className="pt-4">
                                    <button onClick={handleStartSession} className="w-full bg-indigo-600 text-white px-6 py-4 rounded-xl font-bold text-lg hover:bg-indigo-700 transition-all shadow-lg hover:shadow-indigo-200 flex items-center justify-center gap-2">Escolher fontes</button>
                                    <p className="text-center text-gray-400 text-xs mt-2">Você poderá adicionar PDFs, Vídeos e Textos na próxima etapa.</p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {settings.pomodoro.showWidget && (
                    <PomodoroTimer
                        focusMinutes={settings.pomodoro.focusMinutes}
                        breakMinutes={settings.pomodoro.breakMinutes}
                        autoStartBreak={settings.pomodoro.autoStartBreak}
                        enableAlerts={settings.notifications.pomodoroAlerts}
                        soundEnabled={settings.notifications.soundEnabled}
                    />
                )}
                {showMethodologyModal && (
                    <MethodologyModal
                        onClose={() => setShowMethodologyModal(false)}
                        onCreateStudy={() => setShowSearchModal(true)}
                    />
                )}
                {previewSource && <SourcePreviewModal source={previewSource} onClose={() => setPreviewSource(null)} />}
                {showReviewScheduler && activeStudy && (
                    <ReviewSchedulerModal
                        studyTitle={activeStudy.title}
                        onClose={() => setShowReviewScheduler(false)}
                        onSchedule={handleScheduleReview}
                    />
                )}
                {showSearchModal && (
                    <SearchResourcesModal
                        onClose={() => setShowSearchModal(false)}
                        onAddSource={handleAddSearchSource}
                        onOpenSubscription={() => setShowSubscriptionModal(true)}
                        onUsageLimit={openUsageLimitModal}
                    />
                )}
                {showOnboarding && (
                    <OnboardingModal
                        onComplete={finishWelcome}
                        onOpenExample={openExampleStudy}
                    />
                )}
                {showSettingsModal && (
                    <SettingsModal
                        isOpen={showSettingsModal}
                        onClose={() => setShowSettingsModal(false)}
                        initialTab={initialSettingsTab}
                    />
                )}
                {confirmation && <StudyConfirmation {...confirmation} onCancel={() => setConfirmation(null)}
                    onConfirm={() => { setConfirmation(null); confirmation.run(); }} />}
                {usageLimit.isOpen && (
                    <UsageLimitModal
                        isOpen={usageLimit.isOpen}
                        reason={usageLimit.reason}
                        onClose={closeUsageLimitModal}
                        onViewPlans={handleViewPlans}
                        onSplitRoadmap={handleSplitRoadmap}
                        onRemoveSources={handleRemoveSources}
                    />
                )}
                {/* Modal para links não suportados */}
                <UnsupportedLinkModal
                    isOpen={showUnsupportedLinkModal}
                    onClose={() => setShowUnsupportedLinkModal(false)}
                    onUploadVideo={() => {
                        setShowUnsupportedLinkModal(false);
                        setInputType(InputType.VIDEO);
                        setInputText('');
                    }}
                    onPasteTranscript={() => {
                        setShowUnsupportedLinkModal(false);
                        setInputType(InputType.TEXT);
                        setInputText('');
                    }}
                    onProceed={() => {
                        setShowUnsupportedLinkModal(false);
                        addSourceToStudy({ bypassUnsupportedUrlCheck: true });
                    }}
                />
            </div>

            {/* Subscription Modal - Rendered OUTSIDE main container to avoid stacking context issues */}
            {showSubscriptionModal && (
                <SubscriptionModal
                    isOpen={showSubscriptionModal}
                    onClose={() => setShowSubscriptionModal(false)}
                />
            )}

            {/* Page Selector Modal - Para seleção de páginas do PDF */}
            <PageSelectorModal
                isOpen={showPageSelectorModal}
                fileName={pendingPdfFile?.file.name || ''}
                pdfFile={pendingPdfFile?.file}
                onClose={() => {
                    setShowPageSelectorModal(false);
                    setPendingPdfFile(null);
                }}
                onConfirm={handlePageSelectionConfirm}
            />

            {/* Page Selector Modal - Para adicionar fonte DENTRO de um estudo */}
            <PageSelectorModal
                isOpen={showSourcePageModal}
                fileName={pendingSourceFile?.file.name || ''}
                pdfFile={pendingSourceFile?.file}
                onClose={() => {
                    setShowSourcePageModal(false);
                    setPendingSourceFile(null);
                    setSelectedFile(null);
                }}
                onConfirm={handleSourcePageConfirm}
            />
        </div>
    );
}

function AccountApp() {
    const { user } = useAuth();
    const [generation, setGeneration] = useState(0);
    return <AppContent key={`${user?.id || 'signed-out'}:${generation}`} onReload={() => setGeneration(value => value + 1)} />;
}

export function App() {
    return (
        <AuthProvider>
            <SettingsProvider>
                <AccountApp />
            </SettingsProvider>
        </AuthProvider>
    );
}


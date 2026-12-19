import React, { useEffect } from 'react';
import { ArrowRight, BookOpen, CalendarDays, FileText, Search } from 'lucide-react';
import { PLAN_LIMITS, PLAN_PRICES, type PlanName } from '../config/planLimits';
import { EXAMPLE_GUIDE, EXAMPLE_SOURCE_NAME } from '../config/exampleStudy';
import { CONTACT_EMAIL, OPERATOR_NAME } from '../config/product';
import { trackPublicEvent } from '../services/funnel';
import { TermsPage } from './TermsPage';
import { PrivacyPage } from './PrivacyPage';

export const PUBLIC_META = {
  '/': { title: 'NeuroStudy | Roteiros de estudo com revisão espaçada', description: 'Transforme artigos, PDFs e vídeos em roteiros de estudo. Pratique com perguntas, programe revisões e comece grátis.' },
  '/sobre': { title: 'Sobre o NeuroStudy', description: 'Conheça quem opera o NeuroStudy, os princípios de aprendizagem usados no app e o canal de contato.' },
  '/termos': { title: 'Termos de Uso | NeuroStudy', description: 'Consulte os termos, limites dos planos e condições de uso do NeuroStudy.' },
  '/privacidade': { title: 'Política de Privacidade | NeuroStudy', description: 'Entenda quais dados o NeuroStudy usa, quem os processa e como exercer seus direitos.' },
  '/entrar': { title: 'Acesse sua conta | NeuroStudy', description: 'Entre ou crie sua conta gratuita no NeuroStudy.' },
};

export type PublicPath = keyof typeof PUBLIC_META;
export const isInfoPage = (path: string): path is '/sobre' | '/termos' | '/privacidade' =>
  path === '/sobre' || path === '/termos' || path === '/privacidade';

const primaryButton = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-800 px-5 py-3 font-semibold text-white hover:bg-teal-900';
const textLink = 'inline-flex min-h-11 items-center font-semibold text-teal-800 hover:underline';

export function PublicFooter() {
  return (
    <footer className="border-t border-stone-200 bg-white text-stone-700">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-1 px-5 py-4 sm:px-8">
        <p className="text-sm">NeuroStudy · {OPERATOR_NAME}</p>
        <nav aria-label="Informações institucionais" className="flex flex-wrap gap-x-5 text-sm">
          <a className={textLink} href="/sobre">Sobre</a>
          <a className={textLink} href="/termos">Termos de Uso</a>
          <a className={textLink} href="/privacidade">Privacidade</a>
          <a className={textLink} href={`mailto:${CONTACT_EMAIL}`}>Contato</a>
        </nav>
      </div>
    </footer>
  );
}

export function PublicHeader({ sectionLinks = false }: { sectionLinks?: boolean }) {
  return (
    <header className="border-b border-stone-200 bg-paper">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <a href="/" className="inline-flex min-h-11 items-center gap-2 font-bold text-teal-950">
          <img src="/logo.png" alt="" width="32" height="32" className="rounded-lg" />
          NeuroStudy
        </a>
        <nav aria-label="Navegação principal" className="flex items-center gap-5 text-sm">
          {sectionLinks && <a href="/#planos" className={`hidden sm:inline-flex ${textLink}`}>Planos</a>}
          <a href="/entrar" className={textLink}>Entrar</a>
        </nav>
      </div>
    </header>
  );
}

function StartLink() {
  return (
  <a href="/entrar?origem=comecar" className={primaryButton} onClick={() => trackPublicEvent('start_click')}>
    Começar grátis <ArrowRight aria-hidden="true" className="h-4 w-4" />
  </a>
  );
}

const steps = [
  { icon: FileText, title: 'Adicione uma fonte', detail: 'Envie um PDF, cole o DOI de um artigo ou adicione um link de vídeo.' },
  { icon: BookOpen, title: 'Gere seu roteiro', detail: 'Escolha a profundidade e organize a leitura em conceitos e perguntas.' },
  { icon: CalendarDays, title: 'Pratique e revise', detail: 'Teste o que lembra e agende a próxima revisão.' },
];

const planNames: Record<PlanName, string> = { free: 'Gratuito', starter: 'Starter', pro: 'Pro' };

function PublicPlans() {
  const count = (value: number) => value.toLocaleString('pt-BR').replace(/^1000$/, '1.000');
  const metrics = [
    ['Roteiros de estudo', 'roadmaps'],
    ['Minutos de vídeo', 'youtube_minutes'],
    ['Pesquisas', 'web_research'],
    ['Mensagens no chat', 'chat_messages'],
  ] as const;
  return (
    <section id="planos" className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
      <h2 className="font-serif text-3xl font-bold">Planos</h2>
      <p className="mt-3 text-stone-700">Comece com o plano gratuito. Compare os limites mensais abaixo.</p>
      <table className="mt-6 w-full table-fixed rounded-xl bg-white text-left text-xs sm:text-sm">
        <caption className="sr-only">Preços e limites mensais do NeuroStudy</caption>
        <thead className="border-b border-stone-300 bg-teal-50 text-teal-950">
          <tr>
            <th scope="col" className="w-[28%] p-2 sm:p-4">Por mês</th>
            {(Object.keys(planNames) as PlanName[]).map(plan => (
              <th key={plan} scope="col" className="p-2 sm:p-4">
                {planNames[plan]}<span className="mt-1 block whitespace-nowrap font-normal">{PLAN_PRICES[plan]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metrics.map(([label, key]) => (
            <tr key={key} className="border-b border-stone-200">
              <th scope="row" className="p-2 font-medium sm:p-4">{label}</th>
              {(Object.keys(planNames) as PlanName[]).map(plan => <td key={plan} className="p-2 tabular-nums sm:p-4">{count(PLAN_LIMITS[plan][key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
        <StartLink /> <a className={textLink} href="/termos#planos-e-limites">Todos os limites dos planos</a>
      </div>
    </section>
  );
}

export function PublicHome({ trackVisit = true }: { trackVisit?: boolean }) {
  useEffect(() => {
    if (trackVisit) trackPublicEvent('visit');
  }, [trackVisit]);

  return (
    <div className="bg-paper font-sans text-stone-900">
      <PublicHeader sectionLinks />
      <main>
        <section className="mx-auto grid max-w-6xl gap-9 px-5 py-11 sm:px-8 sm:py-16 lg:grid-cols-[1.16fr_1fr] lg:items-center lg:py-24">
          <div>
            <h1 className="max-w-3xl font-serif text-3xl font-bold leading-tight tracking-tight sm:text-5xl">
              Transforme artigos, PDFs e vídeos em roteiros de estudo com revisão espaçada
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-stone-700 sm:text-lg">
              Para estudantes, concurseiros e profissionais que querem organizar o que leem e lembrar do que aprenderam.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2"><StartLink /><a href="#como-funciona" className={textLink}>Como funciona</a></div>
          </div>
          <article id="exemplo" className="rounded-2xl border border-teal-200 bg-white p-5 shadow-sm sm:p-8">
            <p className="text-sm font-semibold text-teal-800">Exemplo de roteiro</p>
            <h2 className="mt-2 font-serif text-2xl font-bold">{EXAMPLE_GUIDE.title}</h2>
            <p className="mt-2 text-sm text-stone-700">{EXAMPLE_SOURCE_NAME}</p>
            <dl className="mt-5 space-y-3 border-t border-stone-200 pt-4 text-sm leading-relaxed">
              <div><dt className="font-bold">Conceito</dt><dd>{EXAMPLE_GUIDE.coreConcepts[0].definition}</dd></div>
              <div><dt className="font-bold">Pergunta de revisão</dt><dd>{EXAMPLE_GUIDE.checkpoints?.[0].question}</dd></div>
              <div><dt className="font-bold">Próxima revisão</dt><dd>Amanhã, tente responder antes de abrir a fonte.</dd></div>
            </dl>
          </article>
        </section>
        <section id="como-funciona" className="border-y border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
            <h2 className="font-serif text-3xl font-bold">Como funciona</h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {steps.map(({ icon: Icon, title, detail }, index) => (
                <li key={title} className="rounded-2xl border border-stone-200 bg-paper p-5">
                  <Icon aria-hidden="true" className="mb-3 h-6 w-6 text-teal-800" />
                  <h3 className="font-bold">{index + 1}. {title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-stone-700">{detail}</p>
                </li>
              ))}
            </ol>
            <div className="mt-8 grid gap-5 text-sm leading-relaxed text-stone-700 md:grid-cols-2">
              <div><h3 className="mb-2 text-base font-bold text-stone-900">Como o roteiro ajuda a estudar</h3>
                <p>O modo Pareto prioriza ideias centrais. A técnica de Feynman propõe explicá-las com suas próprias palavras. Quiz e flashcards permitem praticar a recuperação de memória, e o agendamento distribui as revisões em dias diferentes.</p>
                <p className="mt-2"><a className="font-semibold text-teal-800 underline" href="https://pubmed.ncbi.nlm.nih.gov/16719566/">Evidências sobre prática espaçada</a> · <a className="font-semibold text-teal-800 underline" href="https://pubmed.ncbi.nlm.nih.gov/16507066/">Estudo sobre recuperação ativa</a></p>
              </div>
              <div><h3 className="mb-2 flex items-center gap-2 text-base font-bold text-stone-900"><Search aria-hidden="true" className="h-4 w-4" /> Onde entram PubMed e OpenAlex</h3>
                <p>A busca do NeuroStudy consulta o PubMed para literatura biomédica e o OpenAlex para trabalhos de diferentes áreas. Você escolhe os artigos que quer usar como fontes no seu estudo.</p>
              </div>
            </div>
          </div>
        </section>
        <PublicPlans />
      </main>
      <PublicFooter />
    </div>
  );
}

export function PublicPage({ path, trackVisit }: { path: PublicPath; trackVisit?: boolean }) {
  if (path === '/') return <PublicHome trackVisit={trackVisit} />;
  return (
    <div className="min-h-screen bg-paper font-sans text-stone-900">
      <PublicHeader />
      <main>
        {path === '/termos' && <TermsPage />}
        {path === '/privacidade' && <PrivacyPage />}
        {path === '/sobre' && (
          <article className="mx-auto max-w-3xl space-y-5 px-5 py-12 sm:px-8 sm:py-16">
            <h1 className="font-serif text-4xl font-bold">Sobre o NeuroStudy</h1>
            <p>O NeuroStudy organiza PDFs, vídeos e artigos em roteiros de estudo. Cada roteiro propõe o que ler, o que praticar e o que revisar.</p>
            <p><strong>{OPERATOR_NAME}</strong> é o responsável pelo desenvolvimento e pela operação do NeuroStudy.</p>
            <p>Para dúvidas sobre o produto, assinatura ou privacidade, escreva para <a className="break-words font-semibold text-teal-800 underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
            <a href="/#como-funciona" className={textLink}>Conheça o método de estudo</a>
          </article>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}

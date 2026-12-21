import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const { outputFiles } = await build({
  entryPoints: ['api/_lib/gemini.ts', 'api/_lib/studyPedagogy.ts', 'shared/studyBudget.ts', 'client/src/services/missionProgress.ts', 'client/src/services/reviewSchedule.ts', 'client/src/services/quizDefaults.ts'],
  bundle: true, write: false, format: 'cjs', platform: 'node', outdir: 'test',
  plugins: [{
    name: 'pedagogy-provider-fixture',
    setup(plugin) {
      plugin.onResolve({ filter: /^(@google\/genai|\.\/supabase\.js)$/ }, ({ path }) => ({ path, namespace: 'fixture' }));
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
        contents: path === '@google/genai' ? `
          export const Type = new Proxy({}, {get: (_, key) => key});
          export class GoogleGenAI { models = {generateContent: fixture}; }
        ` : 'export const getSupabaseAdmin = () => null;'
      }));
    }
  }]
});
function load(name, fixture) {
  const module = { exports: {} };
  const file = outputFiles.find(file => file.path.endsWith(`/${name}.js`));
  new Function('module', 'process', 'fixture', file.text)(module, {
    env: { GOOGLE_GENAI_USE_VERTEXAI: 'true', GOOGLE_CLOUD_PROJECT: 'fixture-only' }
  }, request => ({ text: JSON.stringify(fixture(request)) }));
  return module.exports;
}

const sentences = [
  'Na recuperação ativa, tente responder de memória antes de consultar o material.',
  'Depois, compare a resposta para localizar e corrigir lacunas.',
  'Se a pergunta ficou muito ampla, pratique um critério de cada vez.',
  'Volte ao exercício em outro dia e tente novamente.',
  'Evite usar reconhecimento como substituto para a tentativa de lembrar.'
];
const note = { id: 'note', name: 'Nota de recuperação ativa', type: 'TEXT', content: sentences.join(' ') };
const anchor = (quote, sourceKey = 'PRIMARY') => ({ sourceKey, quote });

function simulatedGuide(quotes) {
  return {
    subject: 'Recuperação ativa',
    overview: 'Recuperar informações e revisar lacunas.',
    objective: 'Diferenciar recuperação de releitura usando dois critérios.',
    summary: 'Tente, compare e ajuste.',
    coreConcepts: [
      { concept: 'Ebbinghaus', definition: 'Termo fora da fonte.', evidence: anchor('Ebbinghaus criou este procedimento.') },
      ...quotes.map((quote, i) => ({
        concept: i === 1 ? 'Recuperação ativa!' : ['Recuperação ativa', '', 'Correção', 'Retomada', 'Reconhecimento'][i] || 'Prática',
        definition: ['Responda com as próprias palavras antes de ler.', 'Responda com as próprias palavras antes de ler.', 'Compare a resposta com a fonte e corrija as lacunas.', 'Retome a mesma tarefa em outro dia.'][i] || 'Distinga reconhecer de lembrar.', difficulty: 'easy',
        example: 'Feche as anotações e explique uma regra.', evidence: anchor(quote)
      }))
    ],
    supportConcepts: [{ concept: 'Mais contexto', evidence: anchor(quotes[0]) }],
    checkpoints: [
      { title: 'Trilha falsa', question: 'Teste inválido', timestamp: 'Seção 1', evidence: anchor('Esta frase nunca apareceu no material.') },
      ...quotes.map((quote, i) => ({
        title: 'Revisão do trecho', mission: 'Recupere a pergunta.', question: 'O que você faria no passo ' + i + '?',
        noteExactly: 'Tente recuperar antes de ler.', timestamp: 'Seção 2', minutes: 3, evidence: anchor(quote)
      }))
    ]
  };
}

test('nota curta limita roteiro, remove citações inventadas e mantém a referência das questões', async () => {
  const rawQuiz = [0, 1, 2, 3, 4].map(i => ({
    type: 'open', topic: 'Recuperação', difficulty: 'easy', question: 'Explique a decisão ' + i + '?',
    correctAnswer: 'Tentar e conferir.', explanation: 'Compare o critério.',
    evidenceIndex: i === 0 ? 99 : 0, rubric: ['Tentar de memória', 'Comparar com a fonte']
  }));
  const generator = load('gemini', request => {
    const prompt = request.contents.parts[0].text;
    if (request.config.responseSchema) return simulatedGuide(sentences);
    if (prompt.includes('CRIE UM QUIZ')) return rawQuiz;
    if (prompt.includes('QUANTIDADE:')) {
      assert.match(prompt, /pergunta direta e natural/);
      assert.match(prompt, /Nunca mencione o material em si na frente.*"do roteiro".*"da fonte".*"aplicação global"/);
      return [
        { front: 'Explique a decisão 1?', back: 'Duplicado do quiz.' },
        { front: 'Antes de conferir, tente ___.', back: 'recuperar a resposta de memória', kind: 'cloze' },
        { front: 'Antes de conferir, tente ___!', back: 'recuperar a resposta de memória' },
        { front: 'Ao notar uma lacuna, o que fazer?', back: 'Compare com o material e corrija', kind: 'application' },
        { front: 'Mais um item', back: 'Insuficiente' },
      ];
    }
    if (prompt.includes('designer instrucional')) return Array.from({ length: 8 }, (_, index) => ({
      title: 'Passo ' + index, bullets: ['Tente lembrar.'], speakerNotes: 'Faça uma tentativa.',
      sequence: ['Tentar', 'Conferir']
    }));
    return { status: 'correct', met: [0], strengths: ['Tentou'], missing: [] };
  });
  const { guide } = await generator.generateStudyGuide('pro', [note], 'HARD', false);
  assert.equal(guide.coreConcepts.length, 2);
  assert.equal(guide.coreConcepts[0].concept, 'Recuperação ativa');
  assert.equal(guide.supportConcepts.length, 0);
  assert.equal(guide.checkpoints.length, 1);
  assert.equal(guide.checkpoints[0].timestamp, '');
  assert.equal(guide.checkpoints[0].evidence.quote, sentences[0]);
  assert(!JSON.stringify(guide).includes('Seção'));
  assert(!JSON.stringify(guide).includes('Ebbinghaus'));
  const { quiz } = await generator.generateQuiz('pro', guide, { quantity: 12 });
  assert.equal(quiz.length, 2);
  assert(quiz.every(item => item.evidence.quote === sentences[0]));
  const { flashcards } = await generator.generateFlashcards('pro', { ...guide, quiz });
  assert.equal(flashcards.length, 2);
  assert(flashcards.every(card => !quiz.some(question => question.question === card.front)));
  assert.equal((await generator.generateSlides('pro', guide)).slides.length, 3);
  const { result } = await generator.evaluateOpenAnswer('pro', 'Como praticar?', 'Tente de memória.', 'Tentar e conferir.', quiz[0].rubric);
  assert.equal(result.status, 'partial');
  assert.deepEqual(result.missing, ['Comparar com a fonte']);
});

test('PDF de duas páginas mantém o marcador da página realmente extraída', async () => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText('Séries: a soma parcial agrega os primeiros termos de uma sequência.');
  doc.addPage().drawText('Uma série geométrica converge quando o módulo da razão é menor que um.');
  const pdf = await getDocument({ data: new Uint8Array(await doc.save()), useSystemFonts: true }).promise;
  const extraction = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    const content = await (await pdf.getPage(page)).getTextContent();
    extraction.push(content.items.map(item => item.str).join(' '));
  }
  await pdf.destroy();
  const textContent = extraction.map((text, index) => `[Página ${index + 1}]\n${text}`).join('\n');
  const reformatted = extraction[1].toUpperCase().replace(',', '').replace('.', ' !').replace(' CONVERGE ', '\n  CONVERGE, ');
  const generator = load('gemini', () => simulatedGuide([reformatted]));
  const { guide } = await generator.generateStudyGuide('pro', [
    { id: 'pdf', name: 'Séries.pdf', type: 'PDF', textContent }
  ], 'NORMAL', false);
  assert.deepEqual(guide.coreConcepts[0].evidence, { source: 'Séries.pdf', locator: 'Página 2', quote: extraction[1] });
  assert.equal(guide.checkpoints[0].timestamp, 'Página 2');
});

test('verifica um trecho substancial contínuo sem aceitar uma citação inventada', () => {
  const { buildEvidenceVerifier } = load('studyPedagogy');
  const { budgetForWords } = load('studyBudget');
  const quote = 'A prática de recuperação exige tentar lembrar antes de consultar o material original.';
  const verify = buildEvidenceVerifier([{ key: 'PRIMARY', name: 'Aula', type: 'VIDEO', text: '[02:10] ' + quote }]);
  assert.deepEqual(verify(anchor(quote.toUpperCase().replace('.', '') + ' outra formatação')), {source: 'Aula', quote, locator: '02:10'});
  assert.equal(verify(anchor('A prática de recuperação exige memorizar todos os parágrafos em ordem alfabética.')), undefined);
  const medium = budgetForWords(700);
  assert.equal(medium.concepts, 4);
  assert.equal(medium.checkpoints, 4);
  assert(budgetForWords(1800).concepts > medium.concepts);
});

test('quiz antigo sugere a mesma quantidade proporcional com texto disponível', () => {
  const { legacyQuizRecommendation } = load('quizDefaults');
  const { budgetForWords, sourceWordCount } = load('studyBudget');
  const extracted = { type: 'PDF', content: 'JVBERi0=', textContent: note.content };
  const link = { type: 'URL', content: 'https://example.org/artigo', textContent: 'https://example.org/artigo' };
  const binary = { type: 'PDF', content: 'JVBERi0=' };
  assert.equal(legacyQuizRecommendation([note]), 2);
  assert.equal(legacyQuizRecommendation([extracted, link, binary]), budgetForWords(sourceWordCount([note.content])).quiz);
  assert.equal(legacyQuizRecommendation([link, binary]), undefined);
});

test('falha de formato inválido é distinta de uma resposta vazia válida', async () => {
  const fallback = { subject: 'Contraste', coreConcepts: [{ concept: 'A', definition: 'B' }] };
  for (const generate of ['generateQuiz', 'generateFlashcards', 'generateSlides']) {
    await assert.rejects(load('gemini', () => [{ titulo: 'Incompleto' }])[generate]('pro', fallback), /INVALID_JSON_FROM_MODEL/);
    const result = await load('gemini', () => [])[generate]('pro', fallback);
    assert.deepEqual(result[generate.slice(8).toLowerCase()], []);
  }
});

test('limita os conceitos locais por capítulo em vez de repetir o teto do livro', async () => {
  const text = Array.from({ length: 16 }, (_, index) => `${sentences.join(' ')} Parte ${index}.`).join('\n');
  const valid = Array.from({ length: 6 }, (_, index) => ({
    concept: 'Conceito ' + index, definition: 'Definição ' + index, evidence: anchor(sentences[index % sentences.length]),
  }));
  const generator = load('gemini', () => ({ subject: 'Livro de teste', overview: 'Prática de estudo.', coreConcepts: valid,
    chapters: ['Primeira parte', 'Segunda parte'].map(title => ({ title, coreConcepts: valid, supportConcepts: valid })) }));
  const { guide } = await generator.generateStudyGuide('pro', [{ ...note, content: text }], 'NORMAL', true);
  assert.equal(guide.bookChapters.length, 2);
  assert(guide.bookChapters.every(chapter => chapter.coreConcepts.length === 3 && chapter.supportConcepts.length <= 2));
});

test('fonte mínima pode omitir formatos e progresso conta prática persistida', async () => {
  const generator = load('gemini', () => ({
    subject: 'Fonte mínima', coreConcepts: [{ concept: 'Teste', definition: 'Não sustentado.', evidence: anchor('um trecho inventado') }],
    checkpoints: []
  }));
  const { guide } = await generator.generateStudyGuide('pro', [{ ...note, content: 'Nota breve.' }], 'NORMAL', false);
  assert.equal(guide.sourceBudget.quiz, 0);
  assert.match(guide.overview, /trechos verificáveis suficientes/);
  assert.deepEqual((await generator.generateQuiz('pro', guide)).quiz, []);
  const { missionProgress, practiceCapacity } = load('missionProgress');
  const study = { guide: { checkpoints: [{ revealed: true }, { completed: false }] },
    quiz: [{ id: 'q1' }], quizPractice: { firstAttempts: { q1: { status: 'partial', answer: 'uma parte' } } },
    flashcards: [{ id: 'f1', difficulty: 'hard', lastReviewedAt: 100 }] };
  assert.equal(missionProgress(JSON.parse(JSON.stringify(study))).percent, 75);
  assert.equal(missionProgress({ ...study, quiz: null, practiceCapacity: practiceCapacity(study) }).percent, 50);
  const { REVIEW_INTERVALS, reviewSeries } = load('reviewSchedule');
  const date = new Date(2026, 11, 21, 12);
  assert.deepEqual(REVIEW_INTERVALS, [1, 3, 7, 14, 30]);
  assert.deepEqual(reviewSeries(date.getTime()).map(value => new Date(value).getDate()), [22, 24, 28, 4, 20]);
});

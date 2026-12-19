import type { StudyGuide } from '../types';

export const EXAMPLE_SOURCE_NAME = 'Texto de exemplo · Recuperação ativa';
export const EXAMPLE_SOURCE = 'Recuperação ativa é tentar lembrar uma ideia antes de consultar o material. ' +
  'Para praticar, feche o texto, responda a uma pergunta de memória e depois confira a resposta. ' +
  'Anote o que faltou e retome a pergunta em outro dia. Distribuir as revisões ao longo do tempo ajuda na retenção.';
export const EXAMPLE_GUIDE: StudyGuide = {
  title: 'Como lembrar do que você estudou',
  subject: 'Recuperação ativa e revisão espaçada',
  overview: 'Pratique lembrar, confira sua resposta e retome a pergunta em outro dia.',
  coreConcepts: [
    { concept: 'Recuperação ativa', definition: 'Tente responder de memória antes de olhar o material.' },
    { concept: 'Revisão espaçada', definition: 'Distribua as revisões ao longo do tempo.' },
  ],
  checkpoints: [{
    id: 'example-retrieval',
    title: 'Teste o que ficou',
    mission: 'Leia a fonte uma vez e feche o texto.',
    timestamp: '2 min',
    lookFor: 'A ordem entre tentar lembrar e conferir.',
    noteExactly: 'Escreva de memória como faria a próxima revisão. Depois confira a fonte.',
    drawExactly: '',
    question: 'Como você revisaria um conceito amanhã usando recuperação ativa?',
  }],
};

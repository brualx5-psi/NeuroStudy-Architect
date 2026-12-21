#!/usr/bin/env node
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['api/_lib/gemini.ts'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  plugins: [{
    name: 'gemini-routing-test',
    setup(builder) {
      builder.onResolve({ filter: /^(@google\/genai|\.\/supabase\.js)$/ }, ({ path }) =>
        ({ path, namespace: 'test' }));
      builder.onLoad({ filter: /.*/, namespace: 'test' }, ({ path }) => ({
        contents: path === '@google/genai' ? `
          export const Type = new Proxy({}, { get: (_, key) => key });
          export class GoogleGenAI {
            constructor(options) {
              this.models = { generateContent: request => testVertex(options, request) };
            }
          }
        ` : 'export const getSupabaseAdmin = () => null;',
      }));
    },
  }],
});

const loadGemini = new Function('module', 'process', 'testVertex', outputFiles[0].text);
const calls = [];

function loadWithEnv(env, unavailable = []) {
  const module = { exports: {} };
  calls.length = 0;
  loadGemini(module, {
    env: { GOOGLE_GENAI_USE_VERTEXAI: 'true', GOOGLE_CLOUD_PROJECT: 'neurostudy-routing-test', ...env },
  }, async ({ location, apiVersion, httpOptions }, request) => {
    calls.push({ model: request.model, location, apiVersion });
    if (location === 'us') assert.equal(httpOptions.baseUrl, 'https://aiplatform.us.rep.googleapis.com');
    assert.equal(request.config.responseMimeType, 'application/json');
    assert(request.config.responseSchema);
    if (unavailable.includes(request.model)) {
      throw Object.assign(new Error('Publisher Model was not found'), { status: 404 });
    }
    return { text: JSON.stringify({
      title: 'Recuperação ativa',
      subject: 'Aprendizado',
      overview: 'Tente lembrar antes de reler.',
      coreConcepts: [],
      checkpoints: [{ mission: 'Responda de memória.', evidence: { sourceKey: 'PRIMARY', quote: 'Recupere a resposta antes de consultar suas anotações.' } }],
    }) };
  });
  return module.exports;
}

const source = [{ id: 'source', name: 'Texto de teste', type: 'TEXT', content: 'Recupere a resposta antes de consultar suas anotações. Em seguida, confira o material para corrigir a resposta.' }];

const defaults = loadWithEnv({});
const { guide } = await defaults.generateStudyGuide('free', source, 'NORMAL', false);
assert.equal(guide.checkpoints[0].title, 'Responda de memória');
assert.deepEqual(calls, [{ model: 'gemini-3.5-flash-lite', location: 'global', apiVersion: 'v1' }]);

const retired = loadWithEnv({
  GEMINI_MODEL_FLASH: ' models/gemini-2.5-flash ',
  GEMINI_MODEL_PRO: 'gemini-2.5-pro',
  GEMINI_MODEL_PRO_LOCATION: 'us-central1',
  GEMINI_MODEL_PRO_FALLBACK: 'gemini-2.5-pro',
}, ['gemini-3.5-flash']);
await retired.generateStudyGuide('pro', source, 'NORMAL', false);
assert.deepEqual(calls, [
  { model: 'gemini-3.5-flash', location: 'global', apiVersion: 'v1' },
  { model: 'gemini-3.1-flash-lite', location: 'global', apiVersion: 'v1' },
]);

const freeFallback = loadWithEnv({ GEMINI_MODEL_PRO_FALLBACK: 'gemini-3.8-flash' }, ['gemini-3.5-flash-lite']);
await freeFallback.generateStudyGuide('free', source, 'NORMAL', false);
assert.deepEqual(calls.map(({ model }) => model), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);

const supported = loadWithEnv({ GEMINI_MODEL_PRO: 'models/gemini-3.8-flash', GEMINI_MODEL_PRO_LOCATION: 'us' });
await supported.generateStudyGuide('pro', source, 'HARD', false);
assert.deepEqual(calls, [{ model: 'gemini-3.8-flash', location: 'us', apiVersion: 'v1' }]);

const invalidVersion = loadWithEnv({
  GEMINI_3_API_VERSION: 'v1beta',
  GEMINI_PREVIEW_API_VERSION: 'v1beta',
  GOOGLE_GENAI_API_VERSION: 'v1beta',
  GEMINI_MODEL_PRO: 'gemini-3.1-pro-preview',
  GEMINI_3_VERTEX_LOCATION: 'invalid-region',
  GEMINI_MODEL_PRO_FALLBACK: 'gemini-3.5-flash',
}, ['gemini-3.1-pro-preview']);
await invalidVersion.generateStudyGuide('pro', source, 'NORMAL', false);
assert.deepEqual(calls, [
  { model: 'gemini-3.1-pro-preview', location: 'invalid-region', apiVersion: 'v1' },
  { model: 'gemini-3.5-flash', location: 'global', apiVersion: 'v1' },
]);

const betaVersion = loadWithEnv({ GEMINI_3_API_VERSION: 'v1beta1' });
await betaVersion.generateStudyGuide('pro', source, 'NORMAL', false);
assert.deepEqual(calls, [{ model: 'gemini-3.5-flash', location: 'global', apiVersion: 'v1beta1' }]);

console.log('OK: geração com modelos atuais, substituição de IDs aposentados e fallback por plano.');

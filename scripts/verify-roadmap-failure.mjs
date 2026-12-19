import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'esbuild';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const require = createRequire(import.meta.url);
const requireFromGemini = createRequire(require.resolve('@google/genai'));
const { GoogleAuth } = requireFromGemini('google-auth-library');
const nativeFetch = globalThis.fetch;
const nativeError = console.error;
const getRequestHeaders = GoogleAuth.prototype.getRequestHeaders;
const providerLogs = [];
const providerCalls = [];

const userId = '10000000-0000-4000-8000-000000000001';
const articleText = 'LINK: Recuperar a informação de memória fortalece a aprendizagem.';
const pdfText = 'PDF: Revisar após um intervalo ajuda a recordar.';
const validGuide = {
  title: 'Recuperação ativa', subject: 'Aprendizagem', overview: 'Recuperação ativa.',
  coreConcepts: [{ concept: 'Recuperação', definition: 'Recordar sem consultar.' }],
  checkpoints: [{ mission: 'Responda de memória.' }],
};
const monthlyUsage = {
  user_id: userId, plan: 'pro', updated_at: '2026-12-01T00:00:00.000Z',
  roadmaps_created: 7, youtube_minutes_used: 0, web_searches_used: 0,
  chat_messages: 0, tokens_estimated: 0, tokens_used: 0, chat_tokens_estimated: 0, chat_tokens_used: 0,
};

let handler;
let scenario = 'success';
let usageConflicts = 0;
let usageWrites = 0;

const sendJson = (res, json) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(json));
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/ai') {
      req.query = Object.fromEntries(url.searchParams);
      return await handler(req, res);
    }
    if (url.pathname === '/article') {
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      return res.end(articleText);
    }
    if (url.pathname === '/auth/v1/user') return sendJson(res, { id: userId });
    if (url.pathname === '/rest/v1/users') return sendJson(res, [{ subscription_status: 'pro', is_admin: false }]);
    if (url.pathname === '/rest/v1/user_usage') return res.end();
    if (url.pathname === '/rest/v1/user_usage_monthly') {
      monthlyUsage.month = url.searchParams.get('month')?.slice(3);
      if (req.method === 'PATCH') {
        let body = '';
        for await (const chunk of req) body += chunk;
        await delay(8);
        if (url.searchParams.get('updated_at') !== `eq.${monthlyUsage.updated_at}`) {
          usageConflicts++;
          return sendJson(res, []);
        }
        Object.assign(monthlyUsage, JSON.parse(body));
        usageWrites++;
        return sendJson(res, [monthlyUsage]);
      }
      return sendJson(res, monthlyUsage);
    }
    res.writeHead(404).end();
  } catch (error) {
    nativeError(error);
    res.writeHead(500).end();
  }
});

const apiError = (code, status, message, details) =>
  Response.json({ error: { code, status, message, details } }, { status: code });

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, {
    GOOGLE_GENAI_USE_VERTEXAI: 'true',
    GOOGLE_CLOUD_PROJECT: 'neurostudy-local-test',
    GEMINI_3_API_VERSION: 'v1beta',
    GEMINI_3_VERTEX_LOCATION: 'global',
    SUPABASE_URL: origin,
    SUPABASE_SERVICE_ROLE_KEY: 'test-only-key',
  });

  // Use the installed SDK and real HTTP client for the app. Intercept only Google
  // transport and point Supabase to the isolated fixture above.
  GoogleAuth.prototype.getRequestHeaders = async () => new Headers();
  console.error = (label, details, ...rest) => {
    if (label.startsWith?.('[gemini]')) providerLogs.push(JSON.parse(details));
    else nativeError(label, details, ...rest);
  };
  globalThis.fetch = (async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin === origin) return nativeFetch(input, init);
    assert.equal(url.origin, 'https://aiplatform.googleapis.com');
    const match = url.pathname.match(/^\/v1\/projects\/neurostudy-local-test\/locations\/global\/publishers\/google\/models\/([^:]+):generateContent$/);
    assert(match, 'A chamada deve usar o endpoint Vertex global/v1');
    const model = match[1];
    const body = JSON.parse(init.body);
    const parts = body.contents[0].parts;
    providerCalls.push({ model, text: parts.map(part => part.text).join(' ') });
    assert.equal(body.generationConfig.responseMimeType, 'application/json');

    if (scenario === 'billing') return apiError(403, 'PERMISSION_DENIED', 'This API method requires billing to be enabled', [{ reason: 'BILLING_DISABLED' }]);
    if (scenario === 'content') return Response.json({ promptFeedback: { blockReason: 'SAFETY' } });
    if (scenario === 'invalid-output') return Response.json({ candidates: [{ content: { parts: [{ text: '{}' }] } }] });
    if (scenario === 'missing-source') return apiError(404, 'NOT_FOUND', 'File URI not found.');
    if (scenario === 'missing-both' || (scenario === 'fallback' && model === 'gemini-3.5-flash')) {
      return new Response('', { status: 404, statusText: 'Not Found' });
    }
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: JSON.stringify(validGuide) }] } }],
      usageMetadata: { totalTokenCount: 100 },
    });
  });

  const { outputFiles } = await build({
    entryPoints: ['api/ai.ts'],
    bundle: true, packages: 'external', write: false, platform: 'node', format: 'cjs',
  });
  const apiModule = { exports: {} };
  new Function('module', 'require', outputFiles[0].text)(apiModule, require);
  handler = apiModule.exports.default;

  const doc = await PDFDocument.create();
  doc.addPage().drawText(pdfText);
  const data = await doc.save();
  const pdf = await getDocument({ data: new Uint8Array(data), useSystemFonts: true }).promise;
  const extracted = (await (await pdf.getPage(1)).getTextContent()).items.map(item => item.str).join(' ');
  await pdf.destroy();
  assert.equal(extracted, pdfText);

  const link = { id: 'link', isPrimary: true, name: 'Artigo de teste', type: 'URL', content: `${origin}/article` };
  const pdfSource = {
    id: 'pdf', isPrimary: true, name: 'PDF de teste', type: 'PDF',
    content: Buffer.from(data).toString('base64'), textContent: extracted,
  };
  const request = async source => {
    const started = performance.now();
    const res = await nativeFetch(`${origin}/api/ai?action=roadmap`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-user' },
      body: JSON.stringify({ sources: [source], mode: 'NORMAL' }),
    });
    return { status: res.status, body: await res.json(), milliseconds: Math.round(performance.now() - started) };
  };
  const run = async (name, source, mode, status, models, expectedDebit) => {
    scenario = mode;
    const before = monthlyUsage.roadmaps_created;
    const start = providerCalls.length;
    const result = await request(source);
    assert.equal(result.status, status, name);
    assert.deepEqual(providerCalls.slice(start).map(call => call.model), models, name);
    assert.equal(monthlyUsage.roadmaps_created, before + expectedDebit, name);
    if (status === 200) {
      const marker = source.type === 'PDF' ? pdfText : articleText;
      assert(providerCalls.slice(start).every(call => call.text.includes(marker)));
      assert.equal(result.body.guide.subject, validGuide.subject);
    } else {
      assert.deepEqual(Object.keys(result.body), ['error']);
      assert(!JSON.stringify(result.body).includes('BILLING_DISABLED'));
    }
    console.log(`${name}: HTTP ${result.status}, ~${result.milliseconds} ms`);
  };

  const primary = 'gemini-3.5-flash';
  const fallback = 'gemini-3.1-flash-lite';
  await run('Link', link, 'success', 200, [primary], 1);
  await run('PDF', pdfSource, 'fallback', 200, [primary, fallback], 1);
  await run('Faturamento indisponível', link, 'billing', 503, [primary], 0);
  await run('Ambos os modelos indisponíveis', pdfSource, 'missing-both', 502, [primary, fallback], 0);
  await run('Conteúdo bloqueado', pdfSource, 'content', 502, [primary], 0);
  await run('PDF regenerado', pdfSource, 'success', 200, [primary], 1);
  await run('Roteiro incompleto', pdfSource, 'invalid-output', 502, [primary], 0);
  await run('404 de arquivo', pdfSource, 'missing-source', 502, [primary], 0);
  const billingLog = providerLogs.find(item => item.code === 403);
  assert.equal(billingLog.details[0].reason, 'BILLING_DISABLED');
  assert.equal(billingLog.task, 'roadmap');
  assert.equal(billingLog.status, 'PERMISSION_DENIED');
  assert.equal(billingLog.message, 'This API method requires billing to be enabled');
  const notFound = providerLogs.find(item => item.code === 404);
  assert.deepEqual(notFound, {
    task: 'roadmap', model: primary, location: 'global', apiVersion: 'v1', attempt: 'primary',
    httpStatus: 404, code: 404, status: 'Not Found', message: 'Vertex returned an empty error message', details: null,
  });
  console.log('Logs de falha simulada:', JSON.stringify([notFound, billingLog]));

  scenario = 'success';
  const before = monthlyUsage.roadmaps_created;
  const writesBefore = usageWrites;
  const concurrent = await Promise.all([request(link), request(pdfSource)]);
  assert.deepEqual(concurrent.map(result => result.status), [200, 200]);
  assert.equal(monthlyUsage.roadmaps_created, before + 2);
  assert.equal(usageWrites, writesBefore + 2);
  assert(usageConflicts > 0);
  console.log('Gerações simultâneas: HTTP 200 e 200, cada uma debitou um roteiro.');

  const clientBundle = await build({
    entryPoints: ['client/src/services/geminiService.ts'],
    bundle: true, write: false, platform: 'browser', format: 'cjs',
    plugins: [{
      name: 'test-browser-auth',
      setup(builder) {
        builder.onResolve({ filter: /^\.\/supabase$/ }, args => ({ path: args.path, namespace: 'test-auth' }));
        builder.onLoad({ filter: /.*/, namespace: 'test-auth' }, () => ({ contents: 'export const supabase = null;' }));
      },
    }],
  });
  const clientModule = { exports: {} };
  const rawResponse = Response.json({ error: 'gemini_error', message: JSON.stringify(billingLog) }, { status: 502 });
  new Function('module', 'fetch', clientBundle.outputFiles[0].text)(clientModule, async () => rawResponse);
  const snapshot = structuredClone(pdfSource);
  await assert.rejects(clientModule.exports.generateStudyGuide([pdfSource], 'NORMAL'), {
    message: 'Não foi possível gerar o roteiro agora. O estudo e suas fontes continuam na biblioteca. Tente novamente em alguns minutos.',
  });
  assert.deepEqual(pdfSource, snapshot);
  console.log('Cliente recebeu mensagem em português sem detalhes do provedor e preservou a fonte.');
} finally {
  globalThis.fetch = nativeFetch;
  GoogleAuth.prototype.getRequestHeaders = getRequestHeaders;
  console.error = nativeError;
  server.close();
}

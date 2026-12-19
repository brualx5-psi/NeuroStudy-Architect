import React from 'react';
import { OPERATOR_NAME, SUPPORT_EMAIL } from '../config/product';

const providers = [
  ['Supabase e Vercel', 'Autenticação, banco de dados, backups e operação do site.'],
  ['Google (login, Gemini e Google Cloud)', 'Login com Google e processamento do material enviado para geração de roteiros, respostas e transcrição, de acordo com o recurso usado.'],
  ['YouTube, Vimeo e sites de origem', 'Consulta do link, metadados e transcrição quando disponível, conforme a fonte escolhida. Esses sites têm políticas próprias.'],
  ['Asaas e Mercado Pago', 'Checkout do Asaas e gestão de assinaturas legadas no Mercado Pago. Os prestadores recebem os dados necessários à cobrança e confirmação dos pagamentos.'],
  ['Zoho ZeptoMail', 'Envio de mensagens transacionais e encaminhamento de solicitações de suporte. O Supabase Auth gerencia os links de acesso por e-mail.'],
  ['PubMed, OpenAlex e Crossref', 'Consultas de busca bibliográfica e resolução de DOIs quando você usa esses recursos.'],
  ['Google Books, Wikipédia e MyMemory', 'Recebem termos digitados quando você busca livros, consulta material geral ou pede a tradução de uma busca.'],
  ['Sentry, quando configurado', 'Registro de falhas técnicas para diagnóstico.'],
];

export function PrivacyPage() {
  return (
    <article className="mx-auto max-w-4xl px-4 py-10 sm:px-8 sm:py-14">
      <header className="mb-6">
        <h1 className="font-serif text-3xl font-bold text-stone-900 sm:text-4xl">Política de Privacidade</h1>
        <p className="mt-2 text-sm text-stone-700">Atualizada em dezembro de 2026</p>
      </header>
      <div className="space-y-7 rounded-2xl border border-stone-200 bg-white p-5 leading-relaxed text-stone-800 sm:p-9">
        <section>
          <h2 className="mb-2 text-xl font-bold">Responsável e contato</h2>
          <p>{OPERATOR_NAME} responde pelo tratamento de dados no NeuroStudy. Você pode enviar dúvidas e pedidos para <a className="break-words font-semibold text-teal-800 underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold">Dados que usamos e por quê</h2>
          <p>Usamos e-mail, identificador de conta e, conforme a forma de login, nome e foto para autenticar e manter seu perfil. Guardamos preferências, materiais adicionados, roteiros e progresso para oferecer a biblioteca e a revisão. Medimos o consumo para aplicar os limites do plano. Em compras, tratamos as informações necessárias à cobrança, incluindo CPF ou CNPJ quando solicitado pelo checkout. Mensagens de suporte são usadas para responder ao pedido.</p>
        </section>
        <section>
          <h2 className="mb-3 text-xl font-bold">Serviços que recebem dados</h2>
          <dl className="space-y-3">
            {providers.map(([name, purpose]) => <div key={name}><dt className="font-semibold">{name}</dt><dd>{purpose}</dd></div>)}
          </dl>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold">Retenção e cópias</h2>
          <p>Os estudos ficam vinculados à conta enquanto ela estiver ativa. Estudos movidos para a lixeira podem ser recuperados por 30 dias. Preferências, sessão e cópias locais podem permanecer no navegador até você limpar os dados do site. Registros de cobrança, suporte, segurança e backups seguem sua finalidade e os prazos legais ou técnicos aplicáveis. Você pode solicitar exclusão dos dados pelo contato acima.</p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold">Transferência internacional</h2>
          <p>Os serviços de hospedagem, e-mail e IA podem armazenar ou processar dados fora do Brasil conforme a infraestrutura usada. Você pode solicitar informações sobre os países, os prazos por fornecedor e as garantias aplicáveis à transferência internacional pelo contato desta política.</p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold">Métricas de uso</h2>
          <p>Contamos visitas à página e cliques em começar e registramos marcos de cadastro, primeiro material salvo, primeiro roteiro salvo e primeira assinatura paga. Os contadores públicos não gravam identificador de visitante, e os marcos de conta usam seu identificador interno para evitar duplicatas. O conteúdo dos estudos não é guardado nessas métricas. O navegador usa armazenamento da sessão para evitar repetições durante a visita.</p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold">Seus direitos</h2>
          <p>Pelo e-mail acima, você pode solicitar confirmação e acesso, correção, informações sobre compartilhamento, portabilidade e, nas condições previstas pela LGPD, exclusão, bloqueio ou anonimização. Quando o tratamento depender de consentimento, você pode revogá-lo.</p>
        </section>
      </div>
    </article>
  );
}

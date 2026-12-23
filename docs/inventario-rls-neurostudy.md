# Inventário de RLS do NeuroStudy

Leitura em 23/12/2026 no projeto neuro-study antes da correção. O inventário foi obtido dos catálogos de tabelas, chaves, policies e privilégios e cruzado com as queries do repositório. S, I, U e D significam SELECT, INSERT, UPDATE e DELETE. Referências à autenticação dizem respeito ao papel PostgreSQL.

| Tabela de public | RLS antes | Dono ou relação | Policies antes | Acesso da aplicação |
| --- | --- | --- | --- | --- |
| asaas_webhook_events | Desligada | user_id opcional, sem FK, associado ao evento | Nenhuma | Servidor: gravação de webhook |
| clinical_records | Ativa | patient_id → patients.id → patients.user_id | Users can CRUD own clinical records, ALL pelo paciente do dono | Sem chamada no repositório |
| coupons | Desligada | Catálogo por code, sem dono | Nenhuma | Sem chamada no repositório |
| eells_data | Ativa | patient_id → patients.id → patients.user_id | Users can CRUD own eells data, ALL pelo paciente do dono | Sem chamada no repositório |
| folders | Ativa | user_id → users.id; parent_id legado sem FK | Users can manage own folders, ALL pelo dono | Sem chamada direta |
| funnel_account_events | Ativa | user_id → auth.users.id | Nenhuma | Trigger e RPC do servidor |
| funnel_public_daily | Ativa | Agregado por dia/evento | Nenhuma | API do servidor registra visitas e cliques |
| patients | Ativa | user_id → auth.users.id | Users can CRUD own patients, ALL pelo dono | Sem chamada no repositório |
| profiles | Ativa | id → auth.users.id | Users can view/insert/update own profile, S/I/U pelo dono | Trigger de cadastro |
| studies | Ativa | user_id → users.id; folder_id → folders.id | Users can manage own studies, ALL pelo dono | Sem chamada direta |
| study_history | Ativa | user_id → auth.users.id | study_history_owner_read, S autenticado pelo dono | Cliente lê; trigger escreve |
| study_trash | Ativa | user_id → auth.users.id | read_own_recent_deletions, S autenticado pelo dono nos últimos 30 dias | Cliente lê; trigger escreve |
| user_billing | Ativa | user_id → users.id | user_billing_select_own, user_billing_insert_own, user_billing_update_own | API autenticada lê e grava via service role |
| user_data | Ativa | user_id → users.id | Allow all for authenticated users e Users can manage own user_data, ALL; user_data_owner_boundary limita ao dono e user_data_no_client_delete nega D | Cliente lê e usa RPC; extensão usa backend com service role |
| user_usage | Ativa | user_id → users.id | S/I/U do próprio consumo | Uso legado do backend e extensão |
| user_usage_monthly | Desligada | user_id obrigatório; chave única usuário/mês | Nenhuma | Cliente lê o consumo próprio; backend cria e atualiza |
| users | Ativa | id → auth.users.id | Users can view own data, ALL pelo dono | Cliente autenticado administra campos de perfil; servidor administra planos |

Antes da correção, anon e authenticated tinham privilégios de S/I/U/D/TRUNCATE/REFERENCES/TRIGGER nas três tabelas sem RLS. A view funnel_daily é security_invoker e tem leitura exclusiva do servidor. As tabelas de funil já eram internas. Nenhuma tabela precisa de leitura anônima.

Listagem, roteiro, progresso, quiz, flashcards e revisão ficam no snapshot JSON de user_data. O app carrega pela sessão autenticada e salva via save_study_snapshot. A service role tem BYPASSRLS e é mantida no servidor.

A migration de contenção retira os privilégios do cliente em coupons e asaas_webhook_events e concede SELECT em user_usage_monthly somente ao usuário autenticado dono da linha. As escritas de consumo permanecem no servidor para evitar manipulação de cotas.

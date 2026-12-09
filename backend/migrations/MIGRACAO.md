# Migração 001 — multi-tenant, categorias, QR Code e cliente opcional

## Quando roda

A migração é aplicada automaticamente na primeira abertura do banco por
`backend/src/db.js`, tanto em `npm start` quanto em `npm run seed`/testes.

Ela só executa em banco **legado**, identificado por `users` existir sem a coluna
`tenant_id`. Depois da migração, `users.tenant_id`, `schema_migrations` e
`PRAGMA user_version = 3` marcam o banco como atualizado.

## Idempotência

- A detecção do schema legado evita reaplicar a migração.
- `schema_migrations` registra a versão 3.
- `tenants.slug`, `categories(tenant_id, slug)`, usuários/e-mails, carrinhos por
  tenant e QR tokens têm restrições únicas.
- Os seeds usam `INSERT OR IGNORE`/checagem por minuto, então rodar `npm start`
  várias vezes não duplica categorias, planos, tenant ou superadmin.
- A cópia dos dados ocorre dentro de uma transação; em caso de erro, o SQLite
  faz rollback e o servidor não sobe com schema parcial.

## Backup automático

Antes de alterar o schema, o migrador executa `VACUUM INTO` e grava:

```text
backend/backups/pre-migration-AAAAMMDD-HHMMSS.db
```

Esse arquivo é uma cópia consistente do banco **antes** da migração.

## Dados migrados

| Origem | Destino |
|---|---|
| Todos os registros existentes | Tenant `Meu Negócio` (`slug = default`) |
| `users` antigos | `users.tenant_id = default`; admin continua admin |
| `carts` antigos | categoria **Drift** + `qr_token` UUID v4 |
| `pricing_plans` antigos | `tenant_id = default`, `category_id = NULL` (globais) |
| `sessions` e `session_events` | `tenant_id = default`; `cliente_nome` passa a aceitar NULL |
| `settings` | chave composta `(tenant_id, chave)` |
| `cash_closures` | único por `(tenant_id, data)` |
| — | Categorias Drift, Kart, Patinete e Quadriciclo |
| — | Planos padrão de 5/10/15 min (sem duplicar minutos existentes) |
| — | Superadmin criado pelo seed (`SUPERADMIN_*`) |

## Verificação pós-migração

```bash
cd /home/lucas/Documents/DriftApp
npm run seed
```

Saída esperada: `[seed] Nada a fazer: Banco já possui usuários.`

Opcionalmente, confira o banco:

```bash
sqlite3 backend/data/drift.db "PRAGMA foreign_key_check; SELECT * FROM tenants;"
```

## Rollback

O rollback recomendado é restaurar a cópia automática. Ele desfaz **todas** as
mudanças de schema e volta os dados ao estado anterior.

```bash
cd /home/lucas/Documents/DriftApp
# 1. pare o servidor (Ctrl+C)
# 2. guarde o estado atual, inclusive WAL
cp backend/data/drift.db backend/backups/antes-rollback-$(date +%Y%m%d-%H%M%S).db
# 3. escolha o backup pre-migration mais recente
ls -lt backend/backups/pre-migration-*.db | head
# 4. restaure (substitua o nome abaixo pelo escolhido)
cp backend/backups/pre-migration-20261029-030446.db backend/data/drift.db
rm -f backend/data/drift.db-wal backend/data/drift.db-shm
# 5. suba o código anterior e o servidor
npm start
```

O arquivo SQL de referência do schema final é
[`001_multi_tenant.sql`](./001_multi_tenant.sql). Ele é idempotente para criação
de schema novo (`CREATE TABLE/INDEX IF NOT EXISTS`); a cópia de dados legados e
o controle de versão são feitos pelo runner em `backend/src/db.js`.

## Migração 002 (v4) — superadmin, sistema, telefone, som e status

A versão 4 adiciona:

- `tenants.excluido_em` (soft delete);
- `users.telefone` (E.164 brasileiro);
- `cart_status_events`, `audit_logs`, `user_sound_preferences`, `global_announcements`;
- padrões de som por tenant (`som_fim`, `som_repetir`) sem sobrescrever escolhas existentes.

O runner cria um novo backup antes de adicionar as colunas e usa
`ALTER TABLE ... ADD COLUMN` somente quando a coluna ainda não existe. O schema
de referência está em [`002_superadmin_system_sounds.sql`](./002_superadmin_system_sounds.sql).

### Rollback v4

Pare o servidor e restaure o backup mais recente que comece com
`pre-migration-` ou o backup manual `pre-v4-*.db`:

```bash
cd /home/lucas/Documents/DriftApp
cp backend/data/drift.db backend/backups/antes-rollback-v4.db
cp backend/backups/pre-v4-20261029-011445.db backend/data/drift.db
rm -f backend/data/drift.db-wal backend/data/drift.db-shm
npm start
```

Na primeira abertura após restaurar, o código v4 migra novamente o banco v3 e
recria as estruturas. Para voltar também o código, use a versão anterior do app.

## Migração 003 (v5) — timer livre e Web Push

A versão 5:

- reconstrói `sessions` para permitir `minutos_contratados = 0` e
  `fim_previsto_em NULL`;
- preserva todos os IDs, sessões e eventos;
- cria `push_subscriptions`;
- cria backup automático antes da reconstrução.

Schema de referência: [`003_timer_livre_push.sql`](./003_timer_livre_push.sql).

### Rollback v5

Pare o servidor e restaure o backup `pre-migration-*.db` mais recente criado
antes da v5. Para voltar também o comportamento do app, use a versão anterior.

## Migração 004 (v6) — auditoria de alteração de senha

A versão 6 reconstrói `audit_logs` para permitir `tenant_id NULL` e adiciona
`tipo` (`impersonation` ou `password_change`). Os registros antigos são copiados
como `impersonation`. A alteração de senha do superadmin é registrada com
`tipo='password_change'`, `tenant_id=NULL`, `superadmin_id`, IP, user-agent e início/fim.

Rota: `PUT /api/superadmin/password` com `{ senha_atual, nova_senha }`
(mínimo 6 caracteres; senha atual validada com bcrypt).

Schema de referência: [`004_superadmin_password_audit.sql`](./004_superadmin_password_audit.sql).

## Migração 005 (v7) — push ativado por padrão

Adiciona `users.push_enabled INTEGER NOT NULL DEFAULT 1`. Não altera
`push_subscriptions`. A inscrição por dispositivo continua sendo a fonte de
verdade do toggle; `push_enabled` registra a preferência do usuário
(`Agora não` = 0, inscrição = 1).

Schema de referência: [`005_push_enabled.sql`](./005_push_enabled.sql).

## Migração 006 (v8) — equipamentos coletivos

Adiciona `carts.capacidade_maxima` (default `1`), remove o índice único que
impedia duas sessões ativas no mesmo carrinho e cria um índice não único para
consultas de ocupação. O status `lotado` é calculado pela API a partir de
`count(sessões ativas) >= capacidade_maxima`; ele não é gravado no banco.

Schema de referência: [`006_capacidade_coletiva.sql`](./006_capacidade_coletiva.sql).

## Migração 007 (v9) — descrição breve do brinquedo

Adiciona `carts.descricao TEXT` (opcional). O campo aparece no cadastro/edição
como “Descrição breve” e é exibido abaixo do código nos cards do dashboard e da
tela de brinquedos, ajudando a identificar o equipamento quando a foto falha.
O runner cria backup antes do `ALTER TABLE` e registra a versão 9.

Schema de referência: [`007_descricao_brinquedo.sql`](./007_descricao_brinquedo.sql).

## Migração 008 (v10) — transferência de brinquedo

A sessão pode trocar de brinquedo sem resetar o timer: o `session_events` passa
a aceitar o tipo `transferencia`, com payload contendo o brinquedo de origem,
o destino e o motivo opcional. O runner reconstrói a tabela com backup
automático, preservando IDs, payloads e datas dos eventos existentes.

Schema de referência: [`008_transferencia_sessao.sql`](./008_transferencia_sessao.sql).

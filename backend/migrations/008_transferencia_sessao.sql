-- ============================================================================
-- Leao Brinquedos — migração 008 (v10): transferência de brinquedo na sessão
-- ============================================================================
-- A tabela session_events precisa aceitar o novo tipo 'transferencia'.
-- Como o CHECK constraint não pode ser alterado com ALTER TABLE, o runner em
-- backend/src/db.js reconstrói a tabela preservando IDs, payloads e datas,
-- com backup automático antes da operação.
-- ============================================================================

PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

CREATE TABLE session_events_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL REFERENCES tenants(id),
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN (
    'inicio', 'renovacao', 'transferencia', 'encerramento', 'cancelamento',
    'pagamento', 'edicao_valor', 'edicao_cliente', 'exclusao'
  )),
  payload_json TEXT,
  usuario_id INTEGER REFERENCES users(id),
  criado_em TEXT NOT NULL
);

INSERT INTO session_events_new
  (id, tenant_id, session_id, tipo, payload_json, usuario_id, criado_em)
SELECT id, tenant_id, session_id, tipo, payload_json, usuario_id, criado_em
FROM session_events;

DROP TABLE session_events;
ALTER TABLE session_events_new RENAME TO session_events;

CREATE INDEX IF NOT EXISTS idx_session_events_tenant ON session_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_session_events_session ON session_events(session_id, criado_em);

COMMIT;
PRAGMA foreign_keys = ON;

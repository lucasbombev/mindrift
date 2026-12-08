-- ============================================================================
-- Leao Brinquedos — migração 007 (v9): descrição breve do brinquedo
-- ============================================================================
-- Campo opcional exibido abaixo do código nos cards do painel e do cadastro.
-- O runner em backend/src/db.js detecta a ausência da coluna e executa o
-- ALTER TABLE dentro da migração v9, com backup automático antes da alteração.
-- ============================================================================

ALTER TABLE carts ADD COLUMN descricao TEXT;

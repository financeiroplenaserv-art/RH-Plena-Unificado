-- 180_vt_exclusoes_carga.sql
-- Módulo VT — "Tirar desta carga" (pedido da gestora, 28/11/2026): tira UMA pessoa do lote
-- SÓ daquela competência (ex.: já recebeu, vai sair), com motivo obrigatório e registro de
-- quem tirou. Apagar linha do Excel não adianta (TXT da Riocard e Fechamento usam o lote).
-- A pessoa tirada não entra no lote (nem o extra do mês dela); "Devolver à carga" apaga a linha.
-- PREPARADA, NÃO aplicada. Idempotente. Sem begin/commit (o teste monta a transação).
--
-- RLS: SELECT autenticado; INSERT/UPDATE/DELETE is_editor() (como vt_extras_mensais).
-- GRANT explícito, REVOKE de anon e de TRUNCATE/REFERENCES/TRIGGER de authenticated
-- (AGENTS.md §8, como a 179). Auditoria auditar_operacao.

CREATE TABLE IF NOT EXISTS public.vt_exclusoes_carga (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.colaboradores(id) ON DELETE CASCADE,
  competencia text NOT NULL CHECK (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  motivo text NOT NULL CHECK (length(btrim(motivo)) > 0),
  excluido_por uuid,
  excluido_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (colaborador_id, competencia)
);

CREATE INDEX IF NOT EXISTS vt_exclusoes_carga_competencia_idx
  ON public.vt_exclusoes_carga (competencia);

ALTER TABLE public.vt_exclusoes_carga ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vt_exclusoes_carga_select" ON public.vt_exclusoes_carga;
DROP POLICY IF EXISTS "vt_exclusoes_carga_insert" ON public.vt_exclusoes_carga;
DROP POLICY IF EXISTS "vt_exclusoes_carga_update" ON public.vt_exclusoes_carga;
DROP POLICY IF EXISTS "vt_exclusoes_carga_delete" ON public.vt_exclusoes_carga;
CREATE POLICY "vt_exclusoes_carga_select" ON public.vt_exclusoes_carga FOR SELECT TO authenticated
  USING (true);
CREATE POLICY "vt_exclusoes_carga_insert" ON public.vt_exclusoes_carga FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_editor()));
CREATE POLICY "vt_exclusoes_carga_update" ON public.vt_exclusoes_carga FOR UPDATE TO authenticated
  USING ((SELECT public.is_editor())) WITH CHECK ((SELECT public.is_editor()));
CREATE POLICY "vt_exclusoes_carga_delete" ON public.vt_exclusoes_carga FOR DELETE TO authenticated
  USING ((SELECT public.is_editor()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vt_exclusoes_carga TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vt_exclusoes_carga TO service_role;
REVOKE ALL ON public.vt_exclusoes_carga FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.vt_exclusoes_carga FROM authenticated;

DROP TRIGGER IF EXISTS trg_auditoria_vt_exclusoes_carga ON public.vt_exclusoes_carga;
CREATE TRIGGER trg_auditoria_vt_exclusoes_carga
  AFTER INSERT OR UPDATE OR DELETE ON public.vt_exclusoes_carga
  FOR EACH ROW EXECUTE FUNCTION public.auditar_operacao();

-- Bloco final: aborta se algo chegou corrompido (acento perdido no caminho).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'vt_exclusoes_carga'
                AND (policyname LIKE '%' || chr(65533) || '%'
                     OR coalesce(qual, '') LIKE '%' || chr(65533) || '%'
                     OR coalesce(with_check, '') LIKE '%' || chr(65533) || '%')) THEN
    RAISE EXCEPTION '180: policy de vt_exclusoes_carga com caractere corrompido (chr 65533) — aplique pelo script de ARQUIVO UTF-8';
  END IF;
  IF coalesce(obj_description('public.vt_exclusoes_carga'::regclass, 'pg_class'), '') LIKE '%' || chr(65533) || '%' THEN
    RAISE EXCEPTION '180: comentário de vt_exclusoes_carga com caractere corrompido (chr 65533)';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.vt_exclusoes_carga'::regclass
                AND pg_get_constraintdef(oid) LIKE '%' || chr(65533) || '%') THEN
    RAISE EXCEPTION '180: constraint de vt_exclusoes_carga com caractere corrompido (chr 65533)';
  END IF;
END $$;

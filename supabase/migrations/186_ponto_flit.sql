-- 186_ponto_flit.sql
-- Integração DIÁRIA Flit → CORH (Edge Function sync-flit), substituindo a
-- importação do espelho PDF em Adicionais e Ocorrências. Plano e decisões da
-- gestora: docs/HANDOFF_09-12-2026_FLIT_API.md §9; passo a passo de aplicação:
-- docs/APLICAR_SYNC_FLIT.md.
--
-- PREPARADA, NÃO APLICADA. Aplicar só com backup, teste em transação desfeita
-- (scripts/flit/testar-186-transacao.ps1) e autorização da gestora, pelo script
-- de ARQUIVO UTF-8 (acentos). Sem begin/commit (o teste monta a transação).
--
-- (A) ponto_flit_dias — base mínima do Flit por colaborador × dia (LGPD: sem
--     nome, PIS, CPF, horários nem histórico; só o tipo da ocorrência, se teve
--     batida e se o dia foi editado no Flit).
-- (B) ponto_flit_sync_log — uma linha por execução (cron ou botão).
-- (C) ponto_flit_fila — faltas e atestados sugeridos para Ocorrências. Nunca
--     vira ocorrência sozinho: o RH confirma (1 clique) ou descarta com motivo.
-- (D) RPCs flit_confirmar_item_fila / flit_descartar_item_fila (SECURITY
--     DEFINER) — única via de escrita de authenticated na fila.
-- (E) configuracoes 'flit_sync_config' ({"modo":"sombra"|"gravar"}) — só
--     admin/adm altera (policy RESTRICTIVE); a linha começa em "sombra".
--
-- Escrita nas três tabelas: SOMENTE service_role (a Edge Function) e as RPCs.
-- Leitura: is_editor() (admin, adm, gestor, rh, dp1, dp2, mesa) em
-- ponto_flit_dias e no log — o mesmo escopo do ponto_espelho_arquivos (094),
-- que também guarda dado de ponto. A FILA é lida por pode_decidir_fila_flit()
-- (is_editor() + financeiro e inspetoria — decisão da gestora, 09/12/2026).

-- =====================================================================
-- (A) ponto_flit_dias
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.ponto_flit_dias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.colaboradores(id) ON DELETE CASCADE,
  data date NOT NULL,
  tipo_realizado text,
  tipo_previsto text,
  tem_batida boolean NOT NULL DEFAULT false,
  editado_no_flit boolean NOT NULL DEFAULT false,
  status_mapeado text CHECK (
    status_mapeado IS NULL
    OR status_mapeado IN ('trabalhou', 'falta', 'ferias', 'afastado', 'folga', 'folga_substituicao')
  ),
  tipo_anterior text,
  mudou_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (colaborador_id, data)
);

CREATE INDEX IF NOT EXISTS ponto_flit_dias_data_idx ON public.ponto_flit_dias (data);

-- =====================================================================
-- (B) ponto_flit_sync_log
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.ponto_flit_sync_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inicio timestamptz NOT NULL DEFAULT now(),
  fim timestamptz,
  origem text NOT NULL CHECK (origem IN ('cron', 'manual')),
  usuario_id uuid,
  modo text NOT NULL CHECK (modo IN ('sombra', 'gravar')),
  ok boolean,
  periodo_inicio date,
  periodo_fim date,
  ponto_ate date,
  registros integer NOT NULL DEFAULT 0,
  dias_buscados integer NOT NULL DEFAULT 0,
  invalidos integer NOT NULL DEFAULT 0,
  colaboradores_casados integer NOT NULL DEFAULT 0,
  cpfs_nao_encontrados integer NOT NULL DEFAULT 0,
  dias_ponto_gravados integer NOT NULL DEFAULT 0,
  mudariam integer NOT NULL DEFAULT 0,
  gravados integer NOT NULL DEFAULT 0,
  mantidos_substituto integer NOT NULL DEFAULT 0,
  sem_vinculo integer NOT NULL DEFAULT 0,
  em_revisao integer NOT NULL DEFAULT 0,
  sem_registro_flit integer NOT NULL DEFAULT 0,
  fila_novos integer NOT NULL DEFAULT 0,
  fila_obsoletos integer NOT NULL DEFAULT 0,
  diferencas jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(diferencas) = 'object'),
  avisos jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(avisos) = 'array'),
  erro text
);

CREATE INDEX IF NOT EXISTS ponto_flit_sync_log_inicio_idx ON public.ponto_flit_sync_log (inicio DESC);

-- =====================================================================
-- (C) ponto_flit_fila
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.ponto_flit_fila (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL REFERENCES public.colaboradores(id) ON DELETE CASCADE,
  natureza text NOT NULL CHECK (natureza IN ('falta', 'atestado')),
  tipo text NOT NULL CHECK (btrim(tipo) <> ''),
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  dias integer NOT NULL CHECK (dias > 0),
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'confirmada', 'descartada', 'obsoleta')),
  chave text NOT NULL UNIQUE,
  ocorrencia_id uuid REFERENCES public.ocorrencias(id) ON DELETE SET NULL,
  motivo_descarte text,
  decidido_por uuid,
  decidido_em timestamptz,
  obsoleta_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ponto_flit_fila_periodo_ck CHECK (data_fim >= data_inicio),
  CONSTRAINT ponto_flit_fila_descarte_ck CHECK (
    status <> 'descartada' OR (motivo_descarte IS NOT NULL AND btrim(motivo_descarte) <> '')
  )
);

CREATE INDEX IF NOT EXISTS ponto_flit_fila_status_idx ON public.ponto_flit_fila (status, data_inicio);
CREATE INDEX IF NOT EXISTS ponto_flit_fila_colaborador_idx ON public.ponto_flit_fila (colaborador_id, data_inicio);

-- =====================================================================
-- Quem decide a fila de faltas e atestados (decisão da gestora, 09/12/2026)
-- =====================================================================
-- Os perfis de is_editor() MAIS financeiro e inspetoria — os mesmos que podem
-- INSERIR em ocorrencias (policy "Permitir insert de ocorrencias", migrations
-- 087/098; conferido em produção em 09/12/2026). A confirmação cria a
-- ocorrência pelo cliente, então quem decide precisa poder inserir.
-- ponto_flit_dias e o log continuam só is_editor().
CREATE OR REPLACE FUNCTION public.pode_decidir_fila_flit()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfis
    WHERE id = auth.uid()
      AND nivel_acesso IN ('admin', 'adm', 'gestor', 'rh', 'dp1', 'dp2', 'mesa', 'financeiro', 'inspetoria')
  );
$$;
REVOKE ALL ON FUNCTION public.pode_decidir_fila_flit() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pode_decidir_fila_flit() FROM anon;
GRANT EXECUTE ON FUNCTION public.pode_decidir_fila_flit() TO authenticated, service_role;

-- Leitura de ponto_flit_dias (decisão da gestora em 09/12/2026): além dos
-- editores, financeiro e dp3 leem — eles veem a aba VT → Fechamento, que
-- passa a conferir os dias pelo Flit. A tabela não tem nome, CPF, PIS nem
-- horários (só o tipo do dia). O log segue só is_editor().
CREATE OR REPLACE FUNCTION public.pode_ler_ponto_flit_dias()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_editor() OR EXISTS (
    SELECT 1
    FROM public.perfis
    WHERE id = auth.uid()
      AND nivel_acesso IN ('financeiro', 'dp3')
  );
$$;
REVOKE ALL ON FUNCTION public.pode_ler_ponto_flit_dias() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pode_ler_ponto_flit_dias() FROM anon;
GRANT EXECUTE ON FUNCTION public.pode_ler_ponto_flit_dias() TO authenticated, service_role;

-- =====================================================================
-- RLS, GRANTs e auditoria (AGENTS.md §8)
-- =====================================================================
ALTER TABLE public.ponto_flit_dias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ponto_flit_sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ponto_flit_fila ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ponto_flit_dias_select ON public.ponto_flit_dias;
CREATE POLICY ponto_flit_dias_select ON public.ponto_flit_dias
  FOR SELECT TO authenticated USING (public.pode_ler_ponto_flit_dias());
DROP POLICY IF EXISTS ponto_flit_sync_log_select ON public.ponto_flit_sync_log;
CREATE POLICY ponto_flit_sync_log_select ON public.ponto_flit_sync_log
  FOR SELECT TO authenticated USING (public.is_editor());
DROP POLICY IF EXISTS ponto_flit_fila_select ON public.ponto_flit_fila;
CREATE POLICY ponto_flit_fila_select ON public.ponto_flit_fila
  FOR SELECT TO authenticated USING (public.pode_decidir_fila_flit());
-- Sem policy de INSERT/UPDATE/DELETE para authenticated: escrita só pela
-- service_role (Edge Function) e pelas RPCs SECURITY DEFINER abaixo.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ponto_flit_dias TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ponto_flit_sync_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ponto_flit_fila TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ponto_flit_dias TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ponto_flit_sync_log TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ponto_flit_fila TO service_role;
-- Defesa em profundidade: mesmo com o GRANT padrão, authenticated não escreve
-- (não há policy) — e a revogação explícita deixa isso claro no catálogo.
REVOKE INSERT, UPDATE, DELETE ON public.ponto_flit_dias FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ponto_flit_sync_log FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.ponto_flit_fila FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.ponto_flit_dias FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.ponto_flit_sync_log FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.ponto_flit_fila FROM authenticated;
REVOKE ALL ON public.ponto_flit_dias FROM anon;
REVOKE ALL ON public.ponto_flit_sync_log FROM anon;
REVOKE ALL ON public.ponto_flit_fila FROM anon;

-- Auditoria: a fila e o log (decisões humanas e execuções). ponto_flit_dias
-- NÃO é auditada linha a linha: ~10 mil upserts por período encheriam o
-- log_auditoria; as mudanças de tipo ficam em tipo_anterior/mudou_em.
DROP TRIGGER IF EXISTS trg_auditoria_ponto_flit_fila ON public.ponto_flit_fila;
CREATE TRIGGER trg_auditoria_ponto_flit_fila
  AFTER INSERT OR UPDATE OR DELETE ON public.ponto_flit_fila
  FOR EACH ROW EXECUTE FUNCTION public.auditar_operacao();
DROP TRIGGER IF EXISTS trg_auditoria_ponto_flit_sync_log ON public.ponto_flit_sync_log;
CREATE TRIGGER trg_auditoria_ponto_flit_sync_log
  AFTER INSERT OR UPDATE OR DELETE ON public.ponto_flit_sync_log
  FOR EACH ROW EXECUTE FUNCTION public.auditar_operacao();

-- =====================================================================
-- (D) RPCs da fila
-- =====================================================================
-- Quem decide: pode_decidir_fila_flit() (is_editor() + financeiro e inspetoria).

CREATE OR REPLACE FUNCTION public.flit_confirmar_item_fila(p_id uuid, p_ocorrencia_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.ponto_flit_fila;
  v_oc record;
BEGIN
  IF NOT public.pode_decidir_fila_flit() THEN
    RAISE EXCEPTION 'Seu perfil não pode confirmar itens da fila do Flit';
  END IF;
  SELECT * INTO v_item FROM public.ponto_flit_fila WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item da fila não encontrado'; END IF;
  IF v_item.status <> 'pendente' THEN
    RAISE EXCEPTION 'O item não está pendente (status atual: %)', v_item.status;
  END IF;
  SELECT id, colaborador_id, tipo_ocorrencia, data_ocorrencia INTO v_oc
    FROM public.ocorrencias WHERE id = p_ocorrencia_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ocorrência não encontrada'; END IF;
  IF v_oc.colaborador_id IS DISTINCT FROM v_item.colaborador_id
     OR v_oc.tipo_ocorrencia IS DISTINCT FROM v_item.tipo
     OR v_oc.data_ocorrencia IS DISTINCT FROM v_item.data_inicio THEN
    RAISE EXCEPTION 'A ocorrência não corresponde ao item da fila (colaborador, tipo e data precisam ser iguais)';
  END IF;
  UPDATE public.ponto_flit_fila
     SET status = 'confirmada', ocorrencia_id = p_ocorrencia_id,
         decidido_por = auth.uid(), decidido_em = now(), atualizado_em = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id, 'status', 'confirmada', 'ocorrencia_id', p_ocorrencia_id);
END $$;

CREATE OR REPLACE FUNCTION public.flit_descartar_item_fila(p_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.ponto_flit_fila;
BEGIN
  IF NOT public.pode_decidir_fila_flit() THEN
    RAISE EXCEPTION 'Seu perfil não pode descartar itens da fila do Flit';
  END IF;
  IF p_motivo IS NULL OR btrim(p_motivo) = '' THEN
    RAISE EXCEPTION 'Informe o motivo do descarte';
  END IF;
  SELECT * INTO v_item FROM public.ponto_flit_fila WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item da fila não encontrado'; END IF;
  IF v_item.status NOT IN ('pendente', 'obsoleta') THEN
    RAISE EXCEPTION 'O item não pode ser descartado (status atual: %)', v_item.status;
  END IF;
  UPDATE public.ponto_flit_fila
     SET status = 'descartada', motivo_descarte = btrim(p_motivo),
         decidido_por = auth.uid(), decidido_em = now(), atualizado_em = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id, 'status', 'descartada');
END $$;

REVOKE ALL ON FUNCTION public.flit_confirmar_item_fila(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.flit_confirmar_item_fila(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.flit_confirmar_item_fila(uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.flit_descartar_item_fila(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.flit_descartar_item_fila(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.flit_descartar_item_fila(uuid, text) TO authenticated, service_role;

-- =====================================================================
-- (E) Configuração do modo (sombra × gravar)
-- =====================================================================
-- Começa em SOMBRA: a function grava só ponto_flit_dias, a fila e o log, sem
-- tocar no calendario_adicionais. Ligar a gravação = UPDATE desta linha
-- (docs/APLICAR_SYNC_FLIT.md), só com autorização da gestora.
INSERT INTO public.configuracoes (chave, valor, descricao)
VALUES ('flit_sync_config', '{"modo":"sombra"}',
        'Integração diária Flit (sync-flit): "sombra" = só compara; "gravar" = grava no calendário de adicionais')
ON CONFLICT (chave) DO NOTHING;

-- As policies de configuracoes (015) deixam qualquer editor escrever qualquer
-- chave. Para esta chave, só admin/adm (RESTRICTIVE = soma-se às demais com AND).
DROP POLICY IF EXISTS flit_sync_config_insert_admin ON public.configuracoes;
CREATE POLICY flit_sync_config_insert_admin ON public.configuracoes
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (chave <> 'flit_sync_config' OR public.is_admin());
DROP POLICY IF EXISTS flit_sync_config_update_admin ON public.configuracoes;
CREATE POLICY flit_sync_config_update_admin ON public.configuracoes
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (chave <> 'flit_sync_config' OR public.is_admin())
  WITH CHECK (chave <> 'flit_sync_config' OR public.is_admin());
DROP POLICY IF EXISTS flit_sync_config_delete_admin ON public.configuracoes;
CREATE POLICY flit_sync_config_delete_admin ON public.configuracoes
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (chave <> 'flit_sync_config' OR public.is_admin());

-- =====================================================================
-- Trava de codificação: aborta se algum acento chegou corrompido
-- =====================================================================
DO $$
BEGIN
  IF pg_get_functiondef('public.flit_confirmar_item_fila(uuid,uuid)'::regprocedure) LIKE '%' || chr(65533) || '%'
     OR pg_get_functiondef('public.flit_descartar_item_fila(uuid,text)'::regprocedure) LIKE '%' || chr(65533) || '%' THEN
    RAISE EXCEPTION '186: função com caractere corrompido (chr 65533) — aplique pelo script de ARQUIVO UTF-8';
  END IF;
END $$;

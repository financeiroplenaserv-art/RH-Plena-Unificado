-- 181_vt_lotes_partes.sql
-- VT — carga do mes em PARTES (decisao da gestora, 29/11/2026): dezembro foi comprado ate 15/12 e a
-- 2a parte (16 a 31) sai como LOTE SEPARADO. Sem tabela nova (sem GRANT). Sem begin/commit no arquivo:
-- o script de teste monta a transacao. NAO APLICADA em producao.
--
-- (A) vt_carga_lotes.parte (1 = padrao): o indice unico de lote confirmado passa a ser por
--     (competencia, parte) em vez de so competencia.
-- (B) vt_salvar_rascunho_lote recriada: grava a parte (vem de fonte.parte; ausente = 1) e recusa
--     parte > 1 sem a parte anterior CONFIRMADA na mesma competencia.
-- Confirmacao/substituicao nao mudam: o indice unico novo ja garante uma confirmada por parte.

ALTER TABLE public.vt_carga_lotes
  ADD COLUMN IF NOT EXISTS parte integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.vt_carga_lotes'::regclass AND conname = 'vt_carga_lotes_parte_ck') THEN
    ALTER TABLE public.vt_carga_lotes
      ADD CONSTRAINT vt_carga_lotes_parte_ck CHECK (parte BETWEEN 1 AND 9);
  END IF;
END $$;

DROP INDEX IF EXISTS public.vt_carga_lotes_competencia_confirmada_unica_idx;
CREATE UNIQUE INDEX IF NOT EXISTS vt_carga_lotes_competencia_parte_confirmada_unica_idx
  ON public.vt_carga_lotes (competencia, parte) WHERE status = 'confirmado';

CREATE OR REPLACE FUNCTION public.vt_salvar_rascunho_lote(p_lote jsonb, p_versao_esperada integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid := (p_lote->>'id')::uuid;
  v_versao integer := (p_lote->>'versaoConteudo')::integer;
  v_hash text := p_lote->>'conteudoHash';
  v_parte integer := COALESCE(NULLIF(p_lote->'fonte'->>'parte', '')::integer, 1);
  v_existente public.vt_carga_lotes;
  v_linha public.vt_carga_lotes;
BEGIN
  IF NOT public.is_editor() THEN RAISE EXCEPTION 'Somente editores podem salvar lotes de VT'; END IF;
  IF p_lote->>'status' <> 'rascunho' THEN RAISE EXCEPTION 'O lote salvo precisa estar em rascunho'; END IF;
  IF v_versao IS NULL OR v_versao < 1 THEN RAISE EXCEPTION 'Versão de conteúdo inválida'; END IF;
  IF v_hash IS NULL OR v_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Hash de conteúdo inválido'; END IF;
  IF v_parte < 1 OR v_parte > 9 THEN RAISE EXCEPTION 'Parte do lote inválida'; END IF;

  IF v_parte > 1 AND NOT EXISTS (
    SELECT 1 FROM public.vt_carga_lotes
     WHERE competencia = p_lote->>'competencia' AND parte = v_parte - 1 AND status = 'confirmado'
  ) THEN
    RAISE EXCEPTION 'A parte anterior desta competência precisa estar confirmada';
  END IF;

  SELECT * INTO v_existente FROM public.vt_carga_lotes WHERE id = v_id FOR UPDATE;
  IF FOUND THEN
    IF v_existente.status <> 'rascunho' OR v_existente.versao_conteudo <> p_versao_esperada
       OR v_versao <> v_existente.versao_conteudo + 1 THEN
      RAISE EXCEPTION 'O rascunho mudou ou já foi confirmado por outro operador';
    END IF;
    IF v_existente.parte <> v_parte THEN
      RAISE EXCEPTION 'A parte de um lote existente não pode mudar';
    END IF;
  ELSIF p_versao_esperada <> 0 OR v_versao <> 1 THEN
    RAISE EXCEPTION 'Lote novo precisa começar na versão 1';
  END IF;

  INSERT INTO public.vt_carga_lotes (
    id, competencia, parte, status, versao_conteudo, conteudo_hash,
    versao_calculo, versao_regras, fonte, linhas, totais_por_colaborador,
    pendencias, necessidade_centavos, ajuste_centavos, valor_centavos,
    confirmacao, lote_substituido_id
  ) VALUES (
    v_id, p_lote->>'competencia', v_parte, 'rascunho', v_versao, v_hash,
    p_lote->>'versaoCalculo', p_lote->'versaoRegras', p_lote->'fonte',
    COALESCE(p_lote->'linhas', '[]'::jsonb),
    COALESCE(p_lote->'totaisPorColaborador', '[]'::jsonb),
    COALESCE(p_lote->'pendencias', '[]'::jsonb),
    (p_lote->>'necessidadeCentavos')::integer,
    (p_lote->>'ajusteCentavos')::integer,
    (p_lote->>'valorCentavos')::integer,
    NULL, NULLIF(p_lote->>'loteSubstituidoId', '')::uuid
  )
  ON CONFLICT (id) DO UPDATE SET
    competencia = EXCLUDED.competencia,
    versao_conteudo = EXCLUDED.versao_conteudo,
    conteudo_hash = EXCLUDED.conteudo_hash,
    versao_calculo = EXCLUDED.versao_calculo,
    versao_regras = EXCLUDED.versao_regras,
    fonte = EXCLUDED.fonte,
    linhas = EXCLUDED.linhas,
    totais_por_colaborador = EXCLUDED.totais_por_colaborador,
    pendencias = EXCLUDED.pendencias,
    necessidade_centavos = EXCLUDED.necessidade_centavos,
    ajuste_centavos = EXCLUDED.ajuste_centavos,
    valor_centavos = EXCLUDED.valor_centavos,
    confirmacao = NULL,
    lote_substituido_id = EXCLUDED.lote_substituido_id
  RETURNING * INTO v_linha;
  RETURN public.vt_lote_json(v_linha);
END $$;

REVOKE ALL ON FUNCTION public.vt_salvar_rascunho_lote(jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vt_salvar_rascunho_lote(jsonb, integer) TO authenticated, service_role;

-- Bloco final: aborta se algo chegou corrompido (acento perdido no caminho).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc
              WHERE proname = 'vt_salvar_rascunho_lote' AND pronamespace = 'public'::regnamespace
                AND pg_get_functiondef(oid) LIKE '%' || chr(65533) || '%') THEN
    RAISE EXCEPTION '181: vt_salvar_rascunho_lote com caractere corrompido (chr 65533) — aplique pelo script de ARQUIVO UTF-8';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.vt_carga_lotes'::regclass
                AND pg_get_constraintdef(oid) LIKE '%' || chr(65533) || '%') THEN
    RAISE EXCEPTION '181: constraint de vt_carga_lotes com caractere corrompido (chr 65533)';
  END IF;
END $$;

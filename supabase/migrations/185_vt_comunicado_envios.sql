-- 185_vt_comunicado_envios.sql
-- VT — histórico das agendas/comunicados enviados, por pessoa e revisão.
-- Permite comparar a última agenda ENVIADA com a carga CONFIRMADA atual e gerar
-- retificação só de quem mudou. O histórico é append-only para authenticated:
-- leitura autenticada e escrita somente pela RPC, numa transação.
-- APLICADA via Management API em 04/12/2026. Sem begin/commit (o teste monta a transação).

CREATE TABLE IF NOT EXISTS public.vt_comunicado_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia text NOT NULL CHECK (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  parte integer NOT NULL DEFAULT 1 CHECK (parte BETWEEN 1 AND 9),
  revisao integer NOT NULL CHECK (revisao > 0),
  lote_id uuid NOT NULL REFERENCES public.vt_carga_lotes(id) ON DELETE RESTRICT,
  tipo text NOT NULL DEFAULT 'comunicado' CHECK (tipo IN ('comunicado', 'registro_manual')),
  arquivo_nome text NOT NULL,
  arquivo_sha256 text CHECK (arquivo_sha256 IS NULL OR arquivo_sha256 ~ '^[0-9a-f]{64}$'),
  enviado_por uuid,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competencia, parte, revisao)
);

CREATE TABLE IF NOT EXISTS public.vt_comunicado_envio_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  envio_id uuid NOT NULL REFERENCES public.vt_comunicado_envios(id) ON DELETE CASCADE,
  colaborador_id uuid NOT NULL REFERENCES public.colaboradores(id) ON DELETE RESTRICT,
  conteudo_hash text NOT NULL CHECK (conteudo_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  UNIQUE (envio_id, colaborador_id)
);

CREATE INDEX IF NOT EXISTS vt_comunicado_envios_lote_idx ON public.vt_comunicado_envios (lote_id);
CREATE INDEX IF NOT EXISTS vt_comunicado_envios_competencia_idx
  ON public.vt_comunicado_envios (competencia, parte, revisao DESC);
CREATE INDEX IF NOT EXISTS vt_comunicado_envio_itens_colaborador_idx
  ON public.vt_comunicado_envio_itens (colaborador_id, envio_id);

ALTER TABLE public.vt_comunicado_envios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vt_comunicado_envio_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vt_comunicado_envios_select ON public.vt_comunicado_envios;
CREATE POLICY vt_comunicado_envios_select ON public.vt_comunicado_envios
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS vt_comunicado_envio_itens_select ON public.vt_comunicado_envio_itens;
CREATE POLICY vt_comunicado_envio_itens_select ON public.vt_comunicado_envio_itens
  FOR SELECT TO authenticated USING (true);

GRANT SELECT ON public.vt_comunicado_envios TO authenticated;
GRANT SELECT ON public.vt_comunicado_envio_itens TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vt_comunicado_envios TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vt_comunicado_envio_itens TO service_role;
REVOKE ALL ON public.vt_comunicado_envios FROM anon;
REVOKE ALL ON public.vt_comunicado_envio_itens FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.vt_comunicado_envios FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.vt_comunicado_envio_itens FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.vt_comunicado_envios FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.vt_comunicado_envio_itens FROM authenticated;

DROP TRIGGER IF EXISTS trg_auditoria_vt_comunicado_envios ON public.vt_comunicado_envios;
CREATE TRIGGER trg_auditoria_vt_comunicado_envios
  AFTER INSERT OR UPDATE OR DELETE ON public.vt_comunicado_envios
  FOR EACH ROW EXECUTE FUNCTION public.auditar_operacao();
DROP TRIGGER IF EXISTS trg_auditoria_vt_comunicado_envio_itens ON public.vt_comunicado_envio_itens;
CREATE TRIGGER trg_auditoria_vt_comunicado_envio_itens
  AFTER INSERT OR UPDATE OR DELETE ON public.vt_comunicado_envio_itens
  FOR EACH ROW EXECUTE FUNCTION public.auditar_operacao();

CREATE OR REPLACE FUNCTION public.vt_registrar_envio_comunicados(
  p_lote_id uuid,
  p_arquivo_sha256 text,
  p_itens jsonb,
  p_tipo text DEFAULT 'comunicado',
  p_arquivo_nome text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lote public.vt_carga_lotes;
  v_parte integer;
  v_revisao integer;
  v_nome text;
  v_envio_id uuid;
  v_item jsonb;
  v_colaborador uuid;
  v_hash text;
  v_snapshot jsonb;
  v_no_lote boolean;
BEGIN
  IF NOT public.is_editor()
     AND coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente editores podem registrar comunicados de VT';
  END IF;
  IF p_tipo NOT IN ('comunicado', 'registro_manual') THEN
    RAISE EXCEPTION 'Tipo de envio inválido';
  END IF;
  IF p_arquivo_sha256 IS NOT NULL AND p_arquivo_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Hash do arquivo inválido';
  END IF;
  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos uma pessoa';
  END IF;

  SELECT * INTO v_lote FROM public.vt_carga_lotes WHERE id = p_lote_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lote não encontrado'; END IF;
  IF v_lote.status <> 'confirmado' THEN
    RAISE EXCEPTION 'O comunicado só pode ser registrado de lote confirmado';
  END IF;
  v_parte := coalesce((v_lote.fonte->>'parte')::integer, 1);

  PERFORM pg_advisory_xact_lock(hashtext('vt_comunicado_envios:' || v_lote.competencia || ':' || v_parte));
  SELECT coalesce(max(revisao), 0) + 1 INTO v_revisao
    FROM public.vt_comunicado_envios
   WHERE competencia = v_lote.competencia AND parte = v_parte;
  v_nome := coalesce(nullif(btrim(p_arquivo_nome), ''),
    'comunicados-vt_' || v_lote.competencia ||
    CASE WHEN v_parte > 1 THEN '_parte' || v_parte ELSE '' END || '_r' || v_revisao || '.pdf');

  INSERT INTO public.vt_comunicado_envios (
    competencia, parte, revisao, lote_id, tipo, arquivo_nome, arquivo_sha256, enviado_por
  ) VALUES (
    v_lote.competencia, v_parte, v_revisao, p_lote_id, p_tipo, v_nome, p_arquivo_sha256, auth.uid()
  ) RETURNING id INTO v_envio_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
  LOOP
    BEGIN
      v_colaborador := (v_item->>'colaborador_id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Colaborador inválido no envio';
    END;
    v_hash := v_item->>'conteudo_hash';
    v_snapshot := v_item->'snapshot';
    IF v_hash IS NULL OR v_hash !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'Hash de conteúdo inválido para %', v_colaborador;
    END IF;
    IF v_snapshot IS NULL OR jsonb_typeof(v_snapshot) <> 'object'
       OR v_snapshot->>'colaboradorId' <> v_colaborador::text THEN
      RAISE EXCEPTION 'Snapshot inválido para %', v_colaborador;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_lote.totais_por_colaborador) AS total
       WHERE total->>'colaboradorId' = v_colaborador::text
    ) INTO v_no_lote;
    IF NOT v_no_lote AND coalesce((v_snapshot->>'retirada')::boolean, false) <> true THEN
      RAISE EXCEPTION 'A pessoa % não pertence ao lote', v_colaborador;
    END IF;

    INSERT INTO public.vt_comunicado_envio_itens (envio_id, colaborador_id, conteudo_hash, snapshot)
    VALUES (v_envio_id, v_colaborador, v_hash, v_snapshot);
  END LOOP;

  RETURN jsonb_build_object('id', v_envio_id, 'revisao', v_revisao, 'arquivo_nome', v_nome);
END $$;

REVOKE ALL ON FUNCTION public.vt_registrar_envio_comunicados(uuid, text, jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vt_registrar_envio_comunicados(uuid, text, jsonb, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.vt_registrar_envio_comunicados(uuid, text, jsonb, text, text)
  TO authenticated, service_role;

DO $$
BEGIN
  IF pg_get_functiondef('public.vt_registrar_envio_comunicados(uuid,text,jsonb,text,text)'::regprocedure)
     LIKE '%' || chr(65533) || '%' THEN
    RAISE EXCEPTION '185: função com caractere corrompido (chr 65533) — aplique pelo script de ARQUIVO UTF-8';
  END IF;
END $$;

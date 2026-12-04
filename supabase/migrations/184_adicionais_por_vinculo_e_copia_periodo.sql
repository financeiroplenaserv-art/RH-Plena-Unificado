-- 184_adicionais_por_vinculo_e_copia_periodo.sql
-- Adicionais por vínculo: NULL herda os flags do contrato; [] significa nenhum adicional.
-- A cópia do período 20→19 preserva essa escolha, revisa as origens no servidor e é
-- idempotente para o mesmo colaborador + contrato + datas de destino.
-- APLICADA via Management API em 04/12/2026. Sem begin/commit (o teste monta a transação).

ALTER TABLE public.vinculos_adicionais
  ADD COLUMN IF NOT EXISTS adicionais text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.vinculos_adicionais'::regclass
      AND conname = 'vinculos_adicionais_adicionais_ck'
  ) THEN
    ALTER TABLE public.vinculos_adicionais
      ADD CONSTRAINT vinculos_adicionais_adicionais_ck CHECK (
        adicionais IS NULL OR adicionais <@ ARRAY[
          'insalubridade', 'noturno', 'periculosidade', 'feriado', 'intrajornada'
        ]::text[]
      );
  END IF;
END $$;

COMMENT ON COLUMN public.vinculos_adicionais.adicionais IS
  'NULL herda os adicionais do contrato; array vazio significa nenhum adicional.';

CREATE OR REPLACE FUNCTION public.copiar_vinculos_adicionais_periodo(
  p_referencia date,
  p_fonte_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inicio_atual date;
  v_fim_atual date;
  v_inicio_anterior date;
  v_fim_anterior date;
  v_origem public.vinculos_adicionais;
  v_nova_inicio date;
  v_nova_fim date;
  v_chave text;
  v_destinos text[] := '{}'::text[];
  v_solicitadas integer;
  v_validas integer;
  v_criados integer := 0;
  v_ignorados integer := 0;
BEGIN
  IF NOT public.is_editor()
     AND coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente editores podem copiar vínculos de adicionais';
  END IF;
  IF p_referencia IS NULL THEN
    RAISE EXCEPTION 'Informe a data de referência';
  END IF;
  IF p_fonte_ids IS NULL OR cardinality(p_fonte_ids) = 0 THEN
    RAISE EXCEPTION 'Selecione ao menos um vínculo para copiar';
  END IF;

  v_inicio_atual := (date_trunc('month', p_referencia)::date + 19);
  IF p_referencia < v_inicio_atual THEN
    v_inicio_atual := (v_inicio_atual - interval '1 month')::date;
  END IF;
  v_fim_atual := (v_inicio_atual + interval '1 month' - interval '1 day')::date;
  v_inicio_anterior := (v_inicio_atual - interval '1 month')::date;
  v_fim_anterior := v_inicio_atual - 1;

  PERFORM pg_advisory_xact_lock(184003020);

  SELECT count(DISTINCT id) INTO v_solicitadas FROM unnest(p_fonte_ids) AS ids(id);
  SELECT count(*) INTO v_validas
    FROM public.vinculos_adicionais
   WHERE id = ANY(p_fonte_ids)
     AND data_inicio <= v_fim_anterior
     AND data_fim >= v_inicio_anterior
     AND data_fim >= data_inicio;
  IF v_validas <> v_solicitadas THEN
    RAISE EXCEPTION 'A lista mudou ou contém vínculo fora do período anterior; reabra a prévia';
  END IF;

  FOR v_origem IN
    SELECT * FROM public.vinculos_adicionais
     WHERE id = ANY(p_fonte_ids)
     ORDER BY created_at, id
  LOOP
    v_nova_inicio := (v_origem.data_inicio + interval '1 month')::date;
    v_nova_fim := (v_origem.data_fim + interval '1 month')::date;
    v_chave := concat_ws('|', v_origem.colaborador_id, v_origem.contrato_id, v_nova_inicio, v_nova_fim);

    IF v_chave = ANY(v_destinos) OR EXISTS (
      SELECT 1 FROM public.vinculos_adicionais AS destino
       WHERE destino.colaborador_id = v_origem.colaborador_id
         AND destino.contrato_id = v_origem.contrato_id
         AND destino.data_inicio = v_nova_inicio
         AND destino.data_fim = v_nova_fim
    ) THEN
      v_ignorados := v_ignorados + 1;
    ELSE
      INSERT INTO public.vinculos_adicionais (
        contrato_id, colaborador_id, data_inicio, data_fim, adicionais
      ) VALUES (
        v_origem.contrato_id, v_origem.colaborador_id,
        v_nova_inicio, v_nova_fim, v_origem.adicionais
      );
      v_criados := v_criados + 1;
    END IF;
    v_destinos := array_append(v_destinos, v_chave);
  END LOOP;

  RETURN jsonb_build_object(
    'criados', v_criados,
    'ignorados', v_ignorados,
    'periodo_anterior', jsonb_build_object('inicio', v_inicio_anterior, 'fim', v_fim_anterior),
    'periodo_atual', jsonb_build_object('inicio', v_inicio_atual, 'fim', v_fim_atual)
  );
END $$;

REVOKE ALL ON FUNCTION public.copiar_vinculos_adicionais_periodo(date, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.copiar_vinculos_adicionais_periodo(date, uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.copiar_vinculos_adicionais_periodo(date, uuid[])
  TO authenticated, service_role;

DO $$
BEGIN
  IF pg_get_functiondef('public.copiar_vinculos_adicionais_periodo(date,uuid[])'::regprocedure)
     LIKE '%' || chr(65533) || '%' THEN
    RAISE EXCEPTION '184: função com caractere corrompido (chr 65533) — aplique pelo script de ARQUIVO UTF-8';
  END IF;
END $$;

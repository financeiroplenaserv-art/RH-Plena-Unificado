-- Testes da migration 184, na MESMA transação (o .ps1 monta migration + testes + ROLLBACK).
SET LOCAL request.jwt.claim.role = 'service_role';

DO $$
DECLARE
  v_col uuid;
  v_contrato uuid := '18400000-0000-4000-8000-000000000001';
  v_contrato_2 uuid := '18400000-0000-4000-8000-000000000002';
  v_origem_1 uuid := '18400000-0000-4000-8000-000000000011';
  v_origem_2 uuid := '18400000-0000-4000-8000-000000000012';
  v_origem_3 uuid := '18400000-0000-4000-8000-000000000013';
  v_origem_4 uuid := '18400000-0000-4000-8000-000000000014';
  v_atual uuid := '18400000-0000-4000-8000-000000000021';
  v_invalida uuid := '18400000-0000-4000-8000-000000000022';
  v_resultado jsonb;
  v_destino record;
  v_falhou boolean;
BEGIN
  SELECT id INTO v_col FROM public.colaboradores LIMIT 1;
  IF v_col IS NULL THEN RAISE EXCEPTION 'FALHOU: sem colaborador para o teste'; END IF;

  INSERT INTO public.contratos_adicionais (id, nome, adicionais, quantidade_colaboradores, regime_trabalho)
  VALUES
    (v_contrato, 'TESTE 184 — rollback', '{"insalubridade":true,"periculosidade":true}'::jsonb, 1, '6x1'),
    (v_contrato_2, 'TESTE 184 — virada de mês', '{"insalubridade":true}'::jsonb, 1, '6x1');

  INSERT INTO public.vinculos_adicionais (id, contrato_id, colaborador_id, data_inicio, data_fim, adicionais)
  VALUES
    (v_origem_1, v_contrato, v_col, '2026-10-20', '2026-11-19', NULL),
    (v_origem_2, v_contrato, v_col, '2026-10-20', '2026-10-31', '{}'),
    (v_origem_3, v_contrato, v_col, '2026-10-31', '2026-11-19', ARRAY['insalubridade']),
    (v_origem_4, v_contrato_2, v_col, '2027-01-01', '2027-01-31', ARRAY['periculosidade']),
    (v_atual, v_contrato, v_col, '2026-11-21', '2026-12-18', NULL),
    (v_invalida, v_contrato, v_col, '2026-11-01', '2026-10-25', NULL);

  v_resultado := public.copiar_vinculos_adicionais_periodo(
    '2026-12-04', ARRAY[v_origem_1, v_origem_2, v_origem_3]
  );
  IF v_resultado->>'criados' <> '3' OR v_resultado->>'ignorados' <> '0' THEN
    RAISE EXCEPTION 'FALHOU: primeira cópia deveria criar 3 e ignorar 0: %', v_resultado;
  END IF;
  IF v_resultado->'periodo_anterior' <> '{"inicio":"2026-10-20","fim":"2026-11-19"}'::jsonb
     OR v_resultado->'periodo_atual' <> '{"inicio":"2026-11-20","fim":"2026-12-19"}'::jsonb THEN
    RAISE EXCEPTION 'FALHOU: períodos 20→19 incorretos: %', v_resultado;
  END IF;

  SELECT * INTO v_destino FROM public.vinculos_adicionais
   WHERE contrato_id = v_contrato AND colaborador_id = v_col
     AND data_inicio = '2026-11-20' AND data_fim = '2026-12-19'
     AND id <> v_atual;
  IF v_destino.adicionais IS NOT NULL THEN
    RAISE EXCEPTION 'FALHOU: NULL deveria ser preservado para herdar o contrato';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.log_auditoria
    WHERE tabela = 'vinculos_adicionais' AND registro_id = v_destino.id::text
  ) THEN
    RAISE EXCEPTION 'FALHOU: cópia não gerou auditoria';
  END IF;

  SELECT * INTO v_destino FROM public.vinculos_adicionais
   WHERE contrato_id = v_contrato AND colaborador_id = v_col
     AND data_inicio = '2026-11-20' AND data_fim = '2026-11-30';
  IF v_destino.adicionais IS NULL OR cardinality(v_destino.adicionais) <> 0 THEN
    RAISE EXCEPTION 'FALHOU: array vazio deveria continuar vazio';
  END IF;

  SELECT * INTO v_destino FROM public.vinculos_adicionais
   WHERE contrato_id = v_contrato AND colaborador_id = v_col
     AND data_inicio = '2026-11-30' AND data_fim = '2026-12-19';
  IF v_destino.adicionais <> ARRAY['insalubridade'] THEN
    RAISE EXCEPTION 'FALHOU: lista explícita não foi preservada';
  END IF;

  v_resultado := public.copiar_vinculos_adicionais_periodo(
    '2026-12-04', ARRAY[v_origem_1, v_origem_2, v_origem_3]
  );
  IF v_resultado->>'criados' <> '0' OR v_resultado->>'ignorados' <> '3' THEN
    RAISE EXCEPTION 'FALHOU: repetição deveria ser idempotente: %', v_resultado;
  END IF;

  v_resultado := public.copiar_vinculos_adicionais_periodo('2027-02-15', ARRAY[v_origem_4]);
  SELECT * INTO v_destino FROM public.vinculos_adicionais
   WHERE contrato_id = v_contrato_2 AND colaborador_id = v_col
     AND data_inicio = '2027-02-01' AND data_fim = '2027-02-28';
  IF v_destino.id IS NULL OR v_destino.adicionais <> ARRAY['periculosidade'] THEN
    RAISE EXCEPTION 'FALHOU: virada 31/01→28/02 ou adicional explícito incorreto';
  END IF;

  v_falhou := false;
  BEGIN
    PERFORM public.copiar_vinculos_adicionais_periodo('2026-12-04', ARRAY[v_atual]);
  EXCEPTION WHEN OTHERS THEN v_falhou := true; END;
  IF NOT v_falhou THEN RAISE EXCEPTION 'FALHOU: origem do período atual foi aceita'; END IF;

  v_falhou := false;
  BEGIN
    PERFORM public.copiar_vinculos_adicionais_periodo('2026-12-04', ARRAY[v_invalida]);
  EXCEPTION WHEN OTHERS THEN v_falhou := true; END;
  IF NOT v_falhou THEN RAISE EXCEPTION 'FALHOU: origem com datas inválidas foi aceita'; END IF;

  v_falhou := false;
  BEGIN
    PERFORM public.copiar_vinculos_adicionais_periodo('2026-12-04', '{}');
  EXCEPTION WHEN OTHERS THEN v_falhou := true; END;
  IF NOT v_falhou THEN RAISE EXCEPTION 'FALHOU: seleção vazia foi aceita'; END IF;

  BEGIN
    INSERT INTO public.vinculos_adicionais (contrato_id, colaborador_id, data_inicio, data_fim, adicionais)
    VALUES (v_contrato, v_col, '2026-10-20', '2026-11-19', ARRAY['inventado']);
    RAISE EXCEPTION 'FALHOU: adicional desconhecido foi aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;

  IF NOT has_function_privilege('authenticated', 'public.copiar_vinculos_adicionais_periodo(date,uuid[])', 'EXECUTE')
     OR has_function_privilege('anon', 'public.copiar_vinculos_adicionais_periodo(date,uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHOU: grants da RPC incorretos';
  END IF;

  RAISE NOTICE 'TUDO OK — herança, lista vazia, períodos, idempotência, travas, auditoria e grants';
END $$;

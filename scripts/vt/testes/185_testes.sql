-- Testes da migration 185, na MESMA transação (o .ps1 monta migration + testes + ROLLBACK).
SET LOCAL request.jwt.claim.role = 'service_role';

DO $$
DECLARE
  v_col uuid;
  v_col_2 uuid;
  v_lote uuid := '18500000-0000-4000-8000-000000000001';
  v_hash text := repeat('a', 64);
  v_resultado jsonb;
  v_itens jsonb;
  v_falhou boolean;
  v_grants text;
BEGIN
  SELECT id INTO v_col FROM public.colaboradores LIMIT 1;
  SELECT id INTO v_col_2 FROM public.colaboradores WHERE id <> v_col LIMIT 1;
  IF v_col IS NULL OR v_col_2 IS NULL THEN RAISE EXCEPTION 'FALHOU: faltam colaboradores para o teste'; END IF;

  INSERT INTO public.vt_carga_lotes (
    id, competencia, status, versao_conteudo, conteudo_hash, versao_calculo, versao_regras,
    fonte, linhas, totais_por_colaborador, pendencias, necessidade_centavos, ajuste_centavos,
    valor_centavos, confirmacao
  ) VALUES (
    v_lote, '2099-12', 'confirmado', 1, v_hash, 'teste', '{}',
    '{"parte":1}', '[]',
    jsonb_build_array(jsonb_build_object('colaboradorId', v_col)),
    '[]', 890, 0, 890,
    jsonb_build_object('versaoConteudo', 1, 'conteudoHash', v_hash, 'confirmadaEm', '2099-12-01T12:00:00Z')
  );

  v_itens := jsonb_build_array(jsonb_build_object(
    'colaborador_id', v_col,
    'conteudo_hash', v_hash,
    'snapshot', jsonb_build_object('colaboradorId', v_col, 'competencia', '2099-12', 'parte', 1, 'retirada', false, 'dias', '[]')
  ));
  v_resultado := public.vt_registrar_envio_comunicados(v_lote, repeat('b', 64), v_itens, 'comunicado');
  IF v_resultado->>'revisao' <> '1' OR v_resultado->>'arquivo_nome' <> 'comunicados-vt_2099-12_r1.pdf' THEN
    RAISE EXCEPTION 'FALHOU: primeira revisão incorreta: %', v_resultado;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.vt_comunicado_envio_itens WHERE envio_id = (v_resultado->>'id')::uuid) THEN
    RAISE EXCEPTION 'FALHOU: item do envio não foi gravado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.log_auditoria WHERE tabela = 'vt_comunicado_envios' AND registro_id = v_resultado->>'id') THEN
    RAISE EXCEPTION 'FALHOU: envio não gerou auditoria';
  END IF;

  v_resultado := public.vt_registrar_envio_comunicados(v_lote, NULL, v_itens, 'registro_manual', 'comunicados-vt_2099-12_parte1.zip');
  IF v_resultado->>'revisao' <> '2' OR v_resultado->>'arquivo_nome' <> 'comunicados-vt_2099-12_parte1.zip' THEN
    RAISE EXCEPTION 'FALHOU: segunda revisão ou nome customizado incorreto: %', v_resultado;
  END IF;

  v_itens := jsonb_build_array(jsonb_build_object(
    'colaborador_id', v_col_2,
    'conteudo_hash', v_hash,
    'snapshot', jsonb_build_object('colaboradorId', v_col_2, 'competencia', '2099-12', 'parte', 1, 'retirada', true, 'dias', '[]')
  ));
  v_resultado := public.vt_registrar_envio_comunicados(v_lote, NULL, v_itens, 'registro_manual');
  IF v_resultado->>'revisao' <> '3' THEN RAISE EXCEPTION 'FALHOU: retirada deveria ser revisão 3'; END IF;

  v_itens := jsonb_build_array(jsonb_build_object(
    'colaborador_id', v_col_2,
    'conteudo_hash', v_hash,
    'snapshot', jsonb_build_object('colaboradorId', v_col_2, 'competencia', '2099-12', 'parte', 1, 'retirada', false, 'dias', '[]')
  ));
  v_falhou := false;
  BEGIN
    PERFORM public.vt_registrar_envio_comunicados(v_lote, NULL, v_itens, 'registro_manual');
  EXCEPTION WHEN OTHERS THEN v_falhou := true; END;
  IF NOT v_falhou THEN RAISE EXCEPTION 'FALHOU: pessoa fora do lote sem retirada foi aceita'; END IF;
  IF (SELECT count(*) FROM public.vt_comunicado_envios) <> 3 THEN
    RAISE EXCEPTION 'FALHOU: erro deixou envio parcial gravado';
  END IF;

  v_falhou := false;
  BEGIN
    PERFORM public.vt_registrar_envio_comunicados(v_lote, 'hash-invalido', v_itens, 'comunicado');
  EXCEPTION WHEN OTHERS THEN v_falhou := true; END;
  IF NOT v_falhou THEN RAISE EXCEPTION 'FALHOU: hash de arquivo inválido foi aceito'; END IF;

  IF (SELECT count(*) FROM pg_policies WHERE tablename = 'vt_comunicado_envios') <> 1
     OR (SELECT count(*) FROM pg_policies WHERE tablename = 'vt_comunicado_envio_itens') <> 1 THEN
    RAISE EXCEPTION 'FALHOU: policies de leitura incorretas';
  END IF;
  IF has_table_privilege('authenticated', 'public.vt_comunicado_envios', 'INSERT')
     OR has_table_privilege('authenticated', 'public.vt_comunicado_envio_itens', 'UPDATE') THEN
    RAISE EXCEPTION 'FALHOU: escrita direta para authenticated deveria estar revogada';
  END IF;
  SELECT string_agg(privilege_type, ',') INTO v_grants
    FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name IN ('vt_comunicado_envios', 'vt_comunicado_envio_itens') AND grantee = 'anon';
  IF v_grants IS NOT NULL THEN RAISE EXCEPTION 'FALHOU: anon tem privilégios (%)', v_grants; END IF;
  IF NOT has_function_privilege('authenticated', 'public.vt_registrar_envio_comunicados(uuid,text,jsonb,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.vt_registrar_envio_comunicados(uuid,text,jsonb,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHOU: grants da RPC incorretos';
  END IF;

  RAISE NOTICE 'TUDO OK — revisões, itens, retirada, atomicidade, auditoria, policies e grants';
END $$;

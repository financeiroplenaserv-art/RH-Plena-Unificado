-- Testes da migration 186 (ponto do Flit). Rodar SEMPRE dentro de transação
-- desfeita: powershell scripts/flit/testar-186-transacao.ps1
-- Não usa dados pessoais: cria um colaborador e uma ocorrência fictícios
-- dentro da transação (tudo some no ROLLBACK).
DO $$
DECLARE
  v_colab uuid;
  v_outro uuid;
  v_item uuid;
  v_item2 uuid;
  v_oc uuid;
  v_oc_errada uuid;
  v_admin uuid;
  v_visual uuid;
  v_financeiro uuid;
  v_inspetoria uuid;
  v_item3 uuid;
  v_item4 uuid;
  v_oc3 uuid;
  v_ok boolean;
  v_n integer;
  v_status text;
BEGIN
  -- Estrutura
  IF to_regclass('public.ponto_flit_dias') IS NULL
     OR to_regclass('public.ponto_flit_sync_log') IS NULL
     OR to_regclass('public.ponto_flit_fila') IS NULL THEN
    RAISE EXCEPTION 'FALHA: tabelas da 186 não existem';
  END IF;

  -- Grants: nada para anon; authenticated só SELECT; sem TRUNCATE
  SELECT count(*) INTO v_n FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND grantee = 'anon'
     AND table_name IN ('ponto_flit_dias', 'ponto_flit_sync_log', 'ponto_flit_fila');
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: anon tem % grants', v_n; END IF;
  SELECT count(*) INTO v_n FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND grantee = 'authenticated'
     AND table_name IN ('ponto_flit_dias', 'ponto_flit_sync_log', 'ponto_flit_fila')
     AND privilege_type <> 'SELECT';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: authenticated tem % grants além de SELECT', v_n; END IF;
  SELECT count(*) INTO v_n FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND grantee = 'service_role'
     AND table_name IN ('ponto_flit_dias', 'ponto_flit_sync_log', 'ponto_flit_fila')
     AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  IF v_n <> 12 THEN RAISE EXCEPTION 'FALHA: service_role com % de 12 grants', v_n; END IF;

  -- RLS ligado e só policy de SELECT
  SELECT count(*) INTO v_n FROM pg_class
   WHERE relname IN ('ponto_flit_dias', 'ponto_flit_sync_log', 'ponto_flit_fila') AND relrowsecurity;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FALHA: RLS desligado'; END IF;
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE tablename IN ('ponto_flit_dias', 'ponto_flit_sync_log', 'ponto_flit_fila') AND cmd <> 'SELECT';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: % policies de escrita', v_n; END IF;

  -- RPCs sem EXECUTE para anon
  IF has_function_privilege('anon', 'public.flit_confirmar_item_fila(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.flit_descartar_item_fila(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: anon executa RPC da fila';
  END IF;
  IF has_function_privilege('anon', 'public.pode_decidir_fila_flit()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: anon executa pode_decidir_fila_flit';
  END IF;

  -- Escopo das policies: fila = pode_decidir_fila_flit(); dias e log = is_editor()
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE tablename = 'ponto_flit_fila' AND cmd = 'SELECT' AND qual LIKE '%pode_decidir_fila_flit()%';
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: policy da fila não usa pode_decidir_fila_flit'; END IF;
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE tablename = 'ponto_flit_sync_log' AND cmd = 'SELECT' AND qual LIKE '%is_editor()%';
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: ponto_flit_sync_log não está em is_editor()'; END IF;
  -- Dias: editores + financeiro + dp3 (decisão de 09/12/2026)
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE tablename = 'ponto_flit_dias' AND cmd = 'SELECT' AND qual LIKE '%pode_ler_ponto_flit_dias()%';
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: policy de ponto_flit_dias não usa pode_ler_ponto_flit_dias'; END IF;
  IF has_function_privilege('anon', 'public.pode_ler_ponto_flit_dias()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: anon executa pode_ler_ponto_flit_dias';
  END IF;
  IF pg_get_functiondef('public.pode_ler_ponto_flit_dias()'::regprocedure) NOT LIKE '%''financeiro'', ''dp3''%'
     OR pg_get_functiondef('public.pode_ler_ponto_flit_dias()'::regprocedure) NOT LIKE '%is_editor()%' THEN
    RAISE EXCEPTION 'FALHA: lista de perfis de pode_ler_ponto_flit_dias';
  END IF;
  -- A lista da função: is_editor() + financeiro e inspetoria (nada de visualizador/dp3)
  IF pg_get_functiondef('public.pode_decidir_fila_flit()'::regprocedure) NOT LIKE '%''financeiro'', ''inspetoria''%'
     OR pg_get_functiondef('public.pode_decidir_fila_flit()'::regprocedure) LIKE '%visualizador%'
     OR pg_get_functiondef('public.pode_decidir_fila_flit()'::regprocedure) LIKE '%dp3%' THEN
    RAISE EXCEPTION 'FALHA: lista de perfis de pode_decidir_fila_flit';
  END IF;

  -- Configuração inicial em sombra
  SELECT valor::jsonb->>'modo' INTO v_status FROM public.configuracoes WHERE chave = 'flit_sync_config';
  IF v_status IS DISTINCT FROM 'sombra' THEN RAISE EXCEPTION 'FALHA: modo inicial = %', v_status; END IF;

  -- Fixtures fictícias (somem no rollback)
  INSERT INTO public.colaboradores (nome_completo, matricula, status) VALUES ('TESTE FLIT 186 A', 'TESTE-186-A', 'Ativo') RETURNING id INTO v_colab;
  INSERT INTO public.colaboradores (nome_completo, matricula, status) VALUES ('TESTE FLIT 186 B', 'TESTE-186-B', 'Ativo') RETURNING id INTO v_outro;

  -- UNIQUE colaborador×data em ponto_flit_dias
  INSERT INTO public.ponto_flit_dias (colaborador_id, data, tipo_realizado, status_mapeado)
  VALUES (v_colab, '2026-12-01', 'Falta', 'falta');
  BEGIN
    INSERT INTO public.ponto_flit_dias (colaborador_id, data, tipo_realizado) VALUES (v_colab, '2026-12-01', 'Folga');
    RAISE EXCEPTION 'FALHA: duplicidade colaborador×data aceita';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.ponto_flit_dias (colaborador_id, data, status_mapeado) VALUES (v_colab, '2026-12-02', 'xyz');
    RAISE EXCEPTION 'FALHA: status_mapeado inválido aceito';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Fila: chave única, período e descarte com motivo
  INSERT INTO public.ponto_flit_fila (colaborador_id, natureza, tipo, data_inicio, data_fim, dias, chave)
  VALUES (v_colab, 'falta', 'Falta Injustificada', '2026-12-01', '2026-12-01', 1, 'teste-186-a')
  RETURNING id INTO v_item;
  INSERT INTO public.ponto_flit_fila (colaborador_id, natureza, tipo, data_inicio, data_fim, dias, chave)
  VALUES (v_colab, 'atestado', 'Falta Justificada (atestado)', '2026-12-03', '2026-12-04', 2, 'teste-186-b')
  RETURNING id INTO v_item2;
  BEGIN
    INSERT INTO public.ponto_flit_fila (colaborador_id, natureza, tipo, data_inicio, data_fim, dias, chave)
    VALUES (v_colab, 'falta', 'Falta Injustificada', '2026-12-01', '2026-12-01', 1, 'teste-186-a');
    RAISE EXCEPTION 'FALHA: chave duplicada aceita';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.ponto_flit_fila (colaborador_id, natureza, tipo, data_inicio, data_fim, dias, chave)
    VALUES (v_colab, 'falta', 'Falta Injustificada', '2026-12-05', '2026-12-04', 1, 'teste-186-c');
    RAISE EXCEPTION 'FALHA: período invertido aceito';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.ponto_flit_fila SET status = 'descartada', motivo_descarte = '  ' WHERE id = v_item2;
    RAISE EXCEPTION 'FALHA: descarte sem motivo aceito (constraint)';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- Ocorrências fictícias para a confirmação
  INSERT INTO public.ocorrencias (colaborador_id, colaborador_nome, tipo_ocorrencia, macro_grupo, descricao, titulo, data_ocorrencia, status)
  VALUES (v_colab, 'TESTE FLIT 186 A', 'Falta Injustificada', 'Teste', 'Teste 186', 'Teste 186', '2026-12-01', 'Ativa') RETURNING id INTO v_oc;
  INSERT INTO public.ocorrencias (colaborador_id, colaborador_nome, tipo_ocorrencia, macro_grupo, descricao, titulo, data_ocorrencia, status)
  VALUES (v_outro, 'TESTE FLIT 186 B', 'Falta Injustificada', 'Teste', 'Teste 186', 'Teste 186', '2026-12-01', 'Ativa') RETURNING id INTO v_oc_errada;

  -- Perfis: um admin e um visualizador existentes (só para simular o JWT)
  SELECT id INTO v_admin FROM public.perfis WHERE nivel_acesso IN ('admin', 'adm') LIMIT 1;
  SELECT id INTO v_visual FROM public.perfis WHERE nivel_acesso = 'visualizador' LIMIT 1;
  IF v_admin IS NULL THEN RAISE EXCEPTION 'FALHA: sem perfil admin para simular'; END IF;

  -- Sem JWT (auth.uid() nulo) a RPC recusa
  BEGIN
    PERFORM public.flit_descartar_item_fila(v_item2, 'motivo');
    RAISE EXCEPTION 'FALHA: RPC aceitou chamada sem perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
  END;

  -- Visualizador não decide
  IF v_visual IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_visual, 'role', 'authenticated')::text, true);
    BEGIN
      PERFORM public.flit_descartar_item_fila(v_item2, 'motivo');
      RAISE EXCEPTION 'FALHA: visualizador descartou item';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    END;
  END IF;

  -- Admin: motivo em branco recusado
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  BEGIN
    PERFORM public.flit_descartar_item_fila(v_item2, '   ');
    RAISE EXCEPTION 'FALHA: descarte com motivo em branco aceito';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
  END;
  PERFORM public.flit_descartar_item_fila(v_item2, 'Atestado já lançado à mão');
  SELECT status INTO v_status FROM public.ponto_flit_fila WHERE id = v_item2;
  IF v_status <> 'descartada' THEN RAISE EXCEPTION 'FALHA: descarte não gravou (%)', v_status; END IF;

  -- Confirmação com ocorrência de OUTRO colaborador é recusada
  BEGIN
    PERFORM public.flit_confirmar_item_fila(v_item, v_oc_errada);
    RAISE EXCEPTION 'FALHA: confirmou com ocorrência de outra pessoa';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
  END;
  PERFORM public.flit_confirmar_item_fila(v_item, v_oc);
  SELECT status = 'confirmada' AND ocorrencia_id = v_oc AND decidido_por = v_admin INTO v_ok
    FROM public.ponto_flit_fila WHERE id = v_item;
  IF NOT v_ok THEN RAISE EXCEPTION 'FALHA: confirmação não gravou'; END IF;
  -- Não confirma duas vezes
  BEGIN
    PERFORM public.flit_confirmar_item_fila(v_item, v_oc);
    RAISE EXCEPTION 'FALHA: confirmou item já confirmado';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
  END;

  -- Financeiro e inspetoria decidem a fila (decisão da gestora, 09/12/2026)
  INSERT INTO public.ponto_flit_fila (colaborador_id, natureza, tipo, data_inicio, data_fim, dias, chave)
  VALUES (v_outro, 'falta', 'Falta Injustificada', '2026-12-01', '2026-12-01', 1, 'teste-186-d')
  RETURNING id INTO v_item3;
  INSERT INTO public.ponto_flit_fila (colaborador_id, natureza, tipo, data_inicio, data_fim, dias, chave)
  VALUES (v_outro, 'falta', 'Falta Injustificada', '2026-12-08', '2026-12-08', 1, 'teste-186-e')
  RETURNING id INTO v_item4;
  v_oc3 := v_oc_errada; -- ocorrência do colaborador B em 01/12 (mesmo tipo)
  SELECT id INTO v_financeiro FROM public.perfis WHERE nivel_acesso = 'financeiro' LIMIT 1;
  SELECT id INTO v_inspetoria FROM public.perfis WHERE nivel_acesso = 'inspetoria' LIMIT 1;
  IF v_financeiro IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_financeiro, 'role', 'authenticated')::text, true);
    IF NOT public.pode_decidir_fila_flit() OR public.is_editor() THEN
      RAISE EXCEPTION 'FALHA: financeiro deveria decidir a fila sem ser editor';
    END IF;
    PERFORM public.flit_confirmar_item_fila(v_item3, v_oc3);
    SELECT status INTO v_status FROM public.ponto_flit_fila WHERE id = v_item3;
    IF v_status <> 'confirmada' THEN RAISE EXCEPTION 'FALHA: financeiro não confirmou (%)', v_status; END IF;
  ELSE
    RAISE NOTICE '186: sem perfil financeiro para simular (pulado)';
  END IF;
  IF v_inspetoria IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_inspetoria, 'role', 'authenticated')::text, true);
    IF NOT public.pode_decidir_fila_flit() OR public.is_editor() THEN
      RAISE EXCEPTION 'FALHA: inspetoria deveria decidir a fila sem ser editor';
    END IF;
    PERFORM public.flit_descartar_item_fila(v_item4, 'Falta já tratada no posto');
    SELECT status INTO v_status FROM public.ponto_flit_fila WHERE id = v_item4;
    IF v_status <> 'descartada' THEN RAISE EXCEPTION 'FALHA: inspetoria não descartou (%)', v_status; END IF;
  ELSE
    RAISE NOTICE '186: sem perfil inspetoria para simular (pulado)';
  END IF;
  IF v_visual IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_visual, 'role', 'authenticated')::text, true);
    IF public.pode_decidir_fila_flit() THEN RAISE EXCEPTION 'FALHA: visualizador decide a fila'; END IF;
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- Auditoria da fila
  SELECT count(*) INTO v_n FROM public.log_auditoria
   WHERE tabela = 'ponto_flit_fila' AND registro_id::text IN (v_item::text, v_item2::text);
  IF v_n < 4 THEN RAISE EXCEPTION 'FALHA: auditoria da fila com % registros', v_n; END IF;

  -- Configuração: editor não-admin não muda o modo (policy RESTRICTIVE)
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE tablename = 'configuracoes' AND policyname LIKE 'flit_sync_config_%' AND permissive = 'RESTRICTIVE';
  IF v_n <> 3 THEN RAISE EXCEPTION 'FALHA: % policies restritivas da configuração', v_n; END IF;

  PERFORM set_config('request.jwt.claims', '', true);
  RAISE NOTICE '186: TUDO OK';
END $$;

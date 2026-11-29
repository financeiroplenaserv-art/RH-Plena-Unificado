-- Testes da migration 182, na MESMA transação (o .ps1 monta migration + testes + ROLLBACK).
DO $$
DECLARE
  v_col uuid;
  v_id uuid;
  v_cartao text;
BEGIN
  SELECT id INTO v_col FROM public.colaboradores LIMIT 1;
  IF v_col IS NULL THEN RAISE EXCEPTION 'FALHOU: sem colaborador para o teste'; END IF;

  -- Sem informar o cartão: vira riocard (padrão).
  INSERT INTO public.vt_extras_mensais (colaborador_id, competencia, valor_centavos, motivo)
  VALUES (v_col, '2026-12', 1500, 'Foi a outro contrato no mesmo dia')
  RETURNING id, cartao INTO v_id, v_cartao;
  IF v_cartao <> 'riocard' THEN RAISE EXCEPTION 'FALHOU: padrão deveria ser riocard, veio %', v_cartao; END IF;

  -- Atualiza para jae.
  UPDATE public.vt_extras_mensais SET cartao = 'jae' WHERE id = v_id;
  SELECT cartao INTO v_cartao FROM public.vt_extras_mensais WHERE id = v_id;
  IF v_cartao <> 'jae' THEN RAISE EXCEPTION 'FALHOU: não gravou jae'; END IF;

  -- Valor fora da lista é recusado.
  BEGIN
    UPDATE public.vt_extras_mensais SET cartao = 'cartao_qualquer' WHERE id = v_id;
    RAISE EXCEPTION 'FALHOU: cartao inválido foi aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- NULL é recusado.
  BEGIN
    UPDATE public.vt_extras_mensais SET cartao = NULL WHERE id = v_id;
    RAISE EXCEPTION 'FALHOU: cartao NULL foi aceito';
  EXCEPTION WHEN not_null_violation THEN NULL; END;

  -- Insert já com jae.
  INSERT INTO public.vt_extras_mensais (colaborador_id, competencia, valor_centavos, motivo, cartao)
  VALUES (v_col, '2027-01', 800, 'Deslocamentos entre contratos', 'jae');

  -- Grants e RLS da 176 seguem valendo.
  IF (SELECT count(*) FROM pg_policies WHERE tablename = 'vt_extras_mensais') <> 4 THEN
    RAISE EXCEPTION 'FALHOU: esperadas 4 policies';
  END IF;
  IF has_table_privilege('anon', 'public.vt_extras_mensais', 'SELECT') THEN
    RAISE EXCEPTION 'FALHOU: anon voltou a ter acesso';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.vt_extras_mensais', 'UPDATE') THEN
    RAISE EXCEPTION 'FALHOU: authenticated sem UPDATE';
  END IF;

  RAISE NOTICE '182: TUDO OK';
END $$;

-- Testes da migration 188, na MESMA transação (o .ps1 monta migration + testes + ROLLBACK).
DO $$
DECLARE
  v_col uuid;
  v_parte integer;
BEGIN
  SELECT id INTO v_col FROM public.colaboradores LIMIT 1;
  IF v_col IS NULL THEN RAISE EXCEPTION 'FALHOU: sem colaborador para o teste'; END IF;

  -- Linhas existentes ficaram na parte 1.
  IF EXISTS (SELECT 1 FROM public.vt_extras_mensais WHERE parte <> 1) THEN
    RAISE EXCEPTION 'FALHOU: linha existente fora da parte 1';
  END IF;

  -- Sem informar a parte: vira 1.
  DELETE FROM public.vt_extras_mensais WHERE colaborador_id = v_col AND competencia = '2099-12';
  INSERT INTO public.vt_extras_mensais (colaborador_id, competencia, valor_centavos, motivo)
  VALUES (v_col, '2099-12', 1500, 'Teste parte 1')
  RETURNING parte INTO v_parte;
  IF v_parte <> 1 THEN RAISE EXCEPTION 'FALHOU: padrão deveria ser 1, veio %', v_parte; END IF;

  -- A mesma pessoa e competência podem ter extra na parte 2.
  INSERT INTO public.vt_extras_mensais (colaborador_id, competencia, valor_centavos, motivo, parte)
  VALUES (v_col, '2099-12', 900, 'Teste parte 2', 2);

  -- Mas não dois extras na mesma parte.
  BEGIN
    INSERT INTO public.vt_extras_mensais (colaborador_id, competencia, valor_centavos, motivo, parte)
    VALUES (v_col, '2099-12', 700, 'Duplicado', 2);
    RAISE EXCEPTION 'FALHOU: dois extras na mesma parte foram aceitos';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- Parte fora de 1..9 é recusada.
  BEGIN
    INSERT INTO public.vt_extras_mensais (colaborador_id, competencia, valor_centavos, motivo, parte)
    VALUES (v_col, '2099-11', 700, 'Parte zero', 0);
    RAISE EXCEPTION 'FALHOU: parte 0 aceita';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- Grants e RLS da 176 seguem valendo.
  IF (SELECT count(*) FROM pg_policies WHERE tablename = 'vt_extras_mensais') <> 4 THEN
    RAISE EXCEPTION 'FALHOU: esperadas 4 policies';
  END IF;
  IF has_table_privilege('anon', 'public.vt_extras_mensais', 'SELECT') THEN
    RAISE EXCEPTION 'FALHOU: anon voltou a ter acesso';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.vt_extras_mensais', 'INSERT') THEN
    RAISE EXCEPTION 'FALHOU: authenticated sem INSERT';
  END IF;

  RAISE NOTICE '188: TUDO OK';
END $$;

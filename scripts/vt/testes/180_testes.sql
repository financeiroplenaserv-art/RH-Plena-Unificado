-- Testes da migration 180, na MESMA transação (o .ps1 monta migration + testes + ROLLBACK).
DO $$
DECLARE
  v_col uuid;
  v_id uuid;
  v_grants text;
BEGIN
  SELECT id INTO v_col FROM public.colaboradores LIMIT 1;
  IF v_col IS NULL THEN RAISE EXCEPTION 'FALHOU: sem colaborador para o teste'; END IF;

  INSERT INTO public.vt_exclusoes_carga (colaborador_id, competencia, motivo)
  VALUES (v_col, '2026-12', 'Já recebeu o VT por fora')
  RETURNING id INTO v_id;

  BEGIN
    INSERT INTO public.vt_exclusoes_carga (colaborador_id, competencia, motivo)
    VALUES (v_col, '2026-12', 'duplicado');
    RAISE EXCEPTION 'FALHOU: exclusão duplicada na mesma competência foi aceita';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- Outra competência da mesma pessoa é permitida (vale só para o mês).
  INSERT INTO public.vt_exclusoes_carga (colaborador_id, competencia, motivo)
  VALUES (v_col, '2027-01', 'Vai sair da empresa');

  BEGIN
    INSERT INTO public.vt_exclusoes_carga (colaborador_id, competencia, motivo)
    VALUES (v_col, '2027-02', '   ');
    RAISE EXCEPTION 'FALHOU: motivo em branco foi aceito';
  EXCEPTION WHEN check_violation THEN NULL; END;

  BEGIN
    INSERT INTO public.vt_exclusoes_carga (colaborador_id, competencia, motivo)
    VALUES (v_col, '2027-13', 'mês inválido');
    RAISE EXCEPTION 'FALHOU: competência inválida foi aceita';
  EXCEPTION WHEN check_violation THEN NULL; END;

  IF NOT EXISTS (
    SELECT 1 FROM public.log_auditoria WHERE tabela = 'vt_exclusoes_carga' AND registro_id = v_id::text
  ) THEN
    RAISE EXCEPTION 'FALHOU: inserção não gerou auditoria';
  END IF;

  DELETE FROM public.vt_exclusoes_carga WHERE id = v_id;
  IF EXISTS (SELECT 1 FROM public.vt_exclusoes_carga WHERE id = v_id) THEN
    RAISE EXCEPTION 'FALHOU: devolver à carga (DELETE) não apagou a linha';
  END IF;

  IF (SELECT count(*) FROM pg_policies WHERE tablename = 'vt_exclusoes_carga') <> 4 THEN
    RAISE EXCEPTION 'FALHOU: esperadas 4 policies';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.vt_exclusoes_carga', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.vt_exclusoes_carga', 'SELECT') THEN
    RAISE EXCEPTION 'FALHOU: faltam grants de authenticated/service_role';
  END IF;

  IF has_table_privilege('authenticated', 'public.vt_exclusoes_carga', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.vt_exclusoes_carga', 'REFERENCES')
     OR has_table_privilege('authenticated', 'public.vt_exclusoes_carga', 'TRIGGER') THEN
    RAISE EXCEPTION 'FALHOU: authenticated ainda tem TRUNCATE/REFERENCES/TRIGGER';
  END IF;

  SELECT string_agg(privilege_type, ',') INTO v_grants
    FROM information_schema.role_table_grants
   WHERE table_schema = 'public' AND table_name = 'vt_exclusoes_carga' AND grantee = 'anon';
  IF v_grants IS NOT NULL THEN
    RAISE EXCEPTION 'FALHOU: anon ainda tem privilégios (%)', v_grants;
  END IF;

  RAISE NOTICE 'TUDO OK — tabela, checks, unique, auditoria, policies e grants';
END $$;

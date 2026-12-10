-- Testes da 187 (rodam dentro de begin ... rollback; nada fica gravado).
DO $t$
DECLARE
  v_admin uuid;
  v_n int;
BEGIN
  SELECT id INTO v_admin FROM public.perfis WHERE nivel_acesso IN ('admin', 'adm') LIMIT 1;
  IF v_admin IS NULL THEN RAISE EXCEPTION 'FALHA: nenhum admin para o teste'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_admin::text, true);

  PERFORM public.reset_permissoes_perfil('inspetoria');
  SELECT count(*) INTO v_n FROM public.permissoes_perfil
   WHERE perfil = 'inspetoria' AND recurso = 'ocorrencia' AND acao = 'criar' AND permitido;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: inspetoria sem ocorrencia.criar após reset'; END IF;
  SELECT count(*) INTO v_n FROM public.permissoes_perfil
   WHERE perfil = 'inspetoria' AND recurso = 'rota' AND acao = 'ocorrencias' AND permitido;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: inspetoria sem rota.ocorrencias após reset'; END IF;

  PERFORM public.reset_permissoes_perfil('financeiro');
  SELECT count(*) INTO v_n FROM public.permissoes_perfil
   WHERE perfil = 'financeiro' AND permitido AND (recurso, acao) IN
     (('ocorrencia','criar'), ('ocorrencia','ver_detalhes'), ('colaborador','ver_cpf_completo'), ('menu','rh'), ('rota','ocorrencias'));
  IF v_n <> 5 THEN RAISE EXCEPTION 'FALHA: financeiro com % de 5 concessões após reset', v_n; END IF;
  -- O restante do financeiro continua (amostra)
  SELECT count(*) INTO v_n FROM public.permissoes_perfil
   WHERE perfil = 'financeiro' AND recurso = 'rota' AND acao = 'vt' AND permitido;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: financeiro perdeu rota.vt'; END IF;
  RAISE NOTICE '187: TUDO OK';
END
$t$;

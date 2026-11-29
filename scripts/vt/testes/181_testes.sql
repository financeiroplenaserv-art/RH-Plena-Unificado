-- Testes da migration 181 (lotes em partes), na MESMA transacao (o .ps1 monta migration + testes + ROLLBACK).
CREATE TEMP TABLE t181(k text PRIMARY KEY, v text);
GRANT ALL ON t181 TO authenticated;
INSERT INTO t181 SELECT 'pessoa', id::text FROM public.colaboradores ORDER BY id LIMIT 1;

CREATE OR REPLACE FUNCTION pg_temp.t181_lote(p_id uuid, p_competencia text, p_parte integer) RETURNS jsonb
LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'id', p_id, 'competencia', p_competencia, 'status', 'rascunho', 'versaoConteudo', 1,
    'conteudoHash', md5(p_id::text) || md5(p_id::text), 'versaoCalculo', '4.0.0-vertical',
    'versaoRegras', jsonb_build_object('fluxo', 'vertical-1'),
    'fonte', jsonb_strip_nulls(jsonb_build_object(
      'tipo', 'gestao_escalas_flit', 'nomeArquivo', 'teste.xlsx', 'conteudoHash', 'fonte-teste',
      'importadoEm', '2026-12-16T10:00:00Z', 'parte', CASE WHEN p_parte > 1 THEN p_parte END)),
    'linhas', '[]'::jsonb,
    'totaisPorColaborador', jsonb_build_array(jsonb_build_object(
      'colaboradorId', (SELECT v FROM t181 WHERE k = 'pessoa'), 'status', 'completo',
      'necessidadeCentavos', 1000, 'ajusteCentavos', 0, 'valorCentavos', 1000,
      'excedenteTruncadoCentavos', 0, 'lancamentoAjusteIds', '[]'::jsonb, 'pendenciaIds', '[]'::jsonb)),
    'pendencias', '[]'::jsonb, 'necessidadeCentavos', 1000, 'ajusteCentavos', 0, 'valorCentavos', 1000,
    'confirmacao', NULL, 'loteSubstituidoId', NULL);
$$;

SELECT set_config('request.jwt.claims', '{"sub":"6e49ec30-f2f4-45fd-af7b-b1f26dfbdba4","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

-- 1) Parte 2 sem a parte 1 confirmada e recusada.
DO $$
DECLARE ok boolean := false;
BEGIN
  BEGIN
    PERFORM public.vt_salvar_rascunho_lote(pg_temp.t181_lote('20000000-0000-4000-8000-000000000002', '2099-12', 2), 0);
  EXCEPTION WHEN others THEN ok := SQLERRM LIKE '%parte anterior%'; END;
  IF NOT ok THEN RAISE EXCEPTION 'FALHOU: parte 2 sem parte 1 confirmada foi aceita'; END IF;
END $$;

-- 2) Parte 1 confirmada; parte 2 passa a ser aceita e confirmavel na mesma competencia.
SELECT public.vt_salvar_rascunho_lote(pg_temp.t181_lote('20000000-0000-4000-8000-000000000001', '2099-12', 1), 0);
SELECT public.vt_confirmar_lote('20000000-0000-4000-8000-000000000001', 1);
SELECT public.vt_salvar_rascunho_lote(pg_temp.t181_lote('20000000-0000-4000-8000-000000000002', '2099-12', 2), 0);
SELECT public.vt_confirmar_lote('20000000-0000-4000-8000-000000000002', 1);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.vt_carga_lotes WHERE competencia = '2099-12' AND status = 'confirmado') <> 2 THEN
    RAISE EXCEPTION 'FALHOU: esperadas 2 partes confirmadas na competencia';
  END IF;
  IF (SELECT parte FROM public.vt_carga_lotes WHERE id = '20000000-0000-4000-8000-000000000002') <> 2 THEN
    RAISE EXCEPTION 'FALHOU: parte 2 nao foi gravada';
  END IF;
END $$;

-- 3) Duas confirmadas da MESMA parte continuam proibidas.
DO $$
DECLARE ok boolean := false;
BEGIN
  PERFORM public.vt_salvar_rascunho_lote(pg_temp.t181_lote('20000000-0000-4000-8000-000000000003', '2099-12', 2), 0);
  BEGIN
    PERFORM public.vt_confirmar_lote('20000000-0000-4000-8000-000000000003', 1);
  EXCEPTION WHEN unique_violation THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'FALHOU: segunda confirmada da mesma parte foi aceita'; END IF;
END $$;

-- 4) A parte de um lote existente nao muda.
DO $$
DECLARE ok boolean := false; v jsonb;
BEGIN
  v := pg_temp.t181_lote('20000000-0000-4000-8000-000000000003', '2099-12', 1);
  v := jsonb_set(v, '{versaoConteudo}', '2');
  BEGIN
    PERFORM public.vt_salvar_rascunho_lote(v, 1);
  EXCEPTION WHEN others THEN ok := SQLERRM LIKE '%parte de um lote%'; END;
  IF NOT ok THEN RAISE EXCEPTION 'FALHOU: troca de parte foi aceita'; END IF;
END $$;

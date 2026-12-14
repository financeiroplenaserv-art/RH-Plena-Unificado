-- 188 — VT: "Extra no mês" por PARTE do mês (14/12/2026, pedido da gestora).
--
-- Dezembro/2026 foi comprado em duas partes (1 a 15 e 16 a 31 — migration 181). A gestora pode precisar
-- lançar um extra também na 2ª parte. Até aqui o extra era um por pessoa na competência e entrava SÓ na
-- 1ª parte. Agora o extra pertence a uma parte: `parte` (1 a 9, padrão 1) e o limite passa a ser um extra
-- por pessoa POR PARTE. As linhas existentes ficam na parte 1 (comportamento idêntico ao de antes).
-- O ajuste do fechamento do mês anterior continua entrando só na 1ª parte (regra no app, não aqui).
--
-- Sem tabela nova: nenhum GRANT novo (os da 176 valem; a coluna herda). Sem begin/commit: quem aplica
-- monta a transação. Idempotente. Pode ser aplicada antes ou depois do frontend (sem a coluna a tela
-- trata tudo como parte 1 e não deixa lançar extra na 2ª parte).

ALTER TABLE public.vt_extras_mensais
  ADD COLUMN IF NOT EXISTS parte integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.vt_extras_mensais'::regclass AND conname = 'vt_extras_mensais_parte_ck'
  ) THEN
    ALTER TABLE public.vt_extras_mensais
      ADD CONSTRAINT vt_extras_mensais_parte_ck CHECK (parte BETWEEN 1 AND 9);
  END IF;
END $$;

-- Troca o UNIQUE (colaborador_id, competencia) da 176 — sem nome explícito, procurado pelas colunas —
-- por UNIQUE (colaborador_id, competencia, parte).
DO $$
DECLARE
  v_nome text;
BEGIN
  FOR v_nome IN
    SELECT c.conname
      FROM pg_constraint c
     WHERE c.conrelid = 'public.vt_extras_mensais'::regclass
       AND c.contype = 'u'
       AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
              FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k)
           = ARRAY['colaborador_id', 'competencia']
  LOOP
    EXECUTE format('ALTER TABLE public.vt_extras_mensais DROP CONSTRAINT %I', v_nome);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.vt_extras_mensais'::regclass AND conname = 'vt_extras_mensais_colab_comp_parte_uq'
  ) THEN
    ALTER TABLE public.vt_extras_mensais
      ADD CONSTRAINT vt_extras_mensais_colab_comp_parte_uq UNIQUE (colaborador_id, competencia, parte);
  END IF;
END $$;

COMMENT ON COLUMN public.vt_extras_mensais.parte IS
  'Parte do mês (lote) em que o extra entra: 1 = primeira (padrão), 2 = segunda parte (ex.: 16 a 31).';

-- Conferência: coluna NOT NULL, UNIQUE novo presente, UNIQUE antigo ausente, linhas existentes na parte 1.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'vt_extras_mensais' AND column_name = 'parte' AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION '188: coluna parte ausente ou aceitando NULL';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'public.vt_extras_mensais'::regclass AND conname = 'vt_extras_mensais_colab_comp_parte_uq') THEN
    RAISE EXCEPTION '188: UNIQUE por parte ausente';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = 'public.vt_extras_mensais'::regclass AND c.contype = 'u'
       AND array_length(c.conkey, 1) = 2
  ) THEN
    RAISE EXCEPTION '188: UNIQUE antigo (colaborador, competência) ainda existe';
  END IF;
END $$;

-- Bloco final: aborta se alguma constraint chegou corrompida (acento perdido no caminho).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.vt_extras_mensais'::regclass
                AND pg_get_constraintdef(oid) LIKE '%' || chr(65533) || '%') THEN
    RAISE EXCEPTION '188: constraint de vt_extras_mensais com caractere corrompido (chr 65533)';
  END IF;
END $$;

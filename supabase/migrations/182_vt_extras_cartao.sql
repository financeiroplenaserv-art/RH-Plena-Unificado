-- 182 — VT: "Extra no mês" pode ser carregado no JAÉ (29/11/2026, pedido da gestora).
--
-- Algumas pessoas se deslocam durante o dia entre contratos pelo Jaé (2 a 4 viagens a mais, varia mês a
-- mês). O extra do mês (vt_extras_mensais, migration 176) ganha o campo "Pago em": Riocard (padrão) ou
-- Jaé. Extra Jaé entra na parte JAÉ da divisão (cartinha, lista "Carregar no Jaé (manual)") e NÃO no
-- arquivo da Riocard; o valor final da pessoa no lote continua incluindo o extra.
--
-- Sem tabela nova: nenhum GRANT novo (os da 176 já valem; a coluna herda). Sem begin/commit: quem aplica
-- monta a transação. Idempotente. Pode ser aplicada antes ou depois do frontend (sem a coluna o seletor
-- some e tudo é Riocard).

ALTER TABLE public.vt_extras_mensais
  ADD COLUMN IF NOT EXISTS cartao text NOT NULL DEFAULT 'riocard';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.vt_extras_mensais'::regclass AND conname = 'vt_extras_mensais_cartao_ck'
  ) THEN
    ALTER TABLE public.vt_extras_mensais
      ADD CONSTRAINT vt_extras_mensais_cartao_ck CHECK (cartao IN ('riocard', 'jae'));
  END IF;
END $$;

COMMENT ON COLUMN public.vt_extras_mensais.cartao IS
  'Onde o extra do mês é carregado: riocard (padrão) ou jae (deslocamentos entre contratos durante o dia).';

-- Conferência: a coluna existe, é NOT NULL e todas as linhas existentes ficaram no Riocard.
DO $$
DECLARE
  n_fora integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'vt_extras_mensais' AND column_name = 'cartao' AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION '182: coluna cartao ausente ou aceitando NULL';
  END IF;
  SELECT count(*) INTO n_fora FROM public.vt_extras_mensais WHERE cartao <> 'riocard';
  IF n_fora > 0 AND NOT EXISTS (SELECT 1 FROM public.vt_extras_mensais WHERE cartao = 'jae') THEN
    RAISE EXCEPTION '182: valor inesperado em cartao';
  END IF;
END $$;

-- Bloco final: aborta se a constraint chegou corrompida (acento perdido no caminho).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.vt_extras_mensais'::regclass
                AND pg_get_constraintdef(oid) LIKE '%' || chr(65533) || '%') THEN
    RAISE EXCEPTION '182: constraint de vt_extras_mensais com caractere corrompido (chr 65533)';
  END IF;
END $$;

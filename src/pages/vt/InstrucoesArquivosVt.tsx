import type { ReactNode } from 'react'
import { Info } from 'lucide-react'

// Instruções na tela sobre quais arquivos anexar e em que formato (pedido da
// gestora, 23/10/2026: "deixe anotado no programa quais os arquivos precisam
// ser anexados e formato"). Texto curto e sem jargão. Desde 05/12/2026 fica
// recolhido por padrão: a ajuda abre só quando o operador precisa.

function CaixaInstrucoes({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-[13px] text-muted-foreground">
      <summary className="flex cursor-pointer select-none items-center gap-2 font-semibold text-foreground">
        <Info className="size-4 shrink-0 text-primary" />
        {titulo}
      </summary>
      <div className="mt-2 space-y-1.5 pl-6">{children}</div>
    </details>
  )
}

/** Aba Carga: relatório "Gestão de escalas" do Flit (formato validado pelo parser gestaoEscalasFlit.ts). */
export function InstrucoesCarga() {
  return (
    <CaixaInstrucoes titulo="Qual arquivo anexar na Carga">
      <p>
        <strong className="text-foreground">Arquivo:</strong> relatório <strong className="text-foreground">"Gestão
        de escalas"</strong> do Flit, exportado em <strong className="text-foreground">Excel (.xlsx)</strong>.
      </p>
      <p>
        <strong className="text-foreground">Período:</strong> o mês da carga <strong className="text-foreground">inteiro</strong>,
        do dia 1 ao último dia do mês. Gere por volta do dia 25, quando o mês seguinte já estiver programado no Flit.
      </p>
      <p>
        <strong className="text-foreground">O que o relatório precisa ter:</strong> uma linha por pessoa, com as colunas
        Colaborador, Empresa, Departamento (o posto), Cargo e Horário, e depois uma coluna para cada dia do mês
        (ex.: "01/11/2026 - Dom."). Em cada dia, a marca do Flit: [T] trabalha, [F] folga, [FR] férias, [AF] afastado,
        [AT] atestado. Pode deixar a aba com o nome que o Flit dá ("data").
      </p>
      <p>Não edite o arquivo antes de anexar: o sistema lê o relatório como o Flit gera.</p>
    </CaixaInstrucoes>
  )
}

/** Aba Fechamento: ponto do Flit (integração diária); espelho PDF como reserva. */
export function InstrucoesFechamento() {
  return (
    <CaixaInstrucoes titulo="De onde vem o ponto do Fechamento">
      <p>
        <strong className="text-foreground">Fonte principal: o ponto do Flit.</strong> Ele chega sozinho todo dia de
        madrugada (até o dia anterior) pela integração em{' '}
        <strong className="text-foreground">Adicionais → Ponto do Flit</strong>. Não é preciso anexar nada: quando o
        Flit cobre o mês inteiro, a tela já vem com a fonte "Ponto do Flit" marcada.
      </p>
      <p>
        <strong className="text-foreground">Cobertura:</strong> a tela mostra até que dia o Flit tem dado. Dia sem
        registro, dia trabalhado sem batida, abono ou tipo desconhecido ficam como "não conferidos" e{' '}
        <strong className="text-foreground">nunca são descontados nem creditados</strong>.
      </p>
      <p>
        <strong className="text-foreground">Reserva: espelhos PDF.</strong> Se o Flit ainda não cobrir o mês (ex.:
        meses de antes da integração), escolha "Espelhos PDF". O espelho é o relatório{' '}
        <strong className="text-foreground">"CORH - Adicionais e Ocorrências"</strong> do Flit, enviado na importação
        manual por PDF (Adicionais → Ponto do Flit). Um mês precisa de dois períodos de ponto (20 a 19), cada um pode
        vir em vários arquivos; no dia repetido vale o arquivo enviado mais recentemente.
      </p>
      <p>
        <strong className="text-foreground">Quando fazer:</strong> depois do fim do mês da carga. Antes disso, os dias
        que faltam ficam como "não conferidos".
      </p>
    </CaixaInstrucoes>
  )
}

/** Aba Importações do mês: relatórios do Alterdata (optantes) e da Riocard (situação do BU). */
export function InstrucoesImportacoes() {
  return (
    <CaixaInstrucoes titulo="Qual arquivo anexar nas Importações do mês">
      <p>
        <strong className="text-foreground">Optantes (Alterdata), 2 PDFs:</strong> o relatório de quem{' '}
        <strong className="text-foreground">desconta VT</strong> (tabela com CPF, nome e matrícula) e o relatório{' '}
        <strong className="text-foreground">"Declaração de Não Beneficiário"</strong> (uma página por pessoa). Tire os
        dois da Alterdata, para a empresa toda. No Alterdata, os relatórios se chamam{' '}
        <strong className="text-foreground">Relação de Distribuição</strong> (quem desconta VT) e{' '}
        <strong className="text-foreground">Não Beneficiários</strong>. Pode anexar os dois de uma vez: o sistema
        reconhece qual é qual.
      </p>
      <p>
        <strong className="text-foreground">Bilhete Único (Riocard), 1 PDF por conta:</strong> no portal da Riocard,{' '}
        <strong className="text-foreground">Cadastro de Funcionários da Empresa → lista de usuários → imprimir</strong>{' '}
        (PDF). A Plena EA e a Plena Tech têm contas separadas: anexe o PDF de cada uma.
      </p>
      <p>
        Nada sai do seu computador: os PDFs são lidos aqui no navegador. Antes de gravar você confere tudo na prévia, e
        quem não casa por CPF exato (ou matrícula, nos optantes) fica de fora e é só listado.
      </p>
    </CaixaInstrucoes>
  )
}

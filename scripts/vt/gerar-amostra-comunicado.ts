// Gera 2 PDFs de amostra do comunicado de VT com dados FICTÍCIOS (sem CPF real).
// Uso: npx vite-node scripts/vt/gerar-amostra-comunicado.ts -- <pasta de saída>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { montarComunicadoVt } from '@/lib/vt/comunicadoVt'
import { gerarComunicadoPdf } from '@/lib/vt/comunicadoVtPdf'
import {
  ITIN_BUI,
  ITIN_NITEROI_BUN,
  ITIN_NITEROI_UM,
  LOTE_FICTICIO,
  TOTAL_ANA,
  TOTAL_JOAO,
  marcasPeriodo,
  nomePostoFicticio,
} from '@/lib/vt/comunicadoVtFixture'

const saida = process.argv.slice(2).filter((a) => a !== '--')[0] ?? 'amostra-comunicado'
mkdirSync(saida, { recursive: true })
const logo = `data:image/jpeg;base64,${readFileSync('public/logo_plena_cab.jpg').toString('base64')}`
const itinerarios = new Map([
  ['dec-ana-cascais', ITIN_NITEROI_BUN],
  ['dec-ana-evora', ITIN_NITEROI_UM],
  ['dec-joao-great', ITIN_BUI],
])
const periodo = { inicio: '2026-12-01', fim: '2026-12-15' }

const casos = [
  montarComunicadoVt({
    lote: LOTE_FICTICIO, periodo, total: TOTAL_ANA, logo,
    colaborador: { id: 'ana', nome: 'Ana Exemplo da Silva', cpf: '00011122233', matricula: '009999', empresaId: 'ea', empresaNome: 'PLENA EA FACILITIES (fictício)', buSituacao: 'Ativado', buConsultadoEm: '2026-11-21' },
    marcas: marcasPeriodo([1, 3, 5, 7, 9, 11, 13, 15], { 14: 'AT' }), nomePosto: nomePostoFicticio, itinerarios,
  }),
  montarComunicadoVt({
    lote: LOTE_FICTICIO, periodo, total: TOTAL_JOAO, logo,
    colaborador: { id: 'joao', nome: 'João Fictício de Souza', cpf: '00099988877', matricula: '008888', empresaId: 'tech', empresaNome: 'PLENA TECH (fictício)', buSituacao: 'Suspenso Setrans', buConsultadoEm: '2026-11-21' },
    marcas: marcasPeriodo([2, 3, 4, 5, 6, 9, 10, 11, 12, 13], { 1: 'FR' }), nomePosto: nomePostoFicticio, itinerarios,
  }),
]
for (const c of casos) {
  const bytes = await gerarComunicadoPdf(c)
  writeFileSync(join(saida, c.nomeArquivo), bytes)
  console.log(join(saida, c.nomeArquivo))
}

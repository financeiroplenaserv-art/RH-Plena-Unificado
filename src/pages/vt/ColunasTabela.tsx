export function ColunasTabela({ larguras }: { larguras: readonly string[] }) {
  return (
    <colgroup>
      {larguras.map((largura, indice) => (
        <col key={indice} style={{ width: largura }} />
      ))}
    </colgroup>
  )
}

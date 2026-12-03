let logoCache: string | null | undefined

export async function logoPadrao(): Promise<string | null> {
  if (logoCache !== undefined) return logoCache
  try {
    const r = await fetch('/logo_plena_cab.jpg')
    if (!r.ok) throw new Error(String(r.status))
    const blob = await r.blob()
    logoCache = await new Promise<string>((ok, erro) => {
      const leitor = new FileReader()
      leitor.onload = () => ok(leitor.result as string)
      leitor.onerror = () => erro(leitor.error)
      leitor.readAsDataURL(blob)
    })
  } catch {
    logoCache = null
  }
  return logoCache
}

const ALTURA_LOGO_MM = 13
const LARGURA_MAX_LOGO_MM = 55
const DPI_LOGO = 200
const cacheLogoReduzido = new Map<string, Promise<string>>()

export function reduzirLogoParaPdf(logo: string): Promise<string> {
  const guardado = cacheLogoReduzido.get(logo)
  if (guardado) return guardado
  const trabalho = (async () => {
    try {
      if (typeof document === 'undefined' || typeof Image === 'undefined') return logo
      const img = new Image()
      await new Promise<void>((ok, erro) => {
        img.onload = () => ok()
        img.onerror = () => erro(new Error('logo'))
        img.src = logo
      })
      if (!img.naturalWidth || !img.naturalHeight) return logo
      const mmParaPx = DPI_LOGO / 25.4
      const hAlvo = Math.round(ALTURA_LOGO_MM * mmParaPx)
      const wAlvo = Math.round(Math.min(LARGURA_MAX_LOGO_MM, (img.naturalWidth / img.naturalHeight) * ALTURA_LOGO_MM) * mmParaPx)
      if (img.naturalHeight <= hAlvo) return logo
      const canvas = document.createElement('canvas')
      canvas.width = wAlvo
      canvas.height = hAlvo
      const ctx = canvas.getContext('2d')
      if (!ctx) return logo
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, wAlvo, hAlvo)
      ctx.drawImage(img, 0, 0, wAlvo, hAlvo)
      const saida = canvas.toDataURL('image/jpeg', 0.85)
      return saida.startsWith('data:image/jpeg') && saida.length < logo.length ? saida : logo
    } catch {
      return logo
    }
  })()
  cacheLogoReduzido.set(logo, trabalho)
  return trabalho
}

/** Apelido estável do logo: o jsPDF guarda a imagem UMA vez no lote. */
export function apelidoLogo(logo: string): string {
  let h = 5381
  const passo = Math.max(1, Math.floor(logo.length / 512))
  for (let i = 0; i < logo.length; i += passo) h = ((h * 33) ^ logo.charCodeAt(i)) >>> 0
  return `logo-${logo.length}-${h.toString(16)}`
}

export function formatoImagem(dataUrl: string): 'PNG' | 'JPEG' {
  return /^data:image\/png/i.test(dataUrl) ? 'PNG' : 'JPEG'
}

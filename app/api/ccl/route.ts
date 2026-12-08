import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get('date')
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return NextResponse.json({ success: false }, { status: 400 })
    try {
      const response = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/contadoconliqui/${date.replaceAll('-', '/')}`, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(8000) })
      if (!response.ok) throw new Error('No historical quote')
      const data = await response.json()
      if (data.fecha !== date || !Number.isFinite(data.venta) || data.venta <= 0) throw new Error('No quote for date')
      return NextResponse.json({ success: true, rate: data.venta, date, source: 'ArgentinaDatos' })
    } catch {
      return NextResponse.json({ success: false, error: 'No hay CCL histórico disponible para esa fecha.' }, { status: 404 })
    }
  }
  try {
    const response = await fetch('https://dolarapi.com/v1/dolares/contadoconliqui', {
      next: { revalidate: 60 }, // Cache for 1 minute
    })

    if (!response.ok) {
      throw new Error(`API responded with status ${response.status}`)
    }

    const data = await response.json()
    
    // dolarapi.com returns: { moneda, casa, nombre, compra, venta, fechaActualizacion }
    return NextResponse.json({
      success: true,
      rate: data.venta || data.compra,
      buy: data.compra,
      sell: data.venta,
      lastUpdated: data.fechaActualizacion,
    })
  } catch (error) {
    console.error('Error fetching CCL rate:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to fetch CCL rate' },
      { status: 500 }
    )
  }
}

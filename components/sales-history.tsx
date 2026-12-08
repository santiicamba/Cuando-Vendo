'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { SaleDialog } from '@/components/sale-dialog'
import { deleteSale, getMarketData, getPositions, saveSale } from '@/lib/store'
import { getSales, isTransferOverdue, SALE_RULES, type Sale } from '@/lib/sales'
import { getStrategyConfig } from '@/lib/strategy-config'
import { calculatePosition, formatUSD } from '@/lib/types'

export function SalesHistory() {
  const [sales, setSales] = useState<Sale[]>([])
  const [editing, setEditing] = useState<Sale | null>(null)
  useEffect(() => {
    const refresh = () => setSales(getSales())
    refresh(); window.addEventListener('cedear-sales-changed', refresh); window.addEventListener('storage', refresh)
    return () => { window.removeEventListener('cedear-sales-changed', refresh); window.removeEventListener('storage', refresh) }
  }, [])
  const position = editing ? getPositions().find(p => p.id === editing.positionId) : undefined
  const ccl = getMarketData().cclRate
  const totals = sales.reduce((sum, s) => ({ capital: sum.capital + s.capitalRecoveredUSD, sent: sum.sent + (s.transferred ? Math.max(0, s.gainUSD) : 0), pending: sum.pending + (!s.transferred ? Math.max(0, s.gainUSD) : 0) }), { capital: 0, sent: 0, pending: 0 })
  function remove(sale: Sale) {
    if (!window.confirm(`¿Eliminar la venta de ${sale.ticker}? Se revertirán sus unidades y escalón.`)) return
    try { deleteSale(sale.id); toast.success('Venta eliminada y revertida') } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la venta') }
  }
  function toggle(sale: Sale, checked: boolean) {
    try { saveSale(sale.positionId, { ...sale, transferred: checked }, sale.id) } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la transferencia') }
  }
  return <Card><CardHeader><CardTitle>Historial de ventas</CardTitle></CardHeader><CardContent className="flex flex-col gap-4">
    <div className="grid gap-3 sm:grid-cols-3">{[['Capital reciclado', totals.capital], ['Ganancia enviada al núcleo', totals.sent], ['Ganancia pendiente de transferir', totals.pending]].map(([label, value]) => <div key={String(label)} className="rounded-lg bg-muted p-3"><p className="text-sm text-muted-foreground">{label}</p><p className="font-semibold">{formatUSD(Number(value))}</p></div>)}</div>
    {sales.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no registraste ventas.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Ventas registradas</caption><thead><tr className="border-b"><th className="p-2">Fecha</th><th className="p-2">Ticker</th><th className="p-2">Regla</th><th className="p-2">Capital USD</th><th className="p-2">Ganancia USD</th><th className="p-2">Transferido</th><th className="p-2">Acciones</th></tr></thead><tbody>{[...sales].sort((a,b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).map(sale => <tr key={sale.id} className="border-b align-top"><td className="p-2">{sale.date}</td><td className="p-2 font-medium">{sale.ticker}</td><td className="p-2">{SALE_RULES[sale.rule]}</td><td className="p-2">{formatUSD(sale.capitalRecoveredUSD)}</td><td className="p-2">{formatUSD(sale.gainUSD)}</td><td className="p-2"><label className="flex items-center gap-2"><input type="checkbox" checked={sale.transferred} onChange={e => toggle(sale, e.target.checked)} aria-label={`Transferencia de ${sale.ticker} del ${sale.date}`} />{sale.transferred ? 'Sí' : 'No'}</label>{isTransferOverdue(sale, getStrategyConfig().transferDays) && <p className="text-loss">Transferencia vencida</p>}</td><td className="p-2"><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => setEditing(sale)}>Editar</Button><Button size="sm" variant="outline" onClick={() => remove(sale)}>Borrar</Button></div></td></tr>)}</tbody></table></div>}
    {editing && position && <SaleDialog key={editing.id} position={calculatePosition(position, ccl)} cclRate={ccl} sale={editing} open onOpenChange={open => { if (!open) setEditing(null) }} />}
  </CardContent></Card>
}

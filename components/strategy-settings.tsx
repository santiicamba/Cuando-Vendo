'use client'

import { useEffect, useRef, useState } from 'react'
import { Settings } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { StrategyParameters } from '@/components/strategy-parameters'
import { getStrategyConfig, STRATEGY_KEY } from '@/lib/strategy-config'
import { SALES_KEY, isValidSale, replaySales } from '@/lib/sales'
import { getNotificationPermission, requestNotificationPermission } from '@/lib/alerts'
import type { Position } from '@/lib/types'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

const BACKUP_KEY = 'cedear-last-backup'
const isAppKey = (key: string) => key.startsWith('cedear-') || key === 'welcomeShown' || key === 'tna_plazo_fijo'

export function StrategySettings() {
  const [lastBackup, setLastBackup] = useState<string | null>(null)
  const [permission, setPermission] = useState<ReturnType<typeof getNotificationPermission>>('default')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLastBackup(localStorage.getItem(BACKUP_KEY))
    setPermission(getNotificationPermission())
  }, [])

  const backupTime = lastBackup ? Date.parse(lastBackup) : NaN
  const backupOverdue = !Number.isFinite(backupTime) || Date.now() - backupTime > 30 * 24 * 60 * 60 * 1000

  function exportBackup() {
    try {
      const now = new Date().toISOString()
      const data: Record<string, string> = {}
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && isAppKey(key)) {
          const value = localStorage.getItem(key)
          if (value !== null) data[key] = value
        }
      }
      data[STRATEGY_KEY] = JSON.stringify(getStrategyConfig())
      data[SALES_KEY] = localStorage.getItem(SALES_KEY) ?? '[]'
      data[BACKUP_KEY] = now
      const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, data }, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `cuando-vendo-respaldo-${now.slice(0, 10)}.json`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      localStorage.setItem(BACKUP_KEY, now)
      setLastBackup(now)
      toast.success('Respaldo descargado')
    } catch {
      toast.error('No se pudo exportar el respaldo.')
    }
  }

  async function importBackup(file: File) {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('El archivo es demasiado grande.')
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== 'object' || !('version' in parsed) || parsed.version !== 1 || !('data' in parsed) || !parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) throw new Error('El archivo no es un respaldo válido.')
      const entries = Object.entries(parsed.data)
      if (!entries.length || entries.some(([key, value]) => !isAppKey(key) || typeof value !== 'string')) throw new Error('El respaldo contiene datos inválidos.')
      const data = Object.fromEntries(entries) as Record<string, string>
      for (const key of ['cedear-positions', 'cedear-market-data', 'cedear-alerts', 'cedear-alerts-triggered', 'cedear-strategy-alerts-triggered', STRATEGY_KEY, SALES_KEY]) {
        if (key in data) JSON.parse(data[key])
      }
      if ('cedear-positions' in data && !Array.isArray(JSON.parse(data['cedear-positions']))) throw new Error('Las posiciones del respaldo no son válidas.')
      if (SALES_KEY in data) {
        const sales: unknown = JSON.parse(data[SALES_KEY])
        if (!Array.isArray(sales) || !sales.every(isValidSale)) throw new Error('Las ventas del respaldo no son válidas.')
        const positions: Position[] = 'cedear-positions' in data ? JSON.parse(data['cedear-positions']) : []
        if (new Set(sales.map(sale => sale.id)).size !== sales.length || sales.some(sale => !positions.some(position => position.id === sale.positionId && Array.isArray(position.purchases)))) throw new Error('Hay ventas sin una posición válida en el respaldo.')
        for (const position of positions.filter(p => sales.some(s => s.positionId === p.id))) {
          const ledger = replaySales(position, sales)
          if (ledger.sales.some(calculated => { const original = sales.find(s => s.id === calculated.id)!; return Math.abs(original.gainUSD - calculated.gainUSD) > 0.001 || Math.abs(original.capitalRecoveredUSD - calculated.capitalRecoveredUSD) > 0.001 })) throw new Error('Los importes de ventas del respaldo no coinciden con sus compras.')
        }
      }
      if (!window.confirm('Esto reemplazará los datos actuales de la app por los del respaldo. ¿Querés continuar?')) return
      const previous: Record<string, string> = {}
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && isAppKey(key)) previous[key] = localStorage.getItem(key)!
      }
      try {
        for (const key of Object.keys(previous)) localStorage.removeItem(key)
        for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value)
      } catch {
        for (const key of Object.keys(data)) localStorage.removeItem(key)
        for (const [key, value] of Object.entries(previous)) localStorage.setItem(key, value)
        throw new Error('No se pudo restaurar el respaldo. Se intentó conservar los datos anteriores.')
      }
      window.location.reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo importar el respaldo.')
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={backupOverdue ? 'Ajustes de estrategia: respaldo pendiente' : 'Ajustes de estrategia'}>
          <Settings className="size-5" />
          {backupOverdue && <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-loss" />}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ajustes de estrategia</DialogTitle>
          <DialogDescription>Configurá tus parámetros y administrá el respaldo de tus datos.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2"><h3 className="font-semibold">Notificaciones</h3><p className="text-sm text-muted-foreground">Las notificaciones del navegador solo se comprueban mientras la app está abierta; no suenan con la app cerrada. Las alertas también aparecen en Acciones pendientes.</p><Button variant="outline" onClick={async () => { const next = await requestNotificationPermission(); setPermission(next); if (next === 'granted') window.dispatchEvent(new Event('cedear-notification-permission')) }} disabled={permission === 'granted' || permission === 'unsupported'}>{permission === 'granted' ? 'Notificaciones activadas' : permission === 'denied' ? 'Permiso bloqueado en el navegador' : permission === 'unsupported' ? 'No disponibles en este navegador' : 'Activar notificaciones'}</Button></div>
        <StrategyParameters />
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <h3 className="font-semibold">Respaldo</h3>
          <p className="text-sm text-muted-foreground" role={backupOverdue ? 'status' : undefined}>
            {backupOverdue ? 'Respaldo pendiente: hace más de 30 días que no guardás uno, o todavía no lo hiciste.' : `Último respaldo: ${new Date(lastBackup!).toLocaleDateString('es-AR')}.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={exportBackup}>Exportar respaldo</Button>
            <Button variant="outline" onClick={() => fileInput.current?.click()}>Importar respaldo</Button>
          </div>
          <input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" aria-label="Seleccionar archivo de respaldo" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importBackup(file) }} />
          <p className="text-sm text-muted-foreground">Los datos se guardan en este navegador. Esta herramienta no constituye asesoramiento financiero.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

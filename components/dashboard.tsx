'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Plus, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Header } from '@/components/header'
import { MarketDataPanel } from '@/components/market-data-panel'
import { PortfolioSummary } from '@/components/portfolio-summary'
import { PositionCard } from '@/components/position-card'
import { PositionDialog } from '@/components/position-dialog'
import { EmptyState } from '@/components/empty-state'
import { WelcomeModal } from '@/components/welcome-modal'
import { PendingActions, PortfolioControl } from '@/components/portfolio-control'
import { getSales, isSalesCorrupted, saleStep, SALES_CORRUPTED_MESSAGE, type Sale } from '@/lib/sales'
import { stockUrl } from '@/lib/stock-url'
import { getStrategyConfig, type StrategyConfig } from '@/lib/strategy-config'
import { updateTrailing } from '@/lib/strategy'
import {
  Position,
  Purchase,
  CalculatedPosition,
  calculatePosition,
  calculatePortfolioSummary,
  MarketData,
} from '@/lib/types'
import {
  getPositions,
  addPosition,
  addPurchaseToPosition,
  updatePurchase,
  deletePurchase,
  updatePosition,
  deletePosition,
  getMarketData,
  updateCCLRate,
  updateLastPricesTimestamp,
  savePositions,
} from '@/lib/store'
import { checkAndFireAlerts } from '@/lib/alerts'
import { getPendingActions } from '@/lib/pending-actions'

export function Dashboard() {
  const [positions, setPositions] = useState<Position[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [salesCorrupted, setSalesCorrupted] = useState(false)
  const [rolesToReview, setRolesToReview] = useState<Record<string, 'satelite' | 'nucleo'>>({})
  const [showRolesReview, setShowRolesReview] = useState(false)
  useEffect(() => {
    const refresh = () => { setPositions(getPositions()); setSales(getSales()); setSalesCorrupted(isSalesCorrupted()) }
    refresh()
    window.addEventListener('cedear-sales-changed', refresh)
    window.addEventListener('storage', refresh)
    return () => { window.removeEventListener('cedear-sales-changed', refresh); window.removeEventListener('storage', refresh) }
  }, [])
  const [strategyConfig, setStrategyConfig] = useState<StrategyConfig>(getStrategyConfig)

  useEffect(() => {
    const refreshConfig = () => setStrategyConfig(getStrategyConfig())
    window.addEventListener('strategy-config-changed', refreshConfig)
    window.addEventListener('storage', refreshConfig)
    return () => { window.removeEventListener('strategy-config-changed', refreshConfig); window.removeEventListener('storage', refreshConfig) }
  }, [])
  const [marketData, setMarketData] = useState<MarketData>({
    cclRate: 1200,
    lastUpdated: new Date().toISOString(),
    lastPricesUpdated: null,
  })
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isOnline, setIsOnline] = useState(true)
  const [offlineBannerVisible, setOfflineBannerVisible] = useState(false)
  const hasFetchedOnMount = useRef(false)

  // Track online/offline status
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setOfflineBannerVisible(false)
    }
    const handleOffline = () => {
      setIsOnline(false)
      setOfflineBannerVisible(true)
    }
    setIsOnline(navigator.onLine)
    if (!navigator.onLine) setOfflineBannerVisible(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Load persisted data (migration happens automatically in getPositions)
  useEffect(() => {
    const storedPositions = getPositions()
    const storedMarketData = getMarketData()
    setPositions(storedPositions)
    const nonBonds = storedPositions.filter(position => position.market !== 'BOND')
    if (nonBonds.length > 0 && localStorage.getItem('cedear-roles-reviewed') !== 'true') {
      setRolesToReview(Object.fromEntries(nonBonds.map(position => [position.id, position.role === 'nucleo' ? 'nucleo' : 'satelite'])))
      setShowRolesReview(true)
    }
    setMarketData(storedMarketData)
    setIsLoading(false)
  }, [])

  /**
   * Fetch current price + previousClose for every position in parallel.
   */
  const refreshAllPrices = useCallback(async (silent = false) => {
    const current = getPositions().filter(position => position.market !== 'BOND')
    if (current.length === 0) return

    if (!navigator.onLine) {
      setOfflineBannerVisible(true)
      return
    }

    if (!silent) setIsRefreshing(true)

    const results = await Promise.allSettled(
      current.map(async (pos) => {
        const res = await fetch(stockUrl(pos.ticker, pos.market, pos.yahooSymbol))
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        if (!data.success || !Number.isFinite(data.price) || data.price <= 0) throw new Error(data.error || 'Precio inválido')
        return { id: pos.id, price: data.price as number, previousClose: (data.previousClose ?? null) as number | null }
      })
    )

    let anySuccess = false
    const updated = getPositions().map((pos) => {
      const i = current.findIndex(item => item.id === pos.id)
      if (i === -1 || pos.priceUpdatedAt !== current[i].priceUpdatedAt) return pos
      const result = results[i]
      if (result.status === 'fulfilled') {
        anySuccess = true
        const priced = {
          ...pos,
          currentStockPriceUSD: result.value.price,
          currentPrice: { value: result.value.price, currency: pos.market === 'MERVAL' ? 'ARS' : 'USD' },
          priceUpdatedAt: new Date().toISOString(),
          previousCloseUSD: result.value.previousClose,
          priceFetchError: false,
          updatedAt: new Date().toISOString(),
        } as Position
        return { ...priced, ...updateTrailing(calculatePosition(priced, getMarketData().cclRate), getStrategyConfig()) }
      } else {
        return { ...pos, priceFetchError: true } as Position
      }
    })

    savePositions(updated)
    setPositions(updated)

    if (anySuccess) {
      const newMarketData = updateLastPricesTimestamp()
      setMarketData(newMarketData)
    }

    if (!silent) {
      setIsRefreshing(false)
      const failures = results.filter(r => r.status === 'rejected').length
      if (failures > 0 && failures < current.length) {
        toast.warning(`${failures} precio(s) no pudieron actualizarse.`)
      } else if (failures === current.length) {
        toast.error('No se pudo actualizar. Revisa tu conexion.')
      } else if (anySuccess) {
        // Always show toast as fallback (works everywhere)
        toast.success('Todos los precios fueron actualizados correctamente.')
        
        // Try to fire native notification if permission granted (user gesture context)
        // This runs immediately after button tap which counts as user interaction
        if (typeof window !== 'undefined' && 'Notification' in window) {
          if (Notification.permission === 'granted') {
            try {
              new Notification('Precios actualizados', {
                body: 'Todos los precios fueron actualizados correctamente.',
                icon: '/icon-192.png',
                tag: 'refresh-success',
                requireInteraction: false,
              })
            } catch {
              // Silent fail — toast already shown as fallback
            }
          }
        }
      }
    }
  }, [])

  // Auto-fetch on mount and on visibility change
  useEffect(() => {
    if (isLoading) return
    if (!hasFetchedOnMount.current) {
      hasFetchedOnMount.current = true
      refreshAllPrices(true)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshAllPrices(true)
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [isLoading, refreshAllPrices])

  // When coming back online silently refresh
  useEffect(() => {
    if (isOnline && !isLoading) {
      refreshAllPrices(true)
    }
  }, [isOnline]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCCLChange = useCallback((rate: number) => {
    const newMarketData = updateCCLRate(rate)
    setMarketData(newMarketData)
    // No toast here — CCL updates are silent. The single manual-refresh toast
    // is fired inside refreshAllPrices when silent=false.
  }, [])

  const handleAddPosition = useCallback((data: {
    ticker: string
    name: string
    ratio: number
    ratioOverridden: boolean
    market: string
    role: Position['role']
    yahooSymbol?: string
    purchase: Omit<Purchase, 'id'>
    targetGainUSD: number | null
    stopLossUSD: number | null
  }) => {
    let newPosition: Position
    try { newPosition = addPosition(data) } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo agregar la posición'); return }
    // Persist optional targets after creation
    if (data.targetGainUSD !== null || data.stopLossUSD !== null) {
      updatePosition(newPosition.id, {
        targetGainUSD: data.targetGainUSD,
        stopLossUSD: data.stopLossUSD,
      })
    }
    setPositions(getPositions())
    toast.success('Posicion agregada', {
      description: `${data.ticker} agregado a tu portfolio`,
    })
    // Fetch price for just the new position silently
    if (data.market === 'BOND') return
    fetch(stockUrl(data.ticker, data.market, data.yahooSymbol))
      .then(r => r.json())
      .then(d => {
        const latest = getPositions().find(position => position.id === newPosition.id)
        if (!latest || latest.priceUpdatedAt !== newPosition.priceUpdatedAt) return
        if (d.success && Number.isFinite(d.price) && d.price > 0) {
          const priced = { ...latest, currentStockPriceUSD: d.price, currentPrice: { value: d.price, currency: data.market === 'MERVAL' ? 'ARS' as const : 'USD' as const }, priceUpdatedAt: new Date().toISOString(), previousCloseUSD: d.previousClose ?? null, priceFetchError: false }
          const upd = updatePosition(newPosition.id, {
            currentStockPriceUSD: priced.currentStockPriceUSD,
            currentPrice: priced.currentPrice,
            priceUpdatedAt: priced.priceUpdatedAt,
            previousCloseUSD: priced.previousCloseUSD,
            priceFetchError: false,
            ...updateTrailing(calculatePosition(priced, getMarketData().cclRate), getStrategyConfig()),
          })
          if (upd) setPositions(getPositions())
        } else {
          updatePosition(newPosition.id, { priceFetchError: true })
          setPositions(getPositions())
        }
      })
      .catch(() => {
        const latest = getPositions().find(position => position.id === newPosition.id)
        if (latest && latest.priceUpdatedAt === newPosition.priceUpdatedAt) {
          updatePosition(newPosition.id, { priceFetchError: true })
          setPositions(getPositions())
        }
      })
  }, [])

  const handleAddPurchase = useCallback((positionId: string, purchase: Omit<Purchase, 'id'>) => {
    let updated: Position | null
    try { updated = addPurchaseToPosition(positionId, purchase) } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo agregar la compra'); return }
    if (updated) {
      setPositions(getPositions())
      toast.success('Compra agregada', {
        description: `Nueva compra registrada para ${updated.ticker}`,
      })
    }
  }, [])

  const handleEditPurchase = useCallback((positionId: string, purchaseId: string, purchase: Omit<Purchase, 'id'>) => {
    let updated: Position | null
    try { updated = updatePurchase(positionId, purchaseId, purchase) } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo editar la compra'); return }
    if (updated) {
      setPositions(getPositions())
      toast.success('Compra actualizada', {
        description: `Compra de ${updated.ticker} actualizada`,
      })
    }
  }, [])

  const handleDeletePurchase = useCallback((positionId: string, purchaseId: string) => {
    const position = positions.find(p => p.id === positionId)
    let result: ReturnType<typeof deletePurchase>
    try { result = deletePurchase(positionId, purchaseId) } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la compra'); return }
    setPositions(getPositions())
    
    if (result.positionDeleted) {
      toast.success('Posicion eliminada', {
        description: position ? `${position.ticker} eliminado de tu portfolio` : 'Posicion eliminada',
      })
    } else if (result.position) {
      toast.success('Compra eliminada', {
        description: `Compra de ${result.position.ticker} eliminada`,
      })
    }
  }, [positions])

  const handleDeletePosition = useCallback((id: string) => {
    const position = positions.find(p => p.id === id)
    let deleted: boolean
    try { deleted = deletePosition(id) } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo eliminar la posición'); return }
    if (deleted) {
      setPositions(getPositions())
      toast.success('Posicion eliminada', {
        description: position ? `${position.ticker} eliminado de tu portfolio` : 'Posicion eliminada',
      })
    }
  }, [positions])

  const handleConfirmRatio = useCallback((positionId: string, ratio: number, overridden: boolean) => {
    const position = getPositions().find(item => item.id === positionId)
    if (!position || !Number.isFinite(ratio) || ratio <= 0) return
    const maxPriceUSD = position.maxPriceUSD !== null && position.ratio > 0 ? position.maxPriceUSD * position.ratio / ratio : position.maxPriceUSD
    const adjusted = { ...position, ratio, ratioOverridden: overridden, maxPriceUSD }
    const trailing = position.priceUpdatedAt && !position.priceFetchError ? updateTrailing(calculatePosition(adjusted, getMarketData().cclRate), getStrategyConfig()) : {}
    if (updatePosition(positionId, { ratio, ratioOverridden: overridden, maxPriceUSD, ...trailing })) setPositions(getPositions())
  }, [])

  const handleRatioUpdate = useCallback((positionId: string, newRatio: number) => {
    const position = positions.find(p => p.id === positionId)
    if (!position) return
    handleConfirmRatio(positionId, newRatio, true)
    toast.success('Ratio actualizado', {
      description: `Ratio de ${position.ticker} actualizado a ${newRatio}:1`,
    })
  }, [positions, handleConfirmRatio])

  const handleManualPrice = useCallback((positionId: string, price: number) => {
    if (!Number.isFinite(price) || price <= 0) return
    const position = getPositions().find(item => item.id === positionId)
    if (!position) return
    const priced = { ...position, currentStockPriceUSD: price, currentPrice: { value: price, currency: position.market === 'BOND' ? 'ARS' as const : 'USD' as const }, priceUpdatedAt: new Date().toISOString(), previousCloseUSD: null, priceFetchError: false }
    const updated = updatePosition(positionId, {
      currentStockPriceUSD: price,
      currentPrice: priced.currentPrice,
      priceUpdatedAt: priced.priceUpdatedAt,
      previousCloseUSD: null,
      priceFetchError: false,
      ...updateTrailing(calculatePosition(priced, getMarketData().cclRate), getStrategyConfig()),
    })
    if (updated) setPositions(getPositions())
  }, [])

  const handleUpdateStrategy = useCallback((positionId: string, updates: Pick<Position, 'role' | 'theme' | 'unitsSold' | 'stepsDone'>) => {
    const existing = getPositions().find(position => position.id === positionId)
    if (!existing) return
    const registered = existing.registeredSales ?? []
    const registeredUnits = registered.reduce((sum, sale) => sum + sale.units, 0)
    if (updates.unitsSold < registeredUnits) { toast.error('Las unidades vendidas no pueden ser menores a las ventas registradas.'); return }
    const registeredSteps = registered.map(sale => saleStep(sale.rule)).filter((step): step is number => step !== null)
    const manualStepsDone = updates.stepsDone.filter(step => !registeredSteps.includes(step) || existing.manualStepsDone?.includes(step))
    const reconciled = { ...updates, stepsDone: [...new Set([...updates.stepsDone, ...registeredSteps])].sort(), manualUnitsSold: updates.unitsSold - registeredUnits, manualStepsDone }
    const next = { ...existing, ...reconciled }
    const trailing = next.priceUpdatedAt && !next.priceFetchError ? updateTrailing(calculatePosition(next, getMarketData().cclRate), getStrategyConfig()) : {}
    if (updatePosition(positionId, { ...reconciled, ...trailing })) setPositions(getPositions())
  }, [])

  const handleUpdateTargets = useCallback((positionId: string, targetGainUSD: number | null, stopLossUSD: number | null) => {
    const updated = updatePosition(positionId, { targetGainUSD, stopLossUSD })
    if (updated) {
      setPositions(getPositions())
      toast.success('Objetivo guardado', {
        description: `Objetivo de ${updated.ticker} actualizado`,
      })
    }
  }, [])

  const handleOpenDialog = useCallback(() => {
    setIsDialogOpen(true)
  }, [])

  const calculatedPositions: CalculatedPosition[] = positions.map(p =>
    calculatePosition(p, marketData.cclRate)
  )

  const portfolioSummary = calculatePortfolioSummary(calculatedPositions)

  useEffect(() => {
    if (isLoading) return
    const check = () => {
      const current = getPositions().map(p => calculatePosition(p, getMarketData().cclRate))
      const valid = current.filter(p => p.market !== 'MERVAL' && p.purchasePriceUSD > 0 && p.currentPriceUSD > 0)
      checkAndFireAlerts(valid, getPendingActions(current, getSales(), getStrategyConfig(), getMarketData().cclRate))
    }
    check()
    window.addEventListener('cedear-notification-permission', check)
    const timer = window.setInterval(check, 60_000)
    return () => { window.removeEventListener('cedear-notification-permission', check); window.clearInterval(timer) }
  }, [positions, sales, marketData, strategyConfig, isLoading])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary to-accent animate-pulse" />
          <p className="text-muted-foreground">Cargando portfolio...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <WelcomeModal />
      <Header />

      {/* Offline banner */}
      {offlineBannerVisible && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="container mx-auto px-4 py-2 flex items-center gap-2 text-amber-700 text-sm">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Estas viendo precios desactualizados. Conectate para actualizar.</span>
          </div>
        </div>
      )}

      <main className="container mx-auto px-4 py-6 space-y-6">
        {salesCorrupted && <div role="alert" className="rounded-lg border border-loss bg-loss/10 p-4 text-sm text-loss">{SALES_CORRUPTED_MESSAGE}</div>}
        {showRolesReview && (
          <section className="rounded-lg border border-border bg-card p-4" aria-labelledby="roles-review-title">
            <h2 id="roles-review-title" className="font-semibold">Revisá el rol de tus posiciones</h2>
            <div className="mt-3 flex flex-col gap-3">
              {positions.filter(position => position.market !== 'BOND' && position.id in rolesToReview).map(position => (
                <div key={position.id} className="flex items-center justify-between gap-3">
                  <label htmlFor={`role-${position.id}`} className="text-sm">{position.ticker}</label>
                  <select id={`role-${position.id}`} value={rolesToReview[position.id]} onChange={event => setRolesToReview(current => ({ ...current, [position.id]: event.target.value as 'satelite' | 'nucleo' }))} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                    <option value="satelite">Satélite</option>
                    <option value="nucleo">Núcleo</option>
                  </select>
                </div>
              ))}
              <Button type="button" onClick={() => {
                for (const position of getPositions()) {
                  const role = rolesToReview[position.id]
                  if (role && role !== position.role && position.market !== 'BOND') updatePosition(position.id, { role })
                }
                setPositions(getPositions())
                localStorage.setItem('cedear-roles-reviewed', 'true')
                setShowRolesReview(false)
              }}>Listo</Button>
            </div>
          </section>
        )}
        <PendingActions positions={calculatedPositions} sales={sales} config={strategyConfig} ccl={marketData.cclRate} />
        {positions.length > 0 && <PortfolioControl positions={calculatedPositions} config={strategyConfig} />}
        {positions.length > 0 && (
          <PortfolioSummary summary={portfolioSummary} />
        )}

        {positions.length === 0 ? (
          <EmptyState onAddPosition={handleOpenDialog} />
        ) : (
          <div className="space-y-4">
            <MarketDataPanel
              cclRate={marketData.cclRate}
              lastPricesUpdated={marketData.lastPricesUpdated}
              isRefreshing={isRefreshing}
              onCCLChange={handleCCLChange}
              onRefreshAll={() => refreshAllPrices(false)}
            />

            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">
                Mis Posiciones ({positions.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {calculatedPositions.map((position, index) => (
                <div
                  key={position.id}
                  className="animate-in fade-in slide-in-from-bottom-4"
                  style={{ animationDelay: `${index * 50}ms`, animationFillMode: 'backwards' }}
                >
                  <PositionCard
                    position={position}
                    cclRate={marketData.cclRate}
                    config={strategyConfig}
                    portfolioValue={portfolioSummary.totalCurrentValue}
                    salesCorrupted={salesCorrupted}
                    onUpdateStrategy={handleUpdateStrategy}
                    onUpdateThesis={(id, thesis) => { if (updatePosition(id, { thesis })) setPositions(getPositions()) }}
                    onDelete={handleDeletePosition}
                    onRatioUpdate={handleRatioUpdate}
                    onConfirmRatio={handleConfirmRatio}
                    onManualPrice={handleManualPrice}
                    onAddPurchase={handleAddPurchase}
                    onEditPurchase={handleEditPurchase}
                    onDeletePurchase={handleDeletePurchase}
                    onUpdateTargets={handleUpdateTargets}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Floating Add Button — offset for bottom tab bar */}
      {positions.length > 0 && (
        <Button
          onClick={handleOpenDialog}
          size="lg"
          className="fixed bottom-20 right-4 h-14 px-6 rounded-full shadow-lg hover:shadow-xl transition-all gap-2 z-40"
        >
          <Plus className="w-5 h-5" />
          <span className="hidden sm:inline">Agregar Posicion</span>
        </Button>
      )}

      <PositionDialog
        positions={calculatedPositions}
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleAddPosition}
      />

      {/* Permanent disclaimer — extra bottom padding for tab bar */}
      <footer className="container mx-auto px-4 py-8 mt-4 pb-20">
        <p className="text-xs text-muted-foreground/70 text-center leading-relaxed max-w-2xl mx-auto">
          Cuando Vendo? es una herramienta de seguimiento y calculo de inversiones personales. La informacion que muestra es de caracter informativo y no constituye asesoramiento financiero, legal ni impositivo. Las metas y limites que configuras son decisiones personales tuyas. Consulta con un asesor certificado ante la CNV antes de tomar cualquier decision de inversion.
        </p>
      </footer>
    </div>
  )
}

'use client'

import { useRef, useState } from 'react'
import { format } from 'date-fns'

export function useHistoricalCCL(setRate: (value: string) => void) {
  const sequence = useRef(0)
  const [message, setMessage] = useState('')
  function manualChange(value: string) {
    sequence.current++
    setRate(value)
    setMessage('CCL ingresado manualmente.')
  }
  async function lookup(date: Date | undefined, enabled: boolean) {
    const id = ++sequence.current
    setMessage('')
    if (!date || !enabled) return
    if (format(date, 'yyyy-MM-dd') >= format(new Date(), 'yyyy-MM-dd')) { setRate(''); return }
    setRate('')
    setMessage('Buscando CCL histórico…')
    try {
      const day = format(date, 'yyyy-MM-dd')
      const response = await fetch(`/api/ccl?date=${day}`)
      const data = await response.json()
      if (!response.ok || !data.success || data.date !== day || !(data.rate > 0)) throw new Error('No disponible')
      if (id === sequence.current) { setRate(String(data.rate)); setMessage(`CCL vendedor informado por ArgentinaDatos para ${day}; puede ser una cotización arrastrada. Verificá el valor de tu operación.`) }
    } catch {
      if (id === sequence.current) setMessage('No hay CCL histórico disponible para esa fecha. Ingresalo manualmente.')
    }
  }
  return { lookup, manualChange, message }
}

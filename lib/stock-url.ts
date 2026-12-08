export function stockUrl(ticker: string, market?: string, yahooSymbol?: string): string {
  const params = new URLSearchParams()
  if (market) params.set('market', market)
  if (yahooSymbol) params.set('yahooSymbol', yahooSymbol)
  const query = params.toString()
  return `/api/stock/${encodeURIComponent(ticker)}${query ? `?${query}` : ''}`
}

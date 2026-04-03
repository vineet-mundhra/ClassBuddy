const ONEMAP_SEARCH = "https://www.onemap.gov.sg/api/common/elastic/search"

type OneMapResult = {
  POSTAL: string
  ADDRESS: string
}

type OneMapResponse = {
  results?: OneMapResult[]
}

export type PostalLookupResult = {
  address: string
}

export async function lookupPostalCode(postal: string): Promise<PostalLookupResult | null> {
  if (!/^\d{6}$/.test(postal)) return null

  const url = `${ONEMAP_SEARCH}?searchVal=${postal}&returnGeom=N&getAddrDetails=Y&pageNum=1`

  let data: OneMapResponse
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    data = (await res.json()) as OneMapResponse
  } catch {
    return null
  }

  const results = data.results ?? []
  const match = results.find((r) => r.POSTAL === postal)
  if (!match) return null

  return { address: match.ADDRESS }
}

declare global {
  interface Window {
    TSCIRCUIT_JSCDN_BASE_URL?: string
  }
}

export function getRuntimeAssetUrl(
  packageName: string,
  version: string,
  path: string,
): string {
  const normalizedPath = path.replace(/^\/+/, "")
  const rawBaseUrl =
    typeof window !== "undefined" ? window.TSCIRCUIT_JSCDN_BASE_URL : undefined
  const baseUrl = rawBaseUrl?.trim()
  if (!baseUrl) {
    return `https://cdn.jsdelivr.net/npm/${packageName}@${version}/${normalizedPath}`
  }

  const assetUrl = `${baseUrl.replace(/\/+$/, "")}/${packageName}/${version}/${normalizedPath}`
  const baseHref = window.location?.href
  return baseHref ? new URL(assetUrl, baseHref).href : new URL(assetUrl).href
}

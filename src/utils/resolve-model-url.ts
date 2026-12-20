export const resolveModelUrl = (
  modelUrl: string | undefined,
  resolveStaticAsset?: (modelUrl: string) => string,
) => {
  const trimmedUrl = modelUrl?.trim()
  if (!trimmedUrl) return undefined
  return resolveStaticAsset ? resolveStaticAsset(trimmedUrl) : trimmedUrl
}

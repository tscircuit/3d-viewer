import type { PcbBoard } from "circuit-json"
import { calculateOutlineBounds } from "./outline-bounds"

export interface TextureResolutionOptions {
  maxTexturePixels?: number
  maxTextureDimension?: number
  minTextureResolution?: number
}

const DEFAULT_MAX_TEXTURE_PIXELS = 4_000_000
const DEFAULT_MAX_TEXTURE_DIMENSION = 4096
const DEFAULT_MIN_TEXTURE_RESOLUTION = 1

export function getLayerTextureResolution(
  boardData: PcbBoard,
  desiredResolution: number,
  options: TextureResolutionOptions = {},
): number {
  const {
    maxTexturePixels = DEFAULT_MAX_TEXTURE_PIXELS,
    maxTextureDimension = DEFAULT_MAX_TEXTURE_DIMENSION,
    minTextureResolution = DEFAULT_MIN_TEXTURE_RESOLUTION,
  } = options

  const safeMinResolution =
    Number.isFinite(minTextureResolution) && minTextureResolution > 0
      ? minTextureResolution
      : DEFAULT_MIN_TEXTURE_RESOLUTION
  const safeDesiredResolution =
    Number.isFinite(desiredResolution) && desiredResolution > 0
      ? desiredResolution
      : safeMinResolution
  const safeMaxPixels =
    Number.isFinite(maxTexturePixels) && maxTexturePixels > 0
      ? maxTexturePixels
      : DEFAULT_MAX_TEXTURE_PIXELS
  const safeMaxDimension =
    Number.isFinite(maxTextureDimension) && maxTextureDimension > 0
      ? maxTextureDimension
      : DEFAULT_MAX_TEXTURE_DIMENSION

  const bounds = calculateOutlineBounds(boardData)
  if (
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    return Math.max(safeMinResolution, safeDesiredResolution)
  }

  const maxDim = Math.max(bounds.width, bounds.height)
  const maxDimResolution = safeMaxDimension / maxDim
  const maxAreaResolution = Math.sqrt(
    safeMaxPixels / (bounds.width * bounds.height),
  )

  const safeResolution = Math.min(
    safeDesiredResolution,
    maxDimResolution,
    maxAreaResolution,
  )

  return Math.max(safeMinResolution, safeResolution)
}

/**
 * Normalizes hyphenated or underscored pin-header footprint aliases
 * (e.g. "pin-header", "pin-header4", "pin-header_4", "pin_header_4")
 * into the canonical "pinheader..." form expected by jscad-electronics.
 */
export function normalizeFootprintString(footprint: string): string {
  return footprint
    .trim()
    .replace(/^pin[-_]header[-_]?(\d+)/i, "pinheader$1")
    .replace(/^pin[-_]header(?=_|\b)/i, "pinheader")
}

import { useMemo } from "react"
import type { AnyCircuitElement } from "circuit-json"
import { resolveViewerBoard } from "../utils/panel-board"

const DEFAULT_PCB_THICKNESS = 1.2

export function usePcbThickness(
  circuitJson: AnyCircuitElement[] | null,
): number {
  return useMemo(() => {
    if (!circuitJson) return DEFAULT_PCB_THICKNESS
    try {
      return resolveViewerBoard(circuitJson)?.thickness ?? DEFAULT_PCB_THICKNESS
    } catch {
      return DEFAULT_PCB_THICKNESS
    }
  }, [circuitJson])
}

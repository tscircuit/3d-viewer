import type { Geom3 } from "@jscad/modeling/src/geometries/types"
import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import { BoardGeomBuilder } from "../BoardGeomBuilder"
import { createSimplifiedBoardGeom } from "../soup-to-3d"

export function buildBoardGeomsForStl({
  circuitJson,
  simplifiedBoard = false,
}: {
  circuitJson: AnyCircuitElement[]
  simplifiedBoard?: boolean
}): Geom3[] {
  const hasPanel = su(circuitJson).pcb_panel.list().length > 0
  const standaloneBoards = su(circuitJson)
    .pcb_board.list()
    .filter((board) => !board.pcb_panel_id)

  if (!hasPanel && standaloneBoards.length === 0) {
    return []
  }

  if (simplifiedBoard) {
    return createSimplifiedBoardGeom(circuitJson)
  }

  const builder = new BoardGeomBuilder(circuitJson, () => {})
  while (!builder.step(100)) {}
  return builder.getGeoms()
}

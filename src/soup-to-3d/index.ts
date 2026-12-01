import { colorize } from "@jscad/modeling/src/colors"
import type { Geom3 } from "@jscad/modeling/src/geometries/types"
import { cuboid } from "@jscad/modeling/src/primitives"
import type { AnyCircuitElement } from "circuit-json"
import { createBoardGeomWithOutline } from "../geoms/create-board-with-outline"
import { getBoardEdgeColor } from "../utils/get-board-edge-color"
import { resolveViewerBoard } from "../utils/panel-board"

/**
 * Creates a simplified board geometry (just the board shape, no components/holes).
 * Used for initial display while the detailed geometry is being built.
 */
export const createSimplifiedBoardGeom = (
  circuitJson: AnyCircuitElement[],
): Geom3[] => {
  const viewerBoard = resolveViewerBoard(circuitJson)
  if (!viewerBoard) {
    console.warn("No pcb_board or pcb_panel found for simplified geometry")
    return []
  }

  const pcbThickness = viewerBoard.thickness ?? 1.2
  const boardGeom =
    viewerBoard.outline && viewerBoard.outline.length > 0
      ? createBoardGeomWithOutline(
          { outline: viewerBoard.outline },
          pcbThickness,
        )
      : cuboid({
          size: [
            viewerBoard.width ?? 10,
            viewerBoard.height ?? 10,
            pcbThickness,
          ],
          center: [viewerBoard.center.x, viewerBoard.center.y, 0],
        })

  const boardEdgeColor = getBoardEdgeColor({
    material: viewerBoard.material ?? "fr4",
    solder_mask_color: viewerBoard.solder_mask_color,
  })

  return [
    colorize([boardEdgeColor.r, boardEdgeColor.g, boardEdgeColor.b], boardGeom),
  ]
}

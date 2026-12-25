import { colorize } from "@jscad/modeling/src/colors"
import type { Geom3 } from "@jscad/modeling/src/geometries/types"
import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement, PcbBoard, PcbPanel } from "circuit-json"
import { createBoardGeomWithCutouts } from "../geoms/create-board-with-outline"
import { getBoardEdgeColor } from "../utils/get-board-edge-color"

/**
 * Creates a simplified board geometry (board outline with 2D cutouts, no holes/components).
 * Used for initial display while the detailed geometry is being built.
 */
export const createSimplifiedBoardGeom = (
  circuitJson: AnyCircuitElement[],
): Geom3[] => {
  // Check for panel first
  const panels = circuitJson.filter(
    (e): e is PcbPanel => e.type === "pcb_panel",
  )
  const boards = su(circuitJson).pcb_board.list()

  let boardOrPanel: PcbBoard | PcbPanel | undefined
  let board: PcbBoard | undefined
  let pcbThickness = 1.2

  if (panels.length > 0) {
    // Use the panel as the board
    boardOrPanel = panels[0]!
    board = boards.find((b) => b.pcb_panel_id === boardOrPanel!.pcb_panel_id)
    pcbThickness = board?.thickness ?? 1.2
  } else {
    // Skip boards that are inside a panel - only render the panel outline
    const boardsNotInPanel = boards.filter(
      (b): b is PcbBoard => !b.pcb_panel_id,
    )
    boardOrPanel = boardsNotInPanel[0]
    if (!boardOrPanel) {
      console.warn("No pcb_board or pcb_panel found for simplified geometry")
      return []
    }
    board = boardOrPanel
    pcbThickness = boardOrPanel.thickness ?? 1.2
  }

  const cutouts = su(circuitJson).pcb_cutout.list()
  const { boardGeom } = createBoardGeomWithCutouts(
    {
      center: boardOrPanel.center,
      width: boardOrPanel.width,
      height: boardOrPanel.height,
      outline: "outline" in boardOrPanel ? boardOrPanel.outline : undefined,
    },
    pcbThickness,
    cutouts,
  )

  // Colorize and return the simplified board
  const boardEdgeColor = getBoardEdgeColor({
    material: board?.material ?? "fr4",
    solder_mask_color: board?.solder_mask_color,
  })

  return [
    colorize([boardEdgeColor.r, boardEdgeColor.g, boardEdgeColor.b], boardGeom),
  ]
}

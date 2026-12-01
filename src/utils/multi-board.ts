import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement, PcbBoard } from "circuit-json"
import { isBoardInPanel } from "./panel-board"

export { createMultiBoardEnvelope } from "./panel-board"

/**
 * Boards that are rendered on their own, i.e. not as part of a panel.
 */
export const getUnpanelizedBoards = (
  circuitJson: AnyCircuitElement[],
): PcbBoard[] => {
  const panels = su(circuitJson).pcb_panel.list()
  const boards = su(circuitJson).pcb_board.list()
  if (panels.length === 0) {
    return boards.filter((board) => !board.pcb_panel_id)
  }
  const panelId = panels[0]!.pcb_panel_id
  return boards.filter((board) => !isBoardInPanel({ board, panelId }))
}

import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement, PcbBoard, PcbPanel } from "circuit-json"
import { calculateOutlineBounds } from "./outline-bounds"

const CENTER_EPSILON = 1e-3

export function isBoardInPanel({
  board,
  panelId,
}: {
  board: PcbBoard
  panelId: string
}): boolean {
  return (
    board.pcb_panel_id === panelId ||
    (!board.pcb_panel_id &&
      "position_mode" in board &&
      board.position_mode === "relative_to_panel_anchor")
  )
}

export function getBoardsInPanel({
  boards,
  panelId,
}: {
  boards: PcbBoard[]
  panelId: string
}): PcbBoard[] {
  const matched = boards.filter((board) => isBoardInPanel({ board, panelId }))
  return matched.length > 0 ? matched : boards
}

export function getNormalizedPanelCenter({
  panel,
  boardsInPanel,
}: {
  panel: PcbPanel
  boardsInPanel: PcbBoard[]
}): { x: number; y: number } {
  const { width, height, center } = panel
  if (
    !width ||
    !height ||
    boardsInPanel.length === 0 ||
    Math.abs(Math.abs(center.x) - width / 2) > CENTER_EPSILON ||
    Math.abs(Math.abs(center.y) - height / 2) > CENTER_EPSILON
  ) {
    return center
  }

  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const board of boardsInPanel) {
    const bounds = calculateOutlineBounds(board)
    minX = Math.min(minX, bounds.minX)
    maxX = Math.max(maxX, bounds.maxX)
    minY = Math.min(minY, bounds.minY)
    maxY = Math.max(maxY, bounds.maxY)
  }

  const boardsCenterX = (minX + maxX) / 2
  const boardsCenterY = (minY + maxY) / 2

  if (
    Math.abs(boardsCenterX) <= CENTER_EPSILON &&
    Math.abs(boardsCenterY) <= CENTER_EPSILON
  ) {
    return { x: 0, y: 0 }
  }

  return center
}

export function createMultiBoardEnvelope(boards: PcbBoard[]): PcbBoard {
  const first = boards[0]!
  const bounds = boards.map((board) => calculateOutlineBounds(board))
  const minX = Math.min(...bounds.map((bound) => bound.minX))
  const maxX = Math.max(...bounds.map((bound) => bound.maxX))
  const minY = Math.min(...bounds.map((bound) => bound.minY))
  const maxY = Math.max(...bounds.map((bound) => bound.maxY))
  const { outline: _outline, ...firstWithoutOutline } = first
  return {
    ...firstWithoutOutline,
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    width: maxX - minX,
    height: maxY - minY,
  }
}

export function resolveViewerBoard(
  circuitJson: AnyCircuitElement[],
): PcbBoard | null {
  const panels = su(circuitJson).pcb_panel.list()
  const boards = su(circuitJson).pcb_board.list()

  if (panels.length > 0) {
    const panel = panels[0]!
    const boardsInPanel = getBoardsInPanel({
      boards,
      panelId: panel.pcb_panel_id,
    })
    const firstBoard = boardsInPanel[0]
    const center = getNormalizedPanelCenter({ panel, boardsInPanel })

    return {
      ...(firstBoard ?? {
        type: "pcb_board",
        pcb_board_id: panel.pcb_panel_id,
        width: panel.width,
        height: panel.height,
        center,
        thickness: panel.thickness ?? 1.4,
        num_layers: 2,
        material: "fr4",
      }),
      type: "pcb_board",
      pcb_board_id: panel.pcb_panel_id,
      center,
      width: panel.width,
      height: panel.height,
      outline: undefined,
      thickness: firstBoard?.thickness ?? panel.thickness ?? 1.4,
      material: firstBoard?.material ?? "fr4",
      num_layers: firstBoard?.num_layers ?? 2,
      solder_mask_color: firstBoard?.solder_mask_color,
    }
  }

  const boardsNotInPanel = boards.filter((board) => !board.pcb_panel_id)
  if (boardsNotInPanel.length > 1) {
    return createMultiBoardEnvelope(boardsNotInPanel)
  }
  return boardsNotInPanel[0] ?? null
}

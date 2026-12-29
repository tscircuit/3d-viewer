import { expect, test } from "bun:test"
import type { CadComponent } from "circuit-json"
import { addFauxBoardIfNeeded } from "../src/utils/preprocess-circuit-json"

const createCadComponent = (z: number): CadComponent => ({
  type: "cad_component",
  cad_component_id: "cad-1",
  pcb_component_id: "pcb-1",
  source_component_id: "source-1",
  position: { x: 0, y: 0, z },
  anchor_alignment: "center",
  model_object_fit: "contain_within_bounds",
})

test("adds faux board and defaults cad component z to half board thickness", () => {
  const result = addFauxBoardIfNeeded([createCadComponent(0)])

  const updatedComponent = result.find(
    (element) => element.type === "cad_component",
  ) as CadComponent

  const board = result.find((element) => element.type === "pcb_board")!
  expect(updatedComponent.position?.z).toBeCloseTo(board.thickness / 2)
  expect(
    result.some(
      (element) =>
        element.type === "pcb_board" && element.pcb_board_id === "faux-board",
    ),
  ).toBeTrue()
})

test("respects existing cad component z offsets when adding faux board", () => {
  const result = addFauxBoardIfNeeded([createCadComponent(1)])

  const updatedComponent = result.find(
    (element) => element.type === "cad_component",
  ) as CadComponent

  const board = result.find((element) => element.type === "pcb_board")!
  expect(updatedComponent.position?.z).toBeCloseTo(1 + board.thickness / 2)
})

test("places bottom-layer cad components with explicit rotation on bottom of faux board", () => {
  const bottomCadComponent: CadComponent = {
    ...createCadComponent(-2),
    layer: "bottom",
    rotation: { x: 0, y: 180, z: 180 },
  }
  const result = addFauxBoardIfNeeded([bottomCadComponent])

  const updatedComponent = result.find(
    (element) => element.type === "cad_component",
  ) as CadComponent

  const board = result.find((element) => element.type === "pcb_board")!
  expect(updatedComponent.position?.z).toBeCloseTo(-2 - board.thickness / 2)
})

test("infers bottom layer from pcb_component when placing module cad components on faux board", () => {
  const result = addFauxBoardIfNeeded([
    {
      type: "pcb_component",
      pcb_component_id: "pcb-1",
      source_component_id: "source-1",
      center: { x: 0, y: 0 },
      layer: "bottom",
      rotation: 0,
      width: 2,
      height: 2,
      obstructs_within_bounds: true,
    },
    {
      ...createCadComponent(-1.5),
      rotation: { x: 0, y: 180, z: 180 },
    },
  ])

  const updatedComponent = result.find(
    (element) => element.type === "cad_component",
  ) as CadComponent

  const board = result.find((element) => element.type === "pcb_board")!
  expect(updatedComponent.position?.z).toBeCloseTo(-1.5 - board.thickness / 2)
})

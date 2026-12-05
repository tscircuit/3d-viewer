import { expect, test } from "bun:test"
import { measureVolume } from "@jscad/modeling/src/measurements"
import type { AnyCircuitElement } from "circuit-json"
import { BoardGeomBuilder } from "../src/BoardGeomBuilder"
import { createSimplifiedBoardGeom } from "../src/soup-to-3d"

function buildBoardGeoms(circuitJson: AnyCircuitElement[]) {
  let result: ReturnType<BoardGeomBuilder["getGeoms"]> = []
  let stepCount = 0
  const builder = new BoardGeomBuilder(circuitJson, (geoms) => {
    result = geoms
  })
  while (!builder.step(1)) {
    stepCount++
  }
  return { result, stepCount }
}

test("createSimplifiedBoardGeom immediately subtracts rect, rotated rect, circle, and polygon cutouts in 2D (#307)", () => {
  const thickness = 1.6
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "board_0",
      center: { x: 0, y: 0 },
      width: 50,
      height: 40,
      thickness,
      num_layers: 2,
      material: "fr4",
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cut_rect",
      shape: "rect",
      center: { x: -12, y: 8 },
      width: 6,
      height: 4,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cut_rot_rect",
      shape: "rect",
      center: { x: 12, y: 8 },
      width: 6,
      height: 4,
      rotation: 45,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cut_circle",
      shape: "circle",
      center: { x: -12, y: -8 },
      radius: 3,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cut_poly",
      shape: "polygon",
      points: [
        { x: 8, y: -12 },
        { x: 16, y: -12 },
        { x: 12, y: -4 },
      ],
    },
  ]

  const simplified = createSimplifiedBoardGeom(circuitJson)
  expect(simplified).toHaveLength(1)

  const rectArea = 6 * 4
  const rotRectArea = 6 * 4
  const circleArea = Math.PI * 3 * 3
  const triangleArea = 0.5 * 8 * 8
  const expectedVolume =
    (50 * 40 - rectArea - rotRectArea - circleArea - triangleArea) * thickness

  expect(Math.abs(measureVolume(simplified[0]!) - expectedVolume)).toBeLessThan(
    1.5,
  )

  const { result, stepCount } = buildBoardGeoms(circuitJson)
  expect(result).toHaveLength(1)
  expect(Math.abs(measureVolume(result[0]!) - expectedVolume)).toBeLessThan(1.5)
  // Cutouts were applied in 2D before extrusion, so step(1) skips per-cutout 3D steps.
  expect(stepCount).toBeLessThanOrEqual(5)
})

test("createSimplifiedBoardGeom and BoardGeomBuilder subtract cutouts on custom outline boards (#307)", () => {
  const thickness = 1.6
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "board_outline",
      center: { x: 0, y: 0 },
      thickness,
      num_layers: 2,
      material: "fr4",
      outline: [
        { x: -15, y: -10 },
        { x: 15, y: -10 },
        { x: 15, y: 10 },
        { x: -15, y: 10 },
      ],
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cut_outline_rect",
      shape: "rect",
      center: { x: 0, y: 0 },
      width: 10,
      height: 4,
    },
  ]

  const expectedVolume = (30 * 20 - 10 * 4) * thickness
  const simplified = createSimplifiedBoardGeom(circuitJson)
  expect(Math.abs(measureVolume(simplified[0]!) - expectedVolume)).toBeLessThan(
    1,
  )

  const { result } = buildBoardGeoms(circuitJson)
  expect(Math.abs(measureVolume(result[0]!) - expectedVolume)).toBeLessThan(1)
})

test("BoardGeomBuilder preserves cutouts alongside plated holes (#307)", () => {
  const thickness = 1.6
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "board_mixed",
      center: { x: 0, y: 0 },
      width: 40,
      height: 30,
      thickness,
      num_layers: 2,
      material: "fr4",
    },
    {
      type: "pcb_plated_hole",
      pcb_plated_hole_id: "ph_0",
      shape: "circle",
      x: -10,
      y: 8,
      outer_diameter: 1.6,
      hole_diameter: 0.9,
      layers: ["top", "bottom"],
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cut_mixed",
      shape: "rect",
      center: { x: 5, y: 0 },
      width: 8,
      height: 6,
      corner_radius: 0.5,
    },
  ]

  const { result } = buildBoardGeoms(circuitJson)
  expect(result).toHaveLength(2)
  const fullBoardVolume = 40 * 30 * thickness
  expect(measureVolume(result[0]!)).toBeLessThan(fullBoardVolume - 60)
})

import { expect, test } from "bun:test"
import { measurements } from "@jscad/modeling"
import type { AnyCircuitElement, PcbPlatedHole } from "circuit-json"
import ManifoldModule from "manifold-3d"
import type * as THREE from "three"
import { platedHole } from "../src/geoms/plated-hole"
import { processPlatedHolesForManifold } from "../src/utils/manifold/process-plated-holes"

const getThreeBounds = (geometry: THREE.BufferGeometry) => {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  return {
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
    minX: box.min.x,
    maxX: box.max.x,
    minY: box.min.y,
    maxY: box.max.y,
  }
}

const getJscadBounds = (geom: any) => {
  const [[minX, minY], [maxX, maxY]] = measurements.measureBoundingBox(geom)
  return {
    width: maxX - minX,
    height: maxY - minY,
    minX,
    maxX,
    minY,
    maxY,
  }
}

test("circular_hole_with_rect_pad honors rect_ccw_rotation in both JSCAD and Manifold", async () => {
  const ph: PcbPlatedHole = {
    type: "pcb_plated_hole",
    pcb_plated_hole_id: "ph_rect_rot90",
    shape: "circular_hole_with_rect_pad",
    hole_shape: "circle",
    pad_shape: "rect",
    x: 2,
    y: -1,
    hole_diameter: 0.8,
    rect_pad_width: 4,
    rect_pad_height: 1.5,
    hole_offset_x: 0,
    hole_offset_y: 0,
    rect_ccw_rotation: 90,
    layers: ["top", "bottom"],
  }

  const jscadBounds = getJscadBounds(platedHole(ph, { pcbThickness: 1.6 }))
  expect(jscadBounds.width).toBeCloseTo(1.5, 1)
  expect(jscadBounds.height).toBeCloseTo(4, 1)

  const manifold = await ManifoldModule()
  manifold.setup()
  const { Manifold, CrossSection } = manifold
  const cleanup: { delete(): void }[] = []
  try {
    const circuit: AnyCircuitElement[] = [ph]
    const result = processPlatedHolesForManifold(
      Manifold,
      CrossSection,
      circuit,
      1.6,
      cleanup,
    )
    expect(result.platedHoleCopperGeoms).toHaveLength(1)
    const manifoldBounds = getThreeBounds(
      result.platedHoleCopperGeoms[0]!.geometry,
    )
    expect(manifoldBounds.width).toBeCloseTo(1.5, 1)
    expect(manifoldBounds.height).toBeCloseTo(4, 1)
    result.platedHoleCopperGeoms[0]!.geometry.dispose()
  } finally {
    for (const item of cleanup) item.delete()
  }
})

test("circular_hole_with_rect_pad at 45 deg rotates pad around pad center in JSCAD and Manifold", async () => {
  const ph: PcbPlatedHole = {
    type: "pcb_plated_hole",
    pcb_plated_hole_id: "ph_rect_rot45",
    shape: "circular_hole_with_rect_pad",
    hole_shape: "circle",
    pad_shape: "rect",
    x: 0,
    y: 0,
    hole_diameter: 0.8,
    rect_pad_width: 4,
    rect_pad_height: 1.5,
    hole_offset_x: 0,
    hole_offset_y: 0,
    rect_ccw_rotation: 45,
    layers: ["top", "bottom"],
  }
  const expectedExtent = (4 + 1.5) * Math.SQRT1_2

  const jscadBounds = getJscadBounds(platedHole(ph, { pcbThickness: 1.6 }))
  expect(jscadBounds.width).toBeCloseTo(expectedExtent, 1)
  expect(jscadBounds.height).toBeCloseTo(expectedExtent, 1)

  const manifold = await ManifoldModule()
  manifold.setup()
  const { Manifold, CrossSection } = manifold
  const cleanup: { delete(): void }[] = []
  try {
    const result = processPlatedHolesForManifold(
      Manifold,
      CrossSection,
      [ph],
      1.6,
      cleanup,
    )
    const manifoldBounds = getThreeBounds(
      result.platedHoleCopperGeoms[0]!.geometry,
    )
    expect(manifoldBounds.width).toBeCloseTo(expectedExtent, 1)
    expect(manifoldBounds.height).toBeCloseTo(expectedExtent, 1)
    result.platedHoleCopperGeoms[0]!.geometry.dispose()
  } finally {
    for (const item of cleanup) item.delete()
  }
})

test("oval plated hole honors ccw_rotation in both JSCAD and Manifold", async () => {
  const ph: PcbPlatedHole = {
    type: "pcb_plated_hole",
    pcb_plated_hole_id: "ph_oval_rot90",
    shape: "oval",
    x: 1,
    y: 2,
    outer_width: 4,
    outer_height: 1.6,
    hole_width: 2.4,
    hole_height: 0.8,
    ccw_rotation: 90,
    layers: ["top", "bottom"],
  }

  const jscadBounds = getJscadBounds(platedHole(ph, { pcbThickness: 1.6 }))
  expect(jscadBounds.width).toBeCloseTo(1.6, 1)
  expect(jscadBounds.height).toBeCloseTo(4, 1)

  const manifold = await ManifoldModule()
  manifold.setup()
  const { Manifold, CrossSection } = manifold
  const cleanup: { delete(): void }[] = []
  try {
    const result = processPlatedHolesForManifold(
      Manifold,
      CrossSection,
      [ph],
      1.6,
      cleanup,
    )
    expect(result.platedHoleCopperGeoms).toHaveLength(1)
    const manifoldBounds = getThreeBounds(
      result.platedHoleCopperGeoms[0]!.geometry,
    )
    expect(manifoldBounds.width).toBeCloseTo(1.6, 1)
    expect(manifoldBounds.height).toBeCloseTo(4, 1)
    result.platedHoleCopperGeoms[0]!.geometry.dispose()
  } finally {
    for (const item of cleanup) item.delete()
  }
})

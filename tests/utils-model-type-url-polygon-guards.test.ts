import { describe, expect, test } from "bun:test"
import { createGeometryFromPolygons } from "../src/utils/create-geometry-from-polygons"
import { findModelObject } from "../src/utils/find-model-object"
import { getCadModelType } from "../src/utils/get-cad-model-type"
import { resolveModelUrl } from "../src/utils/resolve-model-url"

describe("getCadModelType", () => {
  test("ignores whitespace-only URL fields when determining CAD model type", () => {
    expect(
      getCadModelType({
        type: "cad_component",
        cad_component_id: "cad_1",
        pcb_component_id: "pcb_1",
        source_component_id: "src_1",
        position: { x: 0, y: 0, z: 0 },
        model_object_fit: "contain_within_bounds",
        anchor_alignment: "center",
        model_glb_url: "   ",
        model_step_url: "https://example.com/part.step",
      }),
    ).toBe("step")

    expect(
      getCadModelType({
        type: "cad_component",
        cad_component_id: "cad_2",
        pcb_component_id: "pcb_2",
        source_component_id: "src_2",
        position: { x: 0, y: 0, z: 0 },
        model_object_fit: "contain_within_bounds",
        anchor_alignment: "center",
        model_wrl_url: "  ",
        model_stl_url: "https://example.com/part.stl",
      }),
    ).toBe("stl")
  })
})

describe("resolveModelUrl", () => {
  test("returns undefined for whitespace-only URLs and trims valid URLs", () => {
    let called = false
    const resolver = (url: string) => {
      called = true
      return `/assets/${url}`
    }
    expect(resolveModelUrl("   ", resolver)).toBeUndefined()
    expect(called).toBe(false)
    expect(resolveModelUrl("  model.glb  ", resolver)).toBe("/assets/model.glb")
  })
})

describe("findModelObject", () => {
  test("handles missing userData and empty cad_component_id fallback to cad_cable_id", () => {
    const cableNode = {
      userData: { cad_component_id: "", cad_cable_id: "cable_1" },
    }
    const root: any = {
      traverse(cb: (obj: any) => void) {
        cb({ userData: undefined })
        cb(cableNode)
      },
    }
    expect(findModelObject(root, "cable_1")).toBe(cableNode as any)
    expect(findModelObject(root, "")).toBeUndefined()
  })
})

describe("createGeometryFromPolygons", () => {
  test("skips malformed polygons and preserves 3-component vertex stride for 4-element vertices", () => {
    const geometry = createGeometryFromPolygons([
      null,
      { vertices: [[0, 0, 0]] },
      {
        vertices: [
          [0, 0, 0, 1],
          [1, 0, 0, 1],
          [0, 1, 0, 1],
        ],
      },
    ])

    const position = geometry.getAttribute("position")
    expect(position.count).toBe(3)
    expect(position.array.length).toBe(9)
    expect(Array.from(position.array)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0])
  })
})

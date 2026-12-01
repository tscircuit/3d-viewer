import { expect, test } from "bun:test"
import { measureBoundingBox } from "@jscad/modeling/src/measurements"
import { type Canvas, createCanvas } from "@napi-rs/canvas"
import type { Geom3 } from "@jscad/modeling/src/geometries/types"
import { su } from "@tscircuit/circuit-json-util"
import { JSDOM } from "jsdom"
import { Circuit } from "tscircuit"
import { BoardGeomBuilder } from "../src/BoardGeomBuilder"
import { convertCircuitJsonTo3dSvg } from "../src/convert-circuit-json-to-3d-svg"
import { createSoldermaskTextureForLayer } from "../src/textures/create-soldermask-texture-for-layer"
import { applyJsdomShim } from "../src/utils/jsdom-shim"
import { getUnpanelizedBoards } from "../src/utils/multi-board"
import {
  getNormalizedPanelCenter,
  resolveViewerBoard,
} from "../src/utils/panel-board"

test("resolves pcb_panel bounds, child board properties, cutouts, and 3D SVG snapshot", async () => {
  const circuit = new Circuit()
  circuit.add(
    <panel
      width="52mm"
      height="26mm"
      layoutMode="grid"
      panelizationMethod="tab-routing"
      mouseBites
    >
      <board width="18mm" height="14mm" solderMaskColor="blue">
        <resistor name="R1" resistance="1k" footprint="0805" pcbX={-4} />
        <capacitor
          name="C1"
          capacitance="100nF"
          footprint="0805"
          pcbX={4}
          layer="bottom"
        />
      </board>
      <board width="18mm" height="14mm" solderMaskColor="blue">
        <resistor name="R2" resistance="1k" footprint="0805" pcbX={-4} />
        <capacitor name="C2" capacitance="100nF" footprint="0805" pcbX={4} />
      </board>
    </panel>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()

  const viewerBoard = resolveViewerBoard(circuitJson)
  expect(viewerBoard).not.toBeNull()
  expect(viewerBoard?.width).toBe(52)
  expect(viewerBoard?.height).toBe(26)
  expect(viewerBoard?.center).toEqual({ x: 0, y: 0 })
  expect(viewerBoard?.thickness).toBe(1.4)
  expect(viewerBoard?.solder_mask_color).toBe("blue")
  expect(getUnpanelizedBoards(circuitJson)).toEqual([])

  let geoms: Geom3[] = []
  const builder = new BoardGeomBuilder(circuitJson, (built) => {
    geoms = built
  })
  while (!builder.step(100)) {}

  const panelMesh = geoms[0]!
  const bounds = measureBoundingBox(panelMesh)
  expect(bounds[0][0]).toBeCloseTo(-26, 2)
  expect(bounds[1][0]).toBeCloseTo(26, 2)
  expect(bounds[0][1]).toBeCloseTo(-13, 2)
  expect(bounds[1][1]).toBeCloseTo(13, 2)
  expect(bounds[1][2] - bounds[0][2]).toBeCloseTo(1.4, 2)
  expect(panelMesh.color?.[2] ?? 0).toBeGreaterThan(panelMesh.color?.[1] ?? 0)

  const normalizedCornerCenter = getNormalizedPanelCenter({
    panel: {
      type: "pcb_panel",
      pcb_panel_id: "pcb_panel_0",
      width: 52,
      height: 26,
      thickness: 1.6,
      center: { x: 26, y: 13 },
      covered_with_solder_mask: true,
    },
    boardsInPanel: su(circuitJson).pcb_board.list(),
  })
  expect(normalizedCornerCenter).toEqual({ x: 0, y: 0 })

  const dom = new JSDOM()
  applyJsdomShim(dom)
  const svgString = await convertCircuitJsonTo3dSvg(circuitJson, {
    width: 800,
    height: 600,
    backgroundColor: "#ffffff",
    padding: 20,
    zoom: 5,
    viewAngle: "top",
    camera: {
      position: { x: 0, y: 0, z: 100 },
      lookAt: { x: 0, y: 0, z: 0 },
    },
  })

  expect(svgString).toMatchSvgSnapshot(import.meta.path)
})

test("honors noSolderMask on pcb_panel rails while keeping child board soldermask", async () => {
  const circuit = new Circuit()
  circuit.add(
    <panel
      width="50mm"
      height="26mm"
      layoutMode="grid"
      panelizationMethod="none"
      noSolderMask
    >
      <board width="16mm" height="12mm" solderMaskColor="blue">
        <resistor name="R1" resistance="1k" footprint="0805" />
      </board>
      <board width="16mm" height="12mm" solderMaskColor="blue">
        <capacitor name="C1" capacitance="100nF" footprint="0805" />
      </board>
    </panel>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  const viewerBoard = resolveViewerBoard(circuitJson)!

  const createdCanvases: Canvas[] = []
  const previousDocument = globalThis.document
  Object.assign(globalThis, {
    document: {
      createElement: () => {
        const canvas = createCanvas(1, 1)
        createdCanvases.push(canvas)
        return canvas
      },
    },
  })

  try {
    const texture = createSoldermaskTextureForLayer({
      layer: "top",
      circuitJson,
      boardData: viewerBoard,
      traceTextureResolution: 10,
    })
    expect(texture).not.toBeNull()
    const targetCanvas = createdCanvases[0]!
    const ctx = targetCanvas.getContext("2d")
    const railAlpha = ctx.getImageData(2, 2, 1, 1).data[3] ?? 0
    const leftBoardAlpha = ctx.getImageData(160, 100, 1, 1).data[3] ?? 0
    const rightBoardAlpha = ctx.getImageData(340, 100, 1, 1).data[3] ?? 0
    expect(railAlpha).toBe(0)
    expect(leftBoardAlpha).toBeGreaterThan(0)
    expect(rightBoardAlpha).toBeGreaterThan(0)
  } finally {
    Object.assign(globalThis, { document: previousDocument })
  }
})

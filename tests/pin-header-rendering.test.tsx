import { expect, test } from "bun:test"
import type { AnyCircuitElement, CadComponent } from "circuit-json"
import { JSDOM } from "jsdom"
import { act } from "react"
import { createRoot } from "react-dom/client"
import * as THREE from "three"
import { AnyCadComponent } from "../src/AnyCadComponent"
import { LayerVisibilityProvider } from "../src/contexts/LayerVisibilityContext"
import { convertCircuitJsonTo3dSvg } from "../src/convert-circuit-json-to-3d-svg"
import { HoverContext } from "../src/react-three/HoverContext"
import {
  ThreeContext,
  type ThreeContextState,
} from "../src/react-three/ThreeContext"
import { JscadModel } from "../src/three-components/JscadModel"
import { applyJsdomShim } from "../src/utils/jsdom-shim"
import { normalizeFootprintString } from "../src/utils/normalize-footprint-string"

const hoverStub = { addHoverable: () => {}, removeHoverable: () => {} }
const noop = () => {}

async function withThreeScene(
  run: (scene: {
    root: ReturnType<typeof createRoot>
    rootObject: THREE.Object3D
    context: ThreeContextState
  }) => Promise<void>,
) {
  const dom = new JSDOM('<div id="root"></div>')
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  const root = createRoot(document.getElementById("root")!)
  const rootObject = new THREE.Object3D()
  const context: ThreeContextState = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: {} as THREE.WebGLRenderer,
    rootObject,
    addFrameListener: noop,
    removeFrameListener: noop,
  }
  try {
    await run({ root, rootObject, context })
  } finally {
    await act(async () => root.unmount())
    Object.assign(globalThis, {
      window: previousWindow,
      document: previousDocument,
      IS_REACT_ACT_ENVIRONMENT: false,
    })
    dom.window.close()
  }
}

function collectMeshes(root: THREE.Object3D) {
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] =
    []
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      meshes.push(object as any)
    }
  })
  return meshes
}

test("normalizeFootprintString normalizes pin-header and pin_header footprint aliases", () => {
  expect(normalizeFootprintString("pin-header")).toBe("pinheader")
  expect(normalizeFootprintString("pin_header")).toBe("pinheader")
  expect(normalizeFootprintString("pin-header4")).toBe("pinheader4")
  expect(normalizeFootprintString("pin-header_4")).toBe("pinheader4")
  expect(normalizeFootprintString("pin-header-4")).toBe("pinheader4")
  expect(normalizeFootprintString("pin_header_4")).toBe("pinheader4")
  expect(normalizeFootprintString("pin-header_4_p2.54mm")).toBe(
    "pinheader4_p2.54mm",
  )
  expect(normalizeFootprintString("pin-header_female")).toBe("pinheader_female")
  expect(normalizeFootprintString("pinrow4")).toBe("pinrow4")
  expect(normalizeFootprintString("soic8")).toBe("soic8")
})

test("AnyCadComponent renders pin-header footprint aliases without throwing", async () => {
  const pinHeaderCad: CadComponent = {
    type: "cad_component",
    cad_component_id: "cad_pinheader_4",
    pcb_component_id: "pcb_pinheader_4",
    source_component_id: "source_pinheader_4",
    anchor_alignment: "center",
    model_object_fit: "contain_within_bounds",
    position: { x: -4, y: 0, z: 0.8 },
    rotation: { x: 0, y: 0, z: 0 },
    footprinter_string: "pin-header_4",
  }

  await withThreeScene(async ({ root, rootObject, context }) => {
    await act(async () =>
      root.render(
        <ThreeContext.Provider value={context}>
          <HoverContext.Provider value={hoverStub}>
            <LayerVisibilityProvider>
              <AnyCadComponent
                cad_component={pinHeaderCad}
                circuitJson={[pinHeaderCad]}
              />
            </LayerVisibilityProvider>
          </HoverContext.Provider>
        </ThreeContext.Provider>,
      ),
    )

    const meshes = collectMeshes(rootObject)
    expect(meshes).toHaveLength(12)
  })
})

test("JscadModel renders multi-operation JSCAD pin-header plans and disposes all meshes", async () => {
  const multiPartPinHeaderPlan = [
    {
      type: "colorize" as const,
      color: [0.15, 0.15, 0.15] as [number, number, number],
      shape: {
        type: "cuboid" as const,
        size: [2.54, 10.16, 2.54] as [number, number, number],
        center: [0, 0, 1.27] as [number, number, number],
      },
    },
    {
      type: "colorize" as const,
      color: [0.85, 0.7, 0.2] as [number, number, number],
      shape: {
        type: "cuboid" as const,
        size: [0.64, 0.64, 6] as [number, number, number],
        center: [0, -1.27, 2] as [number, number, number],
      },
    },
    {
      type: "colorize" as const,
      color: [0.85, 0.7, 0.2] as [number, number, number],
      shape: {
        type: "cuboid" as const,
        size: [0.64, 0.64, 6] as [number, number, number],
        center: [0, 1.27, 2] as [number, number, number],
      },
    },
  ]

  await withThreeScene(async ({ root, rootObject, context }) => {
    const render = (props: { isHovered: boolean; isTranslucent: boolean }) =>
      act(async () =>
        root.render(
          <ThreeContext.Provider value={context}>
            <HoverContext.Provider value={hoverStub}>
              <JscadModel
                jscadPlan={multiPartPinHeaderPlan}
                isHovered={props.isHovered}
                isTranslucent={props.isTranslucent}
                onHover={noop}
                onUnhover={noop}
              />
            </HoverContext.Provider>
          </ThreeContext.Provider>,
        ),
      )

    await render({ isHovered: false, isTranslucent: false })
    const meshes = collectMeshes(rootObject)
    expect(meshes).toHaveLength(3)

    const housingColorAttr = meshes[0]!.geometry.getAttribute("color")
    const pinColorAttr = meshes[1]!.geometry.getAttribute("color")
    expect(housingColorAttr.getX(0)).toBeCloseTo(0.15)
    expect(pinColorAttr.getX(0)).toBeCloseTo(0.85)
    expect(pinColorAttr.getY(0)).toBeCloseTo(0.7)

    await render({ isHovered: true, isTranslucent: true })
    for (const mesh of meshes) {
      expect(mesh.material.transparent).toBe(true)
      expect(mesh.material.opacity).toBe(0.5)
      expect(mesh.material.emissiveIntensity).toBe(0.2)
    }

    let geometriesDisposed = 0
    let materialsDisposed = 0
    for (const mesh of meshes) {
      mesh.geometry.addEventListener("dispose", () => geometriesDisposed++)
      mesh.material.addEventListener("dispose", () => materialsDisposed++)
    }

    await act(async () => root.render(null))
    expect(rootObject.children).toHaveLength(0)
    expect(geometriesDisposed).toBe(3)
    expect(materialsDisposed).toBe(3)
  })
})

test("convertCircuitJsonTo3dSvg renders pin-header footprints and multi-operation JSCAD models", async () => {
  const dom = new JSDOM()
  applyJsdomShim(dom)

  const boardOnly: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "pcb_board_0",
      center: { x: 0, y: 0 },
      width: 24,
      height: 16,
      thickness: 1.6,
      num_layers: 2,
      material: "fr4",
    },
  ]

  const circuitWithPinHeaders: AnyCircuitElement[] = [
    ...boardOnly,
    {
      type: "cad_component",
      cad_component_id: "cad_component_0",
      pcb_component_id: "pcb_component_0",
      source_component_id: "source_component_0",
      anchor_alignment: "center",
      model_object_fit: "contain_within_bounds",
      position: { x: -4, y: 0, z: 0.8 },
      rotation: { x: 0, y: 0, z: 0 },
      footprinter_string: "pin-header_4",
    },
    {
      type: "cad_component",
      cad_component_id: "cad_component_1",
      pcb_component_id: "pcb_component_1",
      source_component_id: "source_component_1",
      anchor_alignment: "center",
      model_object_fit: "contain_within_bounds",
      position: { x: 4, y: 0, z: 0.8 },
      rotation: { x: 0, y: 0, z: 0 },
      model_jscad: [
        {
          type: "colorize",
          color: [0.15, 0.15, 0.15] as [number, number, number],
          shape: {
            type: "cuboid",
            size: [2.54, 5.08, 2.54],
            center: [0, 0, 1.27],
          },
        },
        {
          type: "colorize",
          color: [0.85, 0.7, 0.2] as [number, number, number],
          shape: {
            type: "cuboid",
            size: [0.64, 0.64, 6],
            center: [0, -1.27, 2],
          },
        },
        {
          type: "colorize",
          color: [0.85, 0.7, 0.2] as [number, number, number],
          shape: {
            type: "cuboid",
            size: [0.64, 0.64, 6],
            center: [0, 1.27, 2],
          },
        },
      ] as any,
    },
  ]

  const cameraOptions = {
    width: 800,
    height: 600,
    zoom: 3.2,
    viewAngle: "isometric" as const,
    camera: {
      position: { x: 35, y: -45, z: 35 },
      lookAt: { x: 0, y: 0, z: 1 },
    },
  }

  const baselineSvg = await convertCircuitJsonTo3dSvg(boardOnly, cameraOptions)
  const populatedSvg = await convertCircuitJsonTo3dSvg(
    circuitWithPinHeaders,
    cameraOptions,
  )

  const baselinePathCount = (baselineSvg.match(/<path /g) ?? []).length
  const populatedPathCount = (populatedSvg.match(/<path /g) ?? []).length
  expect(populatedPathCount).toBeGreaterThan(baselinePathCount + 20)
})

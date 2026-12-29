import { afterEach, beforeEach, expect, test } from "bun:test"
import type { AnyCircuitElement, CadComponent } from "circuit-json"
import { JSDOM } from "jsdom"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import * as THREE from "three"
import { AnyCadComponent } from "../src/AnyCadComponent"
import { LayerVisibilityProvider } from "../src/contexts/LayerVisibilityContext"
import { HoverContext } from "../src/react-three/HoverContext"
import {
  ThreeContext,
  type ThreeContextState,
} from "../src/react-three/ThreeContext"
import { addFauxBoardIfNeeded } from "../src/utils/preprocess-circuit-json"

let dom: JSDOM
let reactRoot: Root
let sceneRoot: THREE.Object3D
let previousWindow: typeof globalThis.window
let previousDocument: typeof globalThis.document

beforeEach(() => {
  dom = new JSDOM('<div id="root"></div>')
  previousWindow = globalThis.window
  previousDocument = globalThis.document
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  reactRoot = createRoot(document.getElementById("root")!)
  sceneRoot = new THREE.Object3D()
})

afterEach(async () => {
  await act(async () => reactRoot.unmount())
  Object.assign(globalThis, {
    window: previousWindow,
    document: previousDocument,
    IS_REACT_ACT_ENVIRONMENT: false,
  })
  dom.window.close()
})

const renderScene = async (circuitJson: AnyCircuitElement[]) => {
  const processed = addFauxBoardIfNeeded(circuitJson)
  const cadComponents = processed.filter(
    (element): element is CadComponent => element.type === "cad_component",
  )
  const context: ThreeContextState = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: {} as THREE.WebGLRenderer,
    rootObject: sceneRoot,
    addFrameListener: () => {},
    removeFrameListener: () => {},
  }

  await act(async () => {
    reactRoot.render(
      <ThreeContext.Provider value={context}>
        <HoverContext.Provider
          value={{ addHoverable: () => {}, removeHoverable: () => {} }}
        >
          <LayerVisibilityProvider>
            {cadComponents.map((cadComponent) => (
              <AnyCadComponent
                key={cadComponent.cad_component_id}
                cad_component={cadComponent}
                circuitJson={processed}
              />
            ))}
          </LayerVisibilityProvider>
        </HoverContext.Provider>
      </ThreeContext.Provider>,
    )
  })

  sceneRoot.updateMatrixWorld(true)
}

test("shifts footprinter component world z with position.z, z_offset_from_surface, and model_origin_position.z", async () => {
  const baseCad: CadComponent = {
    type: "cad_component",
    cad_component_id: "cad_soic",
    pcb_component_id: "pcb_soic",
    source_component_id: "src_soic",
    footprinter_string: "soic8",
    position: { x: 0, y: 0, z: 0.7 },
    rotation: { x: 0, y: 0, z: 0 },
    anchor_alignment: "center",
    model_object_fit: "contain_within_bounds",
  }
  const board: AnyCircuitElement = {
    type: "pcb_board",
    pcb_board_id: "board_0",
    center: { x: 0, y: 0 },
    width: 20,
    height: 20,
    thickness: 1.4,
    num_layers: 2,
    material: "fr4",
  }
  const pcbComp: AnyCircuitElement = {
    type: "pcb_component",
    pcb_component_id: "pcb_soic",
    source_component_id: "src_soic",
    center: { x: 0, y: 0 },
    layer: "top",
    rotation: 0,
    width: 5,
    height: 5,
    obstructs_within_bounds: true,
  }

  await renderScene([board, pcbComp, baseCad])
  const baselineBox = new THREE.Box3().setFromObject(sceneRoot)
  const baselineCenterZ = baselineBox.getCenter(new THREE.Vector3()).z

  sceneRoot = new THREE.Object3D()
  const elevatedCad = {
    ...baseCad,
    position: { x: 0, y: 0, z: 2.7 },
    z_offset_from_surface: 1.5,
    model_origin_position: { x: 0, y: 0, z: -1 },
  } as CadComponent

  await renderScene([board, pcbComp, elevatedCad])
  const elevatedBox = new THREE.Box3().setFromObject(sceneRoot)
  const elevatedCenterZ = elevatedBox.getCenter(new THREE.Vector3()).z

  // +2.0 from position.z (2.7 vs 0.7) + 1.5 from z_offset_from_surface + 1.0 from -model_origin_position.z = +4.5
  expect(elevatedCenterZ - baselineCenterZ).toBeCloseTo(4.5, 4)
})

test("positions standalone module CAD models at custom z offsets on both top and bottom of faux board", async () => {
  const topModuleCad: CadComponent = {
    type: "cad_component",
    cad_component_id: "cad_module_top",
    pcb_component_id: "pcb_module_top",
    source_component_id: "src_module_top",
    position: { x: -5, y: 0, z: 3 },
    rotation: { x: 0, y: 0, z: 0 },
    model_jscad: { type: "cube", size: 2 } as any,
    anchor_alignment: "center",
    model_object_fit: "contain_within_bounds",
  }
  const bottomModuleCad: CadComponent = {
    type: "cad_component",
    cad_component_id: "cad_module_bottom",
    pcb_component_id: "pcb_module_bottom",
    source_component_id: "src_module_bottom",
    layer: "bottom",
    // Custom positive z offset that moves a bottom-mounted module above z = 0 (+2.5 - 0.7 = +1.8)
    position: { x: 5, y: 0, z: 2.5 },
    rotation: { x: 0, y: 180, z: 180 },
    model_jscad: { type: "cube", size: 2 } as any,
    anchor_alignment: "center",
    model_object_fit: "contain_within_bounds",
  }

  await renderScene([
    {
      type: "pcb_component",
      pcb_component_id: "pcb_module_top",
      source_component_id: "src_module_top",
      center: { x: -5, y: 0 },
      layer: "top",
      rotation: 0,
      width: 2,
      height: 2,
      obstructs_within_bounds: true,
    },
    {
      type: "pcb_component",
      pcb_component_id: "pcb_module_bottom",
      source_component_id: "src_module_bottom",
      center: { x: 5, y: 0 },
      layer: "bottom",
      rotation: 0,
      width: 2,
      height: 2,
      obstructs_within_bounds: true,
    },
    topModuleCad,
    bottomModuleCad,
  ])

  const meshes: THREE.Mesh[] = []
  sceneRoot.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      meshes.push(object)
    }
  })

  expect(meshes).toHaveLength(2)
  const worldCenters = meshes.map((mesh) =>
    new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3()),
  )
  const topCenter = worldCenters.find((center) => center.x < 0)!
  const bottomCenter = worldCenters.find((center) => center.x > 0)!

  // Faux board thickness is 1.4mm (half = 0.7mm)
  expect(topCenter.z).toBeCloseTo(3 + 0.7, 4)
  expect(bottomCenter.z).toBeCloseTo(2.5 - 0.7, 4)
})

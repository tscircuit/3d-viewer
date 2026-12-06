import { expect, test } from "bun:test"
import { createCanvas } from "@napi-rs/canvas"
import type { AnyCircuitElement } from "circuit-json"
import { cad_component, pcb_component } from "circuit-json"
import { JSDOM } from "jsdom"
import { act, createRef } from "react"
import { createRoot } from "react-dom/client"
import * as THREE from "three"
import {
  LayerVisibilityProvider,
  Pcb3D,
  ThreeContext,
  type ThreeContextState,
  useLayerVisibility,
} from "../src/index"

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
  const createElement = dom.window.document.createElement.bind(
    dom.window.document,
  )
  dom.window.document.createElement = ((tag: string, options: any) =>
    tag === "canvas" ? createCanvas(1, 1) : createElement(tag, options)) as any
  const root = createRoot(document.getElementById("root")!)
  const rootObject = new THREE.Object3D()
  const context: ThreeContextState = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: {} as THREE.WebGLRenderer,
    rootObject,
    addFrameListener: () => {},
    removeFrameListener: () => {},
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

const sampleCircuitJson: AnyCircuitElement[] = [
  {
    type: "pcb_board",
    pcb_board_id: "board_0",
    center: { x: 0, y: 0 },
    width: 10,
    height: 8,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  },
  pcb_component.parse({
    type: "pcb_component",
    pcb_component_id: "pcb_comp_0",
    source_component_id: "src_comp_0",
    center: { x: 0, y: 0 },
    width: 4,
    height: 3,
    layer: "top",
    rotation: 0,
  }),
  cad_component.parse({
    type: "cad_component",
    cad_component_id: "cad_comp_0",
    pcb_component_id: "pcb_comp_0",
    source_component_id: "src_comp_0",
    position: { x: 0, y: 0, z: 0.8 },
    model_jscad: {
      type: "cuboid",
      size: [4, 3, 2],
    },
  }),
]

test("Pcb3D is exported from the package entry point and mounts standalone inside ThreeContext", async () => {
  expect(Pcb3D).toBeDefined()

  await withThreeScene(async ({ root, rootObject, context }) => {
    const pcbRef = createRef<THREE.Group>()
    await act(async () =>
      root.render(
        <ThreeContext.Provider value={context}>
          <Pcb3D
            ref={pcbRef}
            circuitJson={sampleCircuitJson}
            position={[1, 2, 3]}
            rotation={[0, 0, Math.PI / 2]}
          />
        </ThreeContext.Provider>,
      ),
    )

    expect(pcbRef.current).toBeInstanceOf(THREE.Group)
    expect(pcbRef.current?.name).toBe("pcb-3d")
    expect(rootObject.children).toContain(pcbRef.current)
    expect(pcbRef.current?.position.toArray()).toEqual([1, 2, 3])
    expect(pcbRef.current?.rotation.z).toBeCloseTo(Math.PI / 2)

    const boardGroup = pcbRef.current?.getObjectByName("board")
    expect(boardGroup).toBeDefined()
    expect(boardGroup?.userData.pcb_board_id).toBe("board_0")

    let hasCadComponent = false
    pcbRef.current?.traverse((obj) => {
      if (obj.userData?.cad_component_id === "cad_comp_0") {
        hasCadComponent = true
      }
    })
    expect(hasCadComponent).toBe(true)

    await act(async () => root.render(null))
    expect(rootObject.children).toHaveLength(0)
  })
})

function CaptureControls({
  onControls,
}: {
  onControls: (controls: ReturnType<typeof useLayerVisibility>) => void
}) {
  onControls(useLayerVisibility())
  return null
}

test("Pcb3D inherits an ancestor LayerVisibilityProvider when present", async () => {
  expect(Pcb3D).toBeDefined()

  await withThreeScene(async ({ root, rootObject, context }) => {
    let controls: ReturnType<typeof useLayerVisibility> | undefined

    await act(async () =>
      root.render(
        <ThreeContext.Provider value={context}>
          <LayerVisibilityProvider>
            <CaptureControls
              onControls={(current) => {
                controls = current
              }}
            />
            <Pcb3D circuitJson={sampleCircuitJson} />
          </LayerVisibilityProvider>
        </ThreeContext.Provider>,
      ),
    )

    const findCad = () => {
      let found = false
      rootObject.traverse((obj) => {
        if (obj.userData?.cad_component_id === "cad_comp_0") found = true
      })
      return found
    }

    expect(findCad()).toBe(true)
    await act(async () => controls!.setLayerVisibility("smtModels", false))
    expect(findCad()).toBe(false)
    await act(async () => controls!.setLayerVisibility("smtModels", true))
    expect(findCad()).toBe(true)
  })
})

test("Pcb3D respects objectVisibility for hiding board and CAD components", async () => {
  expect(Pcb3D).toBeDefined()

  await withThreeScene(async ({ root, rootObject, context }) => {
    await act(async () =>
      root.render(
        <ThreeContext.Provider value={context}>
          <Pcb3D
            circuitJson={sampleCircuitJson}
            objectVisibility={{ hiddenIds: new Set(["board_0", "cad_comp_0"]) }}
          />
        </ThreeContext.Provider>,
      ),
    )

    const boardGroup = rootObject.getObjectByName("board")
    expect(boardGroup?.visible).toBe(false)

    let hasCad = false
    rootObject.traverse((obj) => {
      if (obj.userData?.cad_component_id === "cad_comp_0") hasCad = true
    })
    expect(hasCad).toBe(false)
  })
})

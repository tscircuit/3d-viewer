import { expect, spyOn, test } from "bun:test"
import { createCanvas } from "@napi-rs/canvas"
import type { AnyCircuitElement } from "circuit-json"
import { cad_component, pcb_component } from "circuit-json"
import { JSDOM } from "jsdom"
import { act, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import * as THREE from "three"
import { AnyCadComponent } from "../src/AnyCadComponent"
import {
  LayerVisibilityProvider,
  useLayerVisibility,
} from "../src/contexts/LayerVisibilityContext"
import { useManifoldBoardBuilder } from "../src/hooks/useManifoldBoardBuilder"
import { HoverContext } from "../src/react-three/HoverContext"
import {
  ThreeContext,
  type ThreeContextState,
} from "../src/react-three/ThreeContext"
import { JscadBoardTextures } from "../src/three-components/JscadBoardTextures"
import { JscadModel } from "../src/three-components/JscadModel"
import type { JscadOperation } from "jscad-planner"
import * as textureModule from "../src/textures/create-combined-board-textures"

async function withScene(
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

const plan = {
  type: "cuboid" as const,
  size: [10, 8, 4] as [number, number, number],
}
const hover = { addHoverable: () => {}, removeHoverable: () => {} }
const noop = () => {}

test("JSCAD root collections retain colors through hover, transparency and color overrides", async () => {
  const roots: JscadOperation[] = [
    { type: "colorize", color: [1, 0, 0, 1], shape: { type: "cube", size: 2 } },
    {
      type: "translate",
      vector: [3, 0, 0],
      shape: {
        type: "colorize",
        color: [0, 0, 1, 1],
        shape: { type: "cube", size: 2 },
      },
    },
  ]
  let disposeGeometry: ReturnType<typeof spyOn> | undefined
  let disposeMaterial: ReturnType<typeof spyOn> | undefined
  try {
    await withScene(async ({ root, rootObject, context }) => {
      const render = (
        color?: string,
        isTranslucent = false,
        isHovered = false,
      ) =>
        act(async () =>
          root.render(
            <ThreeContext.Provider value={context}>
              <HoverContext.Provider value={hover}>
                <JscadModel
                  jscadPlan={roots}
                  color={color}
                  isTranslucent={isTranslucent}
                  isHovered={isHovered}
                  onHover={noop}
                  onUnhover={noop}
                />
              </HoverContext.Provider>
            </ThreeContext.Provider>,
          ),
        )
      await render()
      let mesh!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
      rootObject.traverse((object) => {
        if ((object as THREE.Mesh).isMesh) mesh = object as typeof mesh
      })
      const geometry = mesh.geometry
      const colors = [...geometry.getAttribute("color").array]
      expect(new Set(colors)).toEqual(new Set([0, 1]))
      expect(mesh.material.vertexColors).toBe(true)
      disposeGeometry = spyOn(geometry, "dispose")
      disposeMaterial = spyOn(mesh.material, "dispose")
      await render("#00ff00", true, true)
      expect(mesh.material.vertexColors).toBe(false)
      expect(mesh.material.color.getHexString()).toBe("00ff00")
      expect(mesh.material.opacity).toBe(0.5)
      expect(mesh.material.emissiveIntensity).toBe(0.2)
      await render()
      expect(mesh.geometry).toBe(geometry)
      expect([...geometry.getAttribute("color").array]).toEqual(colors)
      expect(mesh.material.vertexColors).toBe(true)
      expect(mesh.material.opacity).toBe(1)
      expect(mesh.material.emissiveIntensity).toBe(0)
      expect(disposeGeometry).not.toHaveBeenCalled()
    })
    expect(disposeGeometry).toHaveBeenCalledTimes(1)
    expect(disposeMaterial).toHaveBeenCalledTimes(1)
  } finally {
    disposeGeometry?.mockRestore()
    disposeMaterial?.mockRestore()
  }
})

const standaloneCad = cad_component.parse({
  type: "cad_component",
  cad_component_id: "mechanical",
  source_component_id: "motor",
  position: { x: 0, y: 0, z: 0 },
  model_jscad: plan,
})
const mountedCad = cad_component.parse({
  ...standaloneCad,
  cad_component_id: "mounted",
  pcb_component_id: "pcb_component",
})
const assemblyCircuit = [
  standaloneCad,
  mountedCad,
  pcb_component.parse({
    type: "pcb_component",
    pcb_component_id: "pcb_component",
    source_component_id: "motor",
    center: { x: 0, y: 0 },
    width: 10,
    height: 8,
    layer: "top",
    rotation: 0,
  }),
]

function AssemblyModels({
  onControls,
}: {
  onControls: (controls: ReturnType<typeof useLayerVisibility>) => void
}) {
  onControls(useLayerVisibility())
  return (
    <>
      <AnyCadComponent
        cad_component={standaloneCad}
        circuitJson={assemblyCircuit}
      />
      <AnyCadComponent
        cad_component={mountedCad}
        circuitJson={assemblyCircuit}
      />
    </>
  )
}

async function renderAssemblyModels({
  root,
  context,
}: {
  root: ReturnType<typeof createRoot>
  context: ThreeContextState
}) {
  let controls: ReturnType<typeof useLayerVisibility> | undefined
  await act(async () =>
    root.render(
      <ThreeContext.Provider value={context}>
        <HoverContext.Provider value={hover}>
          <LayerVisibilityProvider>
            <AssemblyModels
              onControls={(current) => {
                controls = current
              }}
            />
          </LayerVisibilityProvider>
        </HoverContext.Provider>
      </ThreeContext.Provider>,
    ),
  )
  if (!controls) throw new Error("Missing assembly visibility controls")
  return controls
}

test("assembly CAD is visible by default", async () => {
  await withScene(async ({ root, rootObject, context }) => {
    await renderAssemblyModels({ root, context })
    expect(rootObject.children).toHaveLength(2)
  })
})

test("hiding assembly keeps PCB-mounted CAD visible", async () => {
  await withScene(async ({ root, rootObject, context }) => {
    const controls = await renderAssemblyModels({ root, context })
    await act(async () => controls.setLayerVisibility("assembly", false))
    expect(
      rootObject.children.map((child) => child.userData.cad_component_id),
    ).toEqual(["mounted"])
  })
})

test("resetting layer visibility restores assembly CAD", async () => {
  await withScene(async ({ root, rootObject, context }) => {
    const controls = await renderAssemblyModels({ root, context })
    await act(async () => controls.setLayerVisibility("assembly", false))
    await act(async () => controls.resetToDefaults())
    expect(rootObject.children).toHaveLength(2)
  })
})

function findMesh(root: THREE.Object3D) {
  let mesh:
    | THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    | undefined
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) mesh = object as typeof mesh
  })
  if (!mesh) throw new Error("Missing enclosure mesh")
  return mesh
}

test("changing enclosure transparency preserves its geometry", async () => {
  await withScene(async ({ root, rootObject, context }) => {
    const render = (translucent: boolean) =>
      act(async () =>
        root.render(
          <ThreeContext.Provider value={context}>
            <HoverContext.Provider value={hover}>
              <JscadModel
                jscadPlan={plan}
                isTranslucent={translucent}
                isHovered={false}
                onHover={noop}
                onUnhover={noop}
              />
            </HoverContext.Provider>
          </ThreeContext.Provider>,
        ),
      )
    await render(false)
    const geometry = findMesh(rootObject).geometry
    await render(true)
    const translucentMesh = findMesh(rootObject)
    expect(translucentMesh.geometry).toBe(geometry)
    expect(translucentMesh.material.transparent).toBe(true)
    expect(translucentMesh.material.opacity).toBe(0.5)
    expect(translucentMesh.material.map).toBeNull()
    await render(false)
    expect(findMesh(rootObject).geometry).toBe(geometry)
    expect(findMesh(rootObject).material.transparent).toBe(false)
  })
})

test("unmounting enclosure releases geometry and material", async () => {
  await withScene(async ({ root, rootObject, context }) => {
    await act(async () =>
      root.render(
        <ThreeContext.Provider value={context}>
          <HoverContext.Provider value={hover}>
            <JscadModel
              jscadPlan={plan}
              isHovered={false}
              onHover={noop}
              onUnhover={noop}
            />
          </HoverContext.Provider>
        </ThreeContext.Provider>,
      ),
    )
    const mesh = findMesh(rootObject)
    let geometryDisposed = 0,
      materialDisposed = 0
    mesh.geometry.addEventListener("dispose", () => geometryDisposed++)
    mesh.material.addEventListener("dispose", () => materialDisposed++)
    await act(async () => root.render(null))
    expect(rootObject.children).toHaveLength(0)
    expect(geometryDisposed).toBe(1)
    expect(materialDisposed).toBe(1)
  })
})

for (const renderer of ["jscad", "manifold"] as const) {
  test(`${renderer}: enclosure visibility does not rebuild PCB textures, copper visibility does`, async () => {
    const generation = spyOn(textureModule, "createCombinedBoardTextures")
    try {
      await withScene(async ({ root, context }) => {
        let controls: ReturnType<typeof useLayerVisibility>
        function Controls() {
          controls = useLayerVisibility()
          return null
        }
        const data: AnyCircuitElement[] = [
          {
            type: "pcb_board",
            pcb_board_id: "board",
            center: { x: 0, y: 0 },
            width: 2,
            height: 2,
            thickness: 1.6,
            num_layers: 2,
            material: "fr4",
          },
        ]
        function ManifoldTextures() {
          const { visibility } = useLayerVisibility()
          useManifoldBoardBuilder(null, data, visibility)
          return null
        }
        await act(async () =>
          root.render(
            <ThreeContext.Provider value={context}>
              <LayerVisibilityProvider>
                <Controls />
                {renderer === "jscad" ? (
                  <JscadBoardTextures circuitJson={data} pcbThickness={1.6} />
                ) : (
                  <ManifoldTextures />
                )}
              </LayerVisibilityProvider>
            </ThreeContext.Provider>,
          ),
        )
        const initial = generation.mock.calls.length
        expect(initial).toBeGreaterThan(0)
        for (const mode of ["opaque", "hidden", "translucent"] as const) {
          await act(async () => controls!.setLayerVisibility("enclosure", mode))
          expect(generation.mock.calls.length).toBe(initial)
        }
        await act(async () => controls!.setLayerVisibility("topCopper", false))
        expect(generation.mock.calls.length).toBe(initial + 1)
      })
    } finally {
      generation.mockRestore()
    }
  })
}

test("enclosure resources are released on plan replacement and StrictMode replay", async () => {
  const geometryDispose = spyOn(THREE.BufferGeometry.prototype, "dispose")
  const materialDispose = spyOn(THREE.Material.prototype, "dispose")
  try {
    await withScene(async ({ root, rootObject, context }) => {
      const render = (nextPlan: typeof plan) =>
        act(async () =>
          root.render(
            <StrictMode>
              <ThreeContext.Provider value={context}>
                <HoverContext.Provider value={hover}>
                  <JscadModel
                    jscadPlan={nextPlan}
                    isHovered={false}
                    onHover={noop}
                    onUnhover={noop}
                  />
                </HoverContext.Provider>
              </ThreeContext.Provider>
            </StrictMode>,
          ),
        )
      await render(plan)
      expect(geometryDispose.mock.calls.length).toBe(1)
      expect(materialDispose.mock.calls.length).toBe(1)
      const original = findMesh(rootObject)
      let oldGeometryDisposed = false
      original.geometry.addEventListener(
        "dispose",
        () => (oldGeometryDisposed = true),
      )
      await render({ type: "cuboid", size: [20, 8, 4] })
      expect(oldGeometryDisposed).toBe(true)
      expect(findMesh(rootObject).geometry === original.geometry).toBe(false)
      expect(geometryDispose.mock.calls.length).toBe(2)
      await act(async () => root.render(null))
      expect(geometryDispose.mock.calls.length).toBe(3)
      expect(materialDispose.mock.calls.length).toBe(3)
    })
  } finally {
    geometryDispose.mockRestore()
    materialDispose.mockRestore()
  }
})

test("authored printed-part color overrides vertex colors without rebuilding geometry", async () => {
  await withScene(async ({ root, rootObject, context }) => {
    const render = async (color?: string) => {
      await act(async () =>
        root.render(
          <ThreeContext.Provider value={context}>
            <HoverContext.Provider value={hover as any}>
              <JscadModel
                jscadPlan={plan}
                color={color}
                onHover={noop}
                onUnhover={noop}
                isHovered={false}
              />
            </HoverContext.Provider>
          </ThreeContext.Provider>,
        ),
      )
    }
    await render("#3283b5")
    let mesh!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    rootObject.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) mesh = object as typeof mesh
    })
    const geometry = mesh.geometry
    expect(mesh.material.color.getHexString()).toBe("3283b5")
    expect(mesh.material.vertexColors).toBe(false)
    await render()
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.material.color.getHexString()).toBe("ffffff")
    expect(mesh.material.vertexColors).toBe(true)
  })
})

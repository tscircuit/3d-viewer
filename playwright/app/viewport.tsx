import { createRoot } from "react-dom/client"
import { Box3, Vector3, type Object3D } from "three"
import { CadViewer, type CadViewport } from "../../src"
import circuitJson from "../../tests/assets/capacitor-resistor-default-circuit.json"

const engine = new URLSearchParams(location.search).get("engine")
const glbUrl = new URL(
  "../../tests/assets/prerendered-components.glb",
  import.meta.url,
).href
const componentId = engine === "glb" ? "pcb1" : "pcb_component_0"
const viewports: [CadViewport | null, CadViewport | null] = [null, null]
const mounts: [number, number] = [0, 0]

function getCenter(index: 0 | 1) {
  const bounds = new Box3()
  const id = index === 0 ? componentId : "pcb_component_0"
  for (const object of viewports[index]?.getComponentObjects(id) ?? []) {
    bounds.setFromObject(object)
    if (!bounds.isEmpty()) return bounds.getCenter(new Vector3())
  }
}

const root = createRoot(document.getElementById("root")!)
declare global {
  interface Window {
    viewportTest: {
      viewports: typeof viewports
      mounts: typeof mounts
      componentId: string
      getCenter: typeof getCenter
      rerender: () => void
      unmount: () => void
      canvas?: HTMLCanvasElement
      component?: Object3D
    }
  }
}
window.viewportTest = {
  viewports,
  mounts,
  componentId,
  getCenter,
  rerender: renderViewports,
  unmount: () => root.unmount(),
}

async function mount() {
  if (engine === "manifold") {
    const { default: makeManifold } = await import("manifold-3d/manifold.js")
    const wasm = new URL(
      "../../node_modules/manifold-3d/manifold.wasm",
      import.meta.url,
    )
    const manifold = await makeManifold({ locateFile: () => wasm.href })
    manifold.setup()
    window.ManifoldModule = manifold
  }
  renderViewports()
}

function renderViewports() {
  root.render(
    <div style={{ display: "flex", height: "100vh" }}>
      {([0, 1] as const).map((index) => (
        <div key={index} style={{ width: "50%" }}>
          <CadViewer
            circuitJson={
              engine === "glb" && index === 0 ? undefined : circuitJson
            }
            glbUrl={engine === "glb" && index === 0 ? glbUrl : undefined}
            geometryEngine={
              engine === "manifold" && index === 0 ? "manifold" : "jscad"
            }
            cameraType="orthographic"
            interactionMode="external"
            renderMode="demand"
            onViewportReady={(viewport) => {
              viewports[index] = viewport
              if (viewport) mounts[index]++
            }}
          />
        </div>
      ))}
    </div>,
  )
}

void mount()

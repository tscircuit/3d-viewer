import { expect, spyOn, test } from "bun:test"
import type { JscadOperation } from "jscad-planner"
import { JSDOM } from "jsdom"
import * as THREE from "three"
import { SVGRenderer } from "three/examples/jsm/renderers/SVGRenderer.js"
import { createJscadGeometry } from "../src/utils/create-jscad-geometry"
import { renderComponent } from "../src/utils/render-component"

const roots: JscadOperation[] = [
  {
    type: "colorize",
    color: [1, 0, 0],
    shape: {
      type: "translate",
      vector: [-1.5, 0, 0],
      shape: { type: "cuboid", size: [2, 2, 2] },
    },
  },
  {
    type: "colorize",
    color: [0, 0, 1],
    shape: {
      type: "translate",
      vector: [1.5, 0, 0],
      shape: { type: "cuboid", size: [2, 2, 2] },
    },
  },
]

test("independent roots keep per-root vertex colors and release intermediate buffers", () => {
  const disposed = spyOn(THREE.BufferGeometry.prototype, "dispose")
  try {
    const geometry = createJscadGeometry(roots)!
    expect(disposed).toHaveBeenCalledTimes(2)
    const positions = geometry.getAttribute("position")
    const colors = geometry.getAttribute("color")
    expect(geometry.getIndex()!.count).toBe(72)
    for (let i = 0; i < positions.count; i++) {
      expect([colors.getX(i), colors.getY(i), colors.getZ(i)]).toEqual(
        positions.getX(i) < 0 ? [1, 0, 0] : [0, 0, 1],
      )
    }
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.min.toArray()).toEqual([-2.5, -1, -1])
    expect(geometry.boundingBox!.max.toArray()).toEqual([2.5, 1, 1])
    geometry.dispose()
    expect(disposed).toHaveBeenCalledTimes(3)
    const marker: JscadOperation = {
      type: "rectangle",
      size: [2, 2],
      reference: true,
      name: "mount",
    }
    expect(createJscadGeometry([marker])).toBeUndefined()
    expect(createJscadGeometry([])).toBeUndefined()
    const single = createJscadGeometry(roots[0]!)!
    expect(disposed).toHaveBeenCalledTimes(3)
    single.dispose()
    // A later invalid root must not leak an earlier root's geometry.
    expect(() =>
      createJscadGeometry([roots[0]!, { type: "bad" } as any]),
    ).toThrow()
    expect(disposed).toHaveBeenCalledTimes(5)
  } finally {
    disposed.mockRestore()
  }
})

test("SVG component rendering uses the same multicolor root geometry", async () => {
  const oldDocument = globalThis.document
  const dom = new JSDOM()
  globalThis.document = dom.window.document
  const scene = new THREE.Scene()
  try {
    await renderComponent(
      {
        type: "cad_component",
        cad_component_id: "colored",
        source_component_id: "colored",
        position: { x: 0, y: 0, z: 0 },
        model_jscad: roots,
      } as any,
      scene,
    )
    const mesh = scene.children[0] as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >
    expect(mesh.material.vertexColors).toBe(true)
    scene.add(new THREE.AmbientLight(0xffffff, 2))
    const renderer = new SVGRenderer()
    renderer.setSize(480, 280)
    renderer.setPrecision(3)
    const camera = new THREE.OrthographicCamera(-4, 4, 2.33, -2.33, 0.1, 100)
    camera.up.set(0, 0, 1)
    camera.position.set(2, -9, 7)
    camera.lookAt(0, 0, 0.5)
    renderer.render(scene, camera)
    await expect(renderer.domElement.outerHTML).toMatchSvgSnapshot(
      import.meta.path,
    )
  } finally {
    for (const object of scene.children) {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
        object.material.dispose()
      }
    }
    globalThis.document = oldDocument
    dom.window.close()
  }
})

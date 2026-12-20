import { afterEach, describe, expect, test } from "bun:test"
import * as THREE from "three"
import {
  applyInfiniteDolly,
  getMinimumDollyDistance,
} from "../src/react-three/infinite-dolly"
import { occtMeshesToGroup } from "../src/three-components/step-mesh-to-group"
import { getRuntimeAssetUrl } from "../src/utils/get-runtime-asset-url"
import { pickVisibleMesh } from "../src/utils/pick-visible-mesh"

describe("occtMeshesToGroup", () => {
  test("computes indexed vertex normals after setting triangle indices", () => {
    // Vertices 0, 1, 3 lie in the XY plane (normal = +Z).
    // Vertex 2 lies on +Z, so non-indexed triangle (0, 1, 2) would have normal -Y
    // and vertex 3 would receive a zero normal if computeVertexNormals ran before setIndex.
    const group = occtMeshesToGroup([
      {
        name: "indexed-plate",
        attributes: {
          position: {
            array: [0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0],
          },
        },
        index: {
          array: [0, 1, 3],
        },
      },
    ])

    const mesh = group.children[0] as THREE.Mesh
    const normals = mesh.geometry.getAttribute("normal")
    expect(normals).toBeDefined()
    for (const vertexIndex of [0, 1, 3]) {
      expect(normals.getX(vertexIndex)).toBeCloseTo(0, 5)
      expect(normals.getY(vertexIndex)).toBeCloseTo(0, 5)
      expect(normals.getZ(vertexIndex)).toBeCloseTo(1, 5)
    }
  })

  test("recomputes vertex normals when attributes.normal length mismatches positions", () => {
    const group = occtMeshesToGroup([
      {
        name: "truncated-normals",
        attributes: {
          position: {
            array: [0, 0, 0, 1, 0, 0, 0, 1, 0],
          },
          normal: {
            array: [0, 0, 1],
          },
        },
        index: {
          array: [0, 1, 2],
        },
      },
    ])

    const mesh = group.children[0] as THREE.Mesh
    const normals = mesh.geometry.getAttribute("normal")
    expect(normals.count).toBe(3)
    expect(normals.getZ(2)).toBeCloseTo(1, 5)
  })

  test("keeps face color groups monotonic and within index bounds for overlapping or out-of-range brep faces", () => {
    const group = occtMeshesToGroup([
      {
        name: "overlapping-faces",
        attributes: {
          position: {
            array: [0, 0, 0, 1, 0, 0, 0, 1, 0],
          },
        },
        // 6 triangles => 18 indices
        index: {
          array: [0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2],
        },
        brep_faces: [
          { first: 0, last: 3, color: [1, 0, 0] },
          // Contained inside face 0; must not rewind triangleIndex
          { first: 1, last: 2, color: [0, 1, 0] },
          // Inverted range; must be ignored
          { first: 4, last: 3, color: [0, 0, 1] },
          // Extends past triangleCount (6); must be clamped to 18 indices
          { first: 5, last: 99, color: [1, 1, 0] },
        ],
      },
    ])

    const mesh = group.children[0] as THREE.Mesh
    const groups = mesh.geometry.groups
    expect(groups.length).toBeGreaterThan(0)

    let expectedStart = 0
    for (const g of groups) {
      expect(g.start).toBe(expectedStart)
      expect(g.count).toBeGreaterThan(0)
      expect(g.start + g.count).toBeLessThanOrEqual(18)
      expectedStart = g.start + g.count
    }
    expect(expectedStart).toBe(18)
  })
})

describe("infinite dolly guards", () => {
  test("getMinimumDollyDistance stays finite and positive when camera.near is invalid", () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
    camera.near = Number.NaN
    const dist = getMinimumDollyDistance({ camera, initialOrbitDistance: 20 })
    expect(Number.isFinite(dist)).toBe(true)
    expect(dist).toBeGreaterThan(0)
    expect(dist).toBeCloseTo(1, 5)
  })

  test("applyInfiniteDolly refuses non-finite or non-positive minimumDollyDistance without corrupting target", () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
    camera.position.set(0, 0, 10)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()

    const target = new THREE.Vector3(1, 2, 3)
    const controls = {
      target,
      getDistance: () => 0.01,
    } as any

    expect(
      applyInfiniteDolly({
        camera,
        controls,
        minimumDollyDistance: Number.NaN,
      }),
    ).toBe(false)
    expect(target.toArray()).toEqual([1, 2, 3])

    expect(
      applyInfiniteDolly({
        camera,
        controls,
        minimumDollyDistance: 0,
      }),
    ).toBe(false)
    expect(target.toArray()).toEqual([1, 2, 3])

    expect(
      applyInfiniteDolly({
        camera,
        controls,
        minimumDollyDistance: -2,
      }),
    ).toBe(false)
    expect(target.toArray()).toEqual([1, 2, 3])
  })
})

describe("getRuntimeAssetUrl", () => {
  const originalWindow = globalThis.window

  afterEach(() => {
    globalThis.window = originalWindow
  })

  test("falls back to jsDelivr for whitespace-only base URL and strips leading slashes from path", () => {
    globalThis.window = {
      TSCIRCUIT_JSCDN_BASE_URL: "   ",
      location: { href: "http://localhost:3020/demo/index.html" },
    } as unknown as Window & typeof globalThis

    expect(
      getRuntimeAssetUrl("occt-import-js", "0.0.23", "/dist/occt.wasm"),
    ).toBe("https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/occt.wasm")
  })

  test("resolves absolute TSCIRCUIT_JSCDN_BASE_URL even when window.location is absent", () => {
    globalThis.window = {
      TSCIRCUIT_JSCDN_BASE_URL: "https://assets.example.com/jscdn/",
    } as unknown as Window & typeof globalThis

    expect(getRuntimeAssetUrl("manifold-3d", "3.5.1", "/manifold.js")).toBe(
      "https://assets.example.com/jscdn/manifold-3d/3.5.1/manifold.js",
    )
  })
})

describe("pickVisibleMesh", () => {
  test("ignores non-finite pointer coordinates and negative viewport bounds", () => {
    const rootObject = new THREE.Group()
    rootObject.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(2, 2, 2),
        new THREE.MeshBasicMaterial(),
      ),
    )
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100)
    camera.position.set(0, 0, 10)
    let intersected = false
    const originalRaycast = THREE.Mesh.prototype.raycast
    THREE.Mesh.prototype.raycast = function (...args) {
      intersected = true
      return originalRaycast.apply(this, args)
    }

    try {
      const renderer = {
        domElement: {
          getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            width: 200,
            height: 200,
            right: 200,
            bottom: 200,
          }),
        },
      } as unknown as THREE.WebGLRenderer

      expect(
        pickVisibleMesh(
          { camera, rootObject, renderer },
          { x: Number.NaN, y: 100 },
        ),
      ).toBeUndefined()
      expect(intersected).toBe(false)

      const negativeRectRenderer = {
        domElement: {
          getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            width: -100,
            height: 200,
            right: -100,
            bottom: 200,
          }),
        },
      } as unknown as THREE.WebGLRenderer

      expect(
        pickVisibleMesh(
          { camera, rootObject, renderer: negativeRectRenderer },
          { x: -50, y: 100 },
        ),
      ).toBeUndefined()
      expect(intersected).toBe(false)
    } finally {
      THREE.Mesh.prototype.raycast = originalRaycast
    }
  })
})

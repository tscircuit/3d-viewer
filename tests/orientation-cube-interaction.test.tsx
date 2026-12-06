import { expect, mock, test } from "bun:test"
import { JSDOM } from "jsdom"
import { act, useEffect } from "react"
import { createRoot } from "react-dom/client"
import * as THREE from "three"
import type { CameraAnimationConfig } from "../src/hooks/cameraAnimation"

class MockWebGLRenderer {
  setSize() {}
  setPixelRatio() {}
  render() {}
  dispose() {}
  forceContextLoss() {}
}

class MockText extends THREE.Object3D {
  text = ""
  color = ""
  fontSize = 0
  anchorX = ""
  anchorY = ""
  depthOffset = 0
  font: string | null = null

  sync() {}
  dispose() {}
}

mock.module("three", () => ({
  ...THREE,
  WebGLRenderer: MockWebGLRenderer,
}))
mock.module("troika-three-text", () => ({
  Text: MockText,
  configureTextBuilder: () => {},
}))

const { CameraControllerProvider, useCameraController } = await import(
  "../src/contexts/CameraControllerContext"
)
const { OrientationCubeCanvas } = await import(
  "../src/three-components/OrientationCubeCanvas"
)

const setupCameraHarness = (
  calls: CameraAnimationConfig[],
  cameraRotation: THREE.Euler,
  cameraPosition: [number, number, number] = [0, -10, 0],
) => {
  return function Harness() {
    const { mainCameraRef, setController } = useCameraController()

    useEffect(() => {
      const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000)
      camera.position.set(...cameraPosition)
      camera.rotation.copy(cameraRotation)
      camera.updateMatrixWorld(true)
      mainCameraRef.current = camera
      setController({
        animateTo: (config) => {
          calls.push(config)
        },
        animateToPreset: () => {},
      })
      return () => {
        mainCameraRef.current = null
        setController(null)
      }
    }, [mainCameraRef, setController])

    return <OrientationCubeCanvas />
  }
}

test("clicking an orientation cube face animates the main camera to that face", async () => {
  const dom = new JSDOM('<div id="root"></div>')
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  const previousRequestAnimationFrame = globalThis.requestAnimationFrame
  const previousCancelAnimationFrame = globalThis.cancelAnimationFrame
  const previousIntersectionObserver = globalThis.IntersectionObserver
  let rafCallback: FrameRequestCallback | null = null
  let animationFrameId = 0

  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      rafCallback = cb
      return ++animationFrameId
    },
    cancelAnimationFrame: () => {},
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  })

  const container = document.getElementById("root")!
  const reactRoot = createRoot(container)
  const calls: CameraAnimationConfig[] = []
  // Camera looking from +Z (Top) down toward origin: Euler(0, 0, 0) puts gizmo camera at (0, 0, 2) looking at Top face
  const Harness = setupCameraHarness(
    calls,
    new THREE.Euler(0, 0, 0),
    [0, 0, 10],
  )

  try {
    await act(async () => {
      reactRoot.render(
        <CameraControllerProvider defaultTarget={new THREE.Vector3(1, 2, 0)}>
          <Harness />
        </CameraControllerProvider>,
      )
    })

    // Advance one animation frame so gizmo camera syncs with mainCameraRef
    if (rafCallback) (rafCallback as FrameRequestCallback)(16)

    const canvas = container.querySelector("canvas")!
    expect(canvas).toBeTruthy()
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 120,
        height: 120,
        right: 120,
        bottom: 120,
        x: 0,
        y: 0,
        toJSON: () => {},
      }) as DOMRect

    // Hover center of cube -> pointer cursor
    canvas.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        clientX: 60,
        clientY: 60,
        bubbles: true,
      }),
    )
    expect(canvas.style.cursor).toBe("pointer")

    // Click center of cube (Top face when camera is at +Z)
    canvas.dispatchEvent(
      new dom.window.MouseEvent("click", {
        clientX: 60,
        clientY: 60,
        bubbles: true,
      }),
    )

    expect(calls).toHaveLength(1)
    expect(calls[0]!.target).toEqual([1, 2, 0])
    expect(calls[0]!.position[0]).toBeCloseTo(1, 3)
    expect(calls[0]!.position[1]).toBeCloseTo(2, 3)
    expect(calls[0]!.position[2]).toBeGreaterThan(2)

    // Clicking outside cube (corner of canvas) should not animate camera
    canvas.dispatchEvent(
      new dom.window.MouseEvent("click", {
        clientX: 2,
        clientY: 2,
        bubbles: true,
      }),
    )
    expect(calls).toHaveLength(1)
  } finally {
    await act(async () => reactRoot.unmount())
    Object.assign(globalThis, {
      window: previousWindow,
      document: previousDocument,
      requestAnimationFrame: previousRequestAnimationFrame,
      cancelAnimationFrame: previousCancelAnimationFrame,
      IntersectionObserver: previousIntersectionObserver,
      IS_REACT_ACT_ENVIRONMENT: false,
    })
    dom.window.close()
  }
})

test("clicking Front face aligns main camera along -Y", async () => {
  const dom = new JSDOM('<div id="root"></div>')
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  const previousRequestAnimationFrame = globalThis.requestAnimationFrame
  const previousCancelAnimationFrame = globalThis.cancelAnimationFrame
  const previousIntersectionObserver = globalThis.IntersectionObserver
  let rafCallback: FrameRequestCallback | null = null
  let animationFrameId = 0

  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      rafCallback = cb
      return ++animationFrameId
    },
    cancelAnimationFrame: () => {},
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  })

  const container = document.getElementById("root")!
  const reactRoot = createRoot(container)
  const calls: CameraAnimationConfig[] = []
  // Camera looking from -Y toward origin has rotation (Math.PI / 2, 0, 0)
  const Harness = setupCameraHarness(
    calls,
    new THREE.Euler(Math.PI / 2, 0, 0),
    [0, -10, 0],
  )

  try {
    await act(async () => {
      reactRoot.render(
        <CameraControllerProvider defaultTarget={new THREE.Vector3(0, 0, 0)}>
          <Harness />
        </CameraControllerProvider>,
      )
    })

    if (rafCallback) (rafCallback as FrameRequestCallback)(16)

    const canvas = container.querySelector("canvas")!
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 120,
        height: 120,
        right: 120,
        bottom: 120,
        x: 0,
        y: 0,
        toJSON: () => {},
      }) as DOMRect

    canvas.dispatchEvent(
      new dom.window.MouseEvent("click", {
        clientX: 60,
        clientY: 60,
        bubbles: true,
      }),
    )

    expect(calls).toHaveLength(1)
    expect(calls[0]!.position[0]).toBeCloseTo(0, 3)
    expect(calls[0]!.position[1]).toBeCloseTo(-10, 3)
    expect(calls[0]!.position[2]).toBeCloseTo(0, 3)
  } finally {
    await act(async () => reactRoot.unmount())
    Object.assign(globalThis, {
      window: previousWindow,
      document: previousDocument,
      requestAnimationFrame: previousRequestAnimationFrame,
      cancelAnimationFrame: previousCancelAnimationFrame,
      IntersectionObserver: previousIntersectionObserver,
      IS_REACT_ACT_ENVIRONMENT: false,
    })
    dom.window.close()
  }
})

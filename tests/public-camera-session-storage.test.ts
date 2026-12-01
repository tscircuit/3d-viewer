import { expect, test } from "bun:test"
import { JSDOM } from "jsdom"
import * as THREE from "three"
import { loadCameraFromSession, saveCameraToSession } from "../src/index"
import {
  loadCameraSession,
  saveCameraSession,
} from "../src/utils/camera-session-storage"

test("shares scoped camera sessions with the public API", () => {
  const dom = new JSDOM("", { url: "https://3d-viewer.test" })
  const previousSessionStorage = globalThis.sessionStorage
  globalThis.sessionStorage = dom.window.sessionStorage

  try {
    const cameraSessionScope = "off-origin-board"
    const publicCamera = new THREE.PerspectiveCamera()
    publicCamera.position.set(451, 233, 78)
    publicCamera.zoom = 8.99
    publicCamera.far = 4500
    publicCamera.updateProjectionMatrix()
    const publicControls = {
      target: new THREE.Vector3(417, 293, 0),
      update: () => {},
    }
    saveCameraToSession(publicCamera, {
      controls: publicControls,
      cameraSessionScope,
    })

    const viewerCamera = new THREE.PerspectiveCamera()
    const viewerControls = {
      target: new THREE.Vector3(),
      update: () => {},
    }
    expect(
      loadCameraSession({
        camera: viewerCamera,
        controls: viewerControls,
        cameraSessionScope,
      }),
    ).toBeTrue()
    expect(viewerCamera.position.toArray()).toEqual([451, 233, 78])
    expect(viewerCamera.zoom).toBe(8.99)
    expect(viewerCamera.far).toBe(4500)
    expect(
      viewerCamera.projectionMatrix.equals(publicCamera.projectionMatrix),
    ).toBeTrue()

    viewerCamera.position.set(18, -32, 41)
    viewerControls.target.set(0, 0, 0)
    saveCameraSession({
      camera: viewerCamera,
      controls: viewerControls,
      cameraSessionScope,
    })

    expect(
      loadCameraFromSession(publicCamera, {
        controls: publicControls,
        cameraSessionScope,
      }),
    ).toBeTrue()
    expect(publicCamera.position.toArray()).toEqual([18, -32, 41])

    const legacyCamera = new THREE.PerspectiveCamera()
    legacyCamera.position.set(5, -5, 5)
    const legacyControls = {
      target: new THREE.Vector3(),
      update: () => {},
    }
    saveCameraToSession(legacyCamera, legacyControls)
    // Simulate the persisted format from before perspective projection settings were saved.
    const storageKey = "cadViewerCameraStateSession"
    const legacySession: { perspectiveZoom?: number; perspectiveFar?: number } =
      JSON.parse(sessionStorage.getItem(storageKey)!)
    delete legacySession.perspectiveZoom
    delete legacySession.perspectiveFar
    sessionStorage.setItem(storageKey, JSON.stringify(legacySession))

    const restoredLegacyCamera = new THREE.PerspectiveCamera()
    restoredLegacyCamera.zoom = 2
    restoredLegacyCamera.updateProjectionMatrix()
    expect(
      loadCameraFromSession(restoredLegacyCamera, legacyControls),
    ).toBeTrue()
    expect(restoredLegacyCamera.position.toArray()).toEqual([5, -5, 5])
    expect(restoredLegacyCamera.zoom).toBe(1)
    expect(
      restoredLegacyCamera.projectionMatrix.equals(
        legacyCamera.projectionMatrix,
      ),
    ).toBeTrue()
  } finally {
    globalThis.sessionStorage = previousSessionStorage
    dom.window.close()
  }
})

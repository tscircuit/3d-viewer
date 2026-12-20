import * as THREE from "three"
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"

export type CameraControls = Pick<OrbitControls, "target"> & {
  update: () => unknown
}

export type CameraSessionContext = {
  controls: CameraControls
  cameraSessionScope?: string
}

type StoredCameraSession = {
  position: number[]
  quaternion: number[]
  up: number[]
  fov: number
  perspectiveZoom?: number
  perspectiveFar?: number
  orthographicZoom?: number
  target: number[]
}

const CAMERA_SESSION_STORAGE_KEY = "cadViewerCameraStateSession"

function getCameraSessionStorageKey(cameraSessionScope?: string): string {
  if (!cameraSessionScope) return CAMERA_SESSION_STORAGE_KEY
  return `${CAMERA_SESSION_STORAGE_KEY}:${cameraSessionScope}`
}

export function saveCameraSession({
  camera,
  controls,
  cameraSessionScope,
}: {
  camera: THREE.Camera
  controls: CameraControls
  cameraSessionScope?: string
}): void {
  try {
    const perspectiveCamera =
      camera instanceof THREE.PerspectiveCamera ? camera : undefined
    const storedCameraSession: StoredCameraSession = {
      position: camera.position.toArray(),
      quaternion: camera.quaternion.toArray(),
      up: camera.up.toArray(),
      fov: perspectiveCamera?.fov ?? 50,
      perspectiveZoom: perspectiveCamera?.zoom,
      perspectiveFar: perspectiveCamera?.far,
      orthographicZoom:
        camera instanceof THREE.OrthographicCamera ? camera.zoom : undefined,
      target: controls.target.toArray(),
    }
    sessionStorage.setItem(
      getCameraSessionStorageKey(cameraSessionScope),
      JSON.stringify(storedCameraSession),
    )
  } catch (error) {
    console.warn("Failed to save camera:", error)
  }
}

const isFiniteNumberArray = (
  value: unknown,
  length: number,
): value is number[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((entry) => typeof entry === "number" && Number.isFinite(entry))

const isOptionalPositiveFiniteNumber = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === "number" && Number.isFinite(value) && value > 0)

const isValidStoredCameraSession = (
  value: unknown,
): value is StoredCameraSession => {
  if (!value || typeof value !== "object") return false
  const candidate = value as Record<string, unknown>
  if (
    !isFiniteNumberArray(candidate.position, 3) ||
    !isFiniteNumberArray(candidate.quaternion, 4) ||
    !isFiniteNumberArray(candidate.up, 3) ||
    !isFiniteNumberArray(candidate.target, 3)
  ) {
    return false
  }
  if (
    Math.hypot(...candidate.quaternion) === 0 ||
    Math.hypot(...candidate.up) === 0
  ) {
    return false
  }
  if (
    typeof candidate.fov !== "number" ||
    !Number.isFinite(candidate.fov) ||
    candidate.fov <= 0 ||
    candidate.fov >= 180
  ) {
    return false
  }
  return (
    isOptionalPositiveFiniteNumber(candidate.perspectiveZoom) &&
    isOptionalPositiveFiniteNumber(candidate.perspectiveFar) &&
    isOptionalPositiveFiniteNumber(candidate.orthographicZoom)
  )
}

export function loadCameraSession({
  camera,
  controls,
  cameraSessionScope,
}: {
  camera: THREE.Camera
  controls: CameraControls
  cameraSessionScope?: string
}): boolean {
  try {
    const storedCameraSessionJson = sessionStorage.getItem(
      getCameraSessionStorageKey(cameraSessionScope),
    )
    if (!storedCameraSessionJson) return false

    const parsed: unknown = JSON.parse(storedCameraSessionJson)
    if (!isValidStoredCameraSession(parsed)) return false
    const storedCameraSession = parsed
    camera.position.fromArray(storedCameraSession.position)
    camera.quaternion.fromArray(storedCameraSession.quaternion)
    camera.up.fromArray(storedCameraSession.up)

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = storedCameraSession.fov
      camera.zoom = storedCameraSession.perspectiveZoom ?? 1
      camera.far = storedCameraSession.perspectiveFar ?? camera.far
      camera.updateProjectionMatrix()
    } else if (
      camera instanceof THREE.OrthographicCamera &&
      storedCameraSession.orthographicZoom !== undefined
    ) {
      camera.zoom = storedCameraSession.orthographicZoom
      camera.updateProjectionMatrix()
    }

    controls.target.fromArray(storedCameraSession.target)
    controls.update()
    camera.updateMatrixWorld()

    return true
  } catch (error) {
    console.warn("Failed to restore camera:", error)
    return false
  }
}

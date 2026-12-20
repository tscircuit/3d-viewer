import * as THREE from "three"
import type { Bounds3d } from "./reference-object"

interface CameraControlsLike {
  target: THREE.Vector3
  update: () => void
}

export interface FitCameraResult {
  center: THREE.Vector3
  radius: number
  distance: number
}

export const fitCameraToBounds = (
  camera: THREE.Camera,
  controls: CameraControlsLike | null,
  bounds: Bounds3d,
  padding = 1.18,
): FitCameraResult => {
  const width = Math.max(bounds.maxX - bounds.minX, 0)
  const height = Math.max(bounds.maxY - bounds.minY, 0)
  const depth = Math.max(bounds.maxZ - bounds.minZ, 0)
  const center = new THREE.Vector3(
    (bounds.minX + bounds.maxX) / 2,
    (bounds.minY + bounds.maxY) / 2,
    (bounds.minZ + bounds.maxZ) / 2,
  )
  const radius = Math.max(Math.hypot(width, height, depth) / 2, 1)
  const previousTarget = controls?.target ?? new THREE.Vector3()
  // A consistent elevated three-quarter angle keeps the real-world X/Y scale
  // legible even if the user selected a reference from a side-on view.
  const direction = new THREE.Vector3(0, -0.75, 0.9).normalize()

  const safePadding = Number.isFinite(padding) && padding > 0 ? padding : 1.18
  const rawDistance = camera.position.distanceTo(previousTarget)
  let distance = Math.max(Number.isFinite(rawDistance) ? rawDistance : 0, 5)

  if (camera instanceof THREE.PerspectiveCamera) {
    const verticalFov = THREE.MathUtils.degToRad(camera.getEffectiveFOV())
    const horizontalFov =
      Number.isFinite(camera.aspect) && camera.aspect > 0
        ? 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect)
        : 0
    const limitingFov = Math.min(verticalFov, horizontalFov)
    const sinHalfFov =
      Number.isFinite(limitingFov) && limitingFov > 0 && limitingFov < Math.PI
        ? Math.sin(limitingFov / 2)
        : 0
    distance =
      sinHalfFov > 0
        ? (radius * safePadding) / sinHalfFov
        : Math.max(distance, radius * safePadding * 2)
    camera.far = Math.max(
      Number.isFinite(camera.far) ? camera.far : 0,
      distance + radius * safePadding * 3,
    )
    camera.updateProjectionMatrix()
  } else if (camera instanceof THREE.OrthographicCamera) {
    const halfViewWidth = Math.abs(camera.right - camera.left) / 2
    const halfViewHeight = Math.abs(camera.top - camera.bottom) / 2
    if (halfViewWidth > 0 && halfViewHeight > 0) {
      const nextZoom = Math.min(
        halfViewWidth / (radius * safePadding),
        halfViewHeight / (radius * safePadding),
      )
      if (Number.isFinite(nextZoom) && nextZoom > 0) {
        camera.zoom = nextZoom
      }
    }
    distance = Math.max(distance, radius * safePadding * 2)
    camera.updateProjectionMatrix()
  }

  camera.position.copy(center).addScaledVector(direction, distance)
  camera.lookAt(center)
  camera.updateMatrixWorld()
  if (controls) {
    controls.target.copy(center)
    controls.update()
  }

  return { center, radius, distance }
}

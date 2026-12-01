import * as THREE from "three"

export type CameraProjection = "orthographic" | "perspective"
type ViewerCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera

export function createCamera(
  projection: CameraProjection,
  aspect: number,
): ViewerCamera {
  return projection === "perspective"
    ? new THREE.PerspectiveCamera(75, aspect, 0.1, 1000)
    : new THREE.OrthographicCamera(
        -10 * aspect,
        10 * aspect,
        10,
        -10,
        -1000,
        1000,
      )
}

export function changeCameraProjection(
  previous: ViewerCamera,
  projection: CameraProjection,
  aspect: number,
  target: THREE.Vector3,
): ViewerCamera {
  const next = createCamera(projection, aspect)
  next.position.copy(previous.position)
  next.quaternion.copy(previous.quaternion)
  next.up.copy(previous.up)

  // Keep the target at the same apparent scale after changing projection.
  const distance = Math.max(previous.position.distanceTo(target), 0.1)
  function viewHeight(camera: ViewerCamera) {
    return camera instanceof THREE.OrthographicCamera
      ? camera.top - camera.bottom
      : 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  }
  next.zoom = (viewHeight(next) / viewHeight(previous)) * previous.zoom
  next.updateProjectionMatrix()
  next.updateMatrixWorld()
  return next
}

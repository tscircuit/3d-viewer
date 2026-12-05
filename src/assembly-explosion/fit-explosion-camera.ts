import * as THREE from "three"

export interface ExplosionCameraControlsLike {
  target: THREE.Vector3
  update: () => void
}

export interface ExplosionSolidBounds {
  box: THREE.Box3
  corners: THREE.Vector3[]
}

const BOX_CORNER_OFFSETS: readonly [number, number, number][] = [
  [0, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
  [0, 1, 1],
  [1, 0, 0],
  [1, 0, 1],
  [1, 1, 0],
  [1, 1, 1],
]

function isSolidSceneGroup(object: THREE.Object3D): boolean {
  if (typeof object.userData.cad_component_id === "string") return true
  if (typeof object.userData.cad_cable_id === "string") return true
  const boardId = object.userData.pcb_board_id
  return typeof boardId === "string" && boardId !== "faux-board"
}

function isIgnoredMesh(object: THREE.Mesh): boolean {
  if (object.userData?.assemblyExplosionGuides) return true
  if (object.userData?.isShadowReceiver) return true
  if (typeof object.name === "string" && object.name.includes("shadow"))
    return true
  return false
}

/**
 * Compute world-space bounds and transformed mesh corners of all currently
 * resolved, visible solid geometry (excluding guide lines, grids, reference
 * objects, shadow receivers, and faux boards).
 */
export function computeExplosionSolidBounds(
  rootObject: THREE.Object3D,
): ExplosionSolidBounds | null {
  rootObject.updateWorldMatrix(true, true)
  const totalBox = new THREE.Box3()
  const corners: THREE.Vector3[] = []
  const visitedMeshes = new Set<THREE.Mesh>()

  rootObject.traverseVisible((group) => {
    if (!isSolidSceneGroup(group)) return
    group.traverseVisible((child) => {
      if (!(child instanceof THREE.Mesh) || visitedMeshes.has(child)) return
      if (isIgnoredMesh(child)) return
      visitedMeshes.add(child)
      if (!child.geometry.boundingBox) {
        child.geometry.computeBoundingBox()
      }
      const geomBox = child.geometry.boundingBox
      if (!geomBox || geomBox.isEmpty()) return
      const coords = [...geomBox.min.toArray(), ...geomBox.max.toArray()]
      if (!coords.every(Number.isFinite)) return

      for (const [fx, fy, fz] of BOX_CORNER_OFFSETS) {
        const worldCorner = new THREE.Vector3(
          fx ? geomBox.max.x : geomBox.min.x,
          fy ? geomBox.max.y : geomBox.min.y,
          fz ? geomBox.max.z : geomBox.min.z,
        ).applyMatrix4(child.matrixWorld)
        if (
          Number.isFinite(worldCorner.x) &&
          Number.isFinite(worldCorner.y) &&
          Number.isFinite(worldCorner.z)
        ) {
          totalBox.expandByPoint(worldCorner)
          corners.push(worldCorner)
        }
      }
    })
  })

  if (totalBox.isEmpty() || corners.length === 0) return null
  return { box: totalBox, corners }
}

/**
 * Fit a perspective or orthographic camera to the visible solid bounds of an
 * assembly explosion while preserving the user's current orbit direction and
 * respecting viewport aspect ratios.
 */
export function fitExplosionCamera(
  camera: THREE.Camera,
  controls: ExplosionCameraControlsLike | null,
  rootObject: THREE.Object3D,
  margin = 1.15,
): { center: THREE.Vector3; distance: number } | null {
  const resolved = computeExplosionSolidBounds(rootObject)
  if (!resolved) return null

  const { box, corners } = resolved
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const radius = Math.max(size.length() / 2, 0.5)

  const currentTarget = controls?.target ?? new THREE.Vector3()
  const offset = camera.position.clone().sub(currentTarget)
  const direction =
    offset.lengthSq() > 1e-8
      ? offset.normalize()
      : new THREE.Vector3(0, -0.75, 0.9).normalize()

  const forward = direction.clone().negate()
  const preferredUp =
    camera.up.lengthSq() > 1e-8
      ? camera.up.clone().normalize()
      : new THREE.Vector3(0, 0, 1)
  let right = new THREE.Vector3().crossVectors(forward, preferredUp)
  if (right.lengthSq() < 1e-8) {
    const viewUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    right = new THREE.Vector3().crossVectors(forward, viewUp)
    if (right.lengthSq() < 1e-8) {
      right = new THREE.Vector3(1, 0, 0)
    }
  }
  right.normalize()
  const trueUp = new THREE.Vector3().crossVectors(right, forward).normalize()

  let distance = Math.max(offset.length(), 2)
  let maxViewDepth = 0
  let maxAbsX = 0.5
  let maxAbsY = 0.5

  const viewCoords = corners.map((corner) => {
    const rel = corner.clone().sub(center)
    const vx = rel.dot(right)
    const vy = rel.dot(trueUp)
    const vz = rel.dot(direction)
    if (Math.abs(vx) > maxAbsX) maxAbsX = Math.abs(vx)
    if (Math.abs(vy) > maxAbsY) maxAbsY = Math.abs(vy)
    if (vz > maxViewDepth) maxViewDepth = vz
    return { vx, vy, vz }
  })

  if (camera instanceof THREE.PerspectiveCamera) {
    const vFov = THREE.MathUtils.degToRad(camera.getEffectiveFOV())
    const tanHalfV = Math.max(Math.tan(vFov / 2), 1e-3)
    const aspect =
      Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 1
    const tanHalfH = Math.max(tanHalfV * aspect, 1e-3)
    let requiredDistance = 2
    for (const { vx, vy, vz } of viewCoords) {
      const needed =
        vz +
        Math.max(
          (Math.abs(vx) * margin) / tanHalfH,
          (Math.abs(vy) * margin) / tanHalfV,
        )
      if (needed > requiredDistance) requiredDistance = needed
    }
    distance = requiredDistance
    camera.near = Math.min(0.1, Math.max(0.01, distance * 0.005))
    camera.far = Math.max(camera.far, distance + radius * 6 + 100)
    camera.updateProjectionMatrix()
  } else if (camera instanceof THREE.OrthographicCamera) {
    const baseHalfW = Math.max(Math.abs(camera.right - camera.left) / 2, 1e-3)
    const baseHalfH = Math.max(Math.abs(camera.top - camera.bottom) / 2, 1e-3)
    camera.zoom = Math.min(
      baseHalfW / (maxAbsX * margin),
      baseHalfH / (maxAbsY * margin),
    )
    distance = Math.max(maxViewDepth + radius * 2 + 5, radius * 2.5, 5)
    camera.near = Math.min(camera.near, 0.1)
    camera.far = Math.max(camera.far, distance + radius * 6 + 100)
    camera.updateProjectionMatrix()
  }

  camera.position.copy(center).addScaledVector(direction, distance)
  if (Math.abs(forward.dot(preferredUp)) > 0.999) {
    camera.up.copy(trueUp)
  } else {
    camera.up.copy(preferredUp)
  }
  camera.lookAt(center)
  camera.updateMatrixWorld()
  if (controls) {
    controls.target.copy(center)
    controls.update()
  }

  return { center, distance }
}

import * as THREE from "three"

export type CadModelFitMode = "contain_within_bounds" | "fill_bounds"
export type CadModelSize = [number, number, number]

function getObjectBoundsRelativeToParent(
  object: THREE.Object3D,
): THREE.Box3 | null {
  const bounds = new THREE.Box3()
  let hasBounds = false

  object.updateWorldMatrix(true, false)
  const parentInverseMatrix = object.parent
    ? object.parent.matrixWorld.clone().invert()
    : new THREE.Matrix4()

  object.traverse((node) => {
    node.updateWorldMatrix(true, false)
    if (node instanceof THREE.Mesh && node.geometry) {
      if (!node.geometry.boundingBox) {
        node.geometry.computeBoundingBox()
      }

      if (node.geometry.boundingBox) {
        // Compose into a single matrix before applying it. `Box3.applyMatrix4`
        // re-derives an axis-aligned box around the transformed corners, so it
        // is not invertible: transforming to world and back again would widen
        // the box twice for any rotation that is not a multiple of 90 degrees,
        // and the caller would then shrink the model to fit that phantom size.
        const localMatrix = parentInverseMatrix
          .clone()
          .multiply(node.matrixWorld)
        const transformedBounds = node.geometry.boundingBox.clone()
        transformedBounds.applyMatrix4(localMatrix)

        if (!hasBounds) {
          bounds.copy(transformedBounds)
          hasBounds = true
        } else {
          bounds.union(transformedBounds)
        }
      }
    }
  })

  return hasBounds ? bounds : null
}

function getLocalBoundsSize(object: THREE.Object3D): THREE.Vector3 {
  const bounds = getObjectBoundsRelativeToParent(object)
  if (!bounds) {
    return new THREE.Vector3()
  }

  return bounds.getSize(new THREE.Vector3())
}

export function getCadModelFitScale(
  object: THREE.Object3D,
  targetSize?: CadModelSize,
  fitMode: CadModelFitMode = "contain_within_bounds",
): [number, number, number] {
  if (!targetSize) {
    return [1, 1, 1]
  }

  const size = getLocalBoundsSize(object)

  const axisRatios: [number | null, number | null, number | null] = [
    size.x > 0 && Number.isFinite(targetSize[0]) && targetSize[0] > 0
      ? targetSize[0] / size.x
      : null,
    size.y > 0 && Number.isFinite(targetSize[1]) && targetSize[1] > 0
      ? targetSize[1] / size.y
      : null,
    size.z > 0 && Number.isFinite(targetSize[2]) && targetSize[2] > 0
      ? targetSize[2] / size.z
      : null,
  ]

  if (fitMode === "fill_bounds") {
    return [axisRatios[0] ?? 1, axisRatios[1] ?? 1, axisRatios[2] ?? 1]
  }

  const validRatios = axisRatios.filter(
    (ratio): ratio is number => ratio !== null && Number.isFinite(ratio),
  )
  const uniformScale = validRatios.length > 0 ? Math.min(...validRatios) : 1
  return [uniformScale, uniformScale, uniformScale]
}

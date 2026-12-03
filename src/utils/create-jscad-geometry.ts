import jscad from "@jscad/modeling"
import { convertCSGToThreeGeom } from "jscad-electronics/vanilla"
import {
  executeJscadOperations,
  resolveReferencePlanes,
  type JscadOperation,
} from "jscad-planner"
import type { BufferGeometry } from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"

/** Independent roots keep their own colors and surfaces. Only concatenate the
 * render buffers; a boolean union would change the authored model. The caller
 * owns the returned geometry; temporary buffers are released here.
 */
export function createJscadGeometry(
  plan: JscadOperation | JscadOperation[],
): BufferGeometry | undefined {
  const geometries: BufferGeometry[] = []
  let result: BufferGeometry | undefined
  try {
    for (const root of Array.isArray(plan) ? plan : [plan]) {
      const { geometry } = resolveReferencePlanes(root)
      if (!geometry) continue
      const solid = executeJscadOperations(jscad as any, geometry)
      if (solid && (solid.polygons || solid.sides))
        geometries.push(convertCSGToThreeGeom(solid))
    }
    if (!geometries.length) return undefined
    result =
      geometries.length === 1
        ? geometries[0]
        : (mergeGeometries(geometries) ?? undefined)
    if (!result) throw new Error("Cannot merge JSCAD root render buffers")
    return result
  } finally {
    for (const geometry of geometries)
      if (geometry !== result) geometry.dispose()
  }
}

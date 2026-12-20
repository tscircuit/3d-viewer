import * as THREE from "three"
import { BufferGeometry, Float32BufferAttribute } from "three"

const isValidVertex3 = (v: unknown): v is [number, number, number] =>
  Array.isArray(v) &&
  v.length >= 3 &&
  Number.isFinite(v[0]) &&
  Number.isFinite(v[1]) &&
  Number.isFinite(v[2])

export function createGeometryFromPolygons(polygons: any[]) {
  const geometry = new BufferGeometry()
  const vertices: number[] = []
  const normals: number[] = []

  for (const polygon of polygons ?? []) {
    const polyVertices = polygon?.vertices
    if (!Array.isArray(polyVertices) || polyVertices.length < 3) continue
    const first = polyVertices[0]
    if (!isValidVertex3(first)) continue

    // Create triangles from polygon vertices
    for (let i = 1; i < polyVertices.length - 1; i++) {
      const second = polyVertices[i]
      const third = polyVertices[i + 1]
      if (!isValidVertex3(second) || !isValidVertex3(third)) continue

      vertices.push(
        first[0],
        first[1],
        first[2], // First vertex
        second[0],
        second[1],
        second[2], // Second vertex
        third[0],
        third[1],
        third[2], // Third vertex
      )

      // Add normal for each vertex of the triangle
      const v1 = new THREE.Vector3(first[0], first[1], first[2])
      const v2 = new THREE.Vector3(second[0], second[1], second[2])
      const v3 = new THREE.Vector3(third[0], third[1], third[2])
      const normal = new THREE.Vector3()
        .crossVectors(
          new THREE.Vector3().subVectors(v2, v1),
          new THREE.Vector3().subVectors(v3, v1),
        )
        .normalize()

      normals.push(
        normal.x,
        normal.y,
        normal.z,
        normal.x,
        normal.y,
        normal.z,
        normal.x,
        normal.y,
        normal.z,
      )
    }
  }

  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3))
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3))
  return geometry
}

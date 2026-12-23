import * as THREE from "three"

export type SectionAxis = "x" | "y" | "z"
export type Point2 = [number, number]
export interface SectionSpec {
  axis: SectionAxis
  offset: number
  flipped: boolean
}

/** Self-contained so the exact same loop builder can run in a Blob worker.
 * Follows gltf-slice's welded segment graph and nested-loop cap approach.
 * Open chains are deliberately left uncapped; cavities must remain empty.
 */
export function findSectionLoops(input: {
  positions: Float32Array
  axis: SectionAxis
  offset: number
  epsilon?: number
}): { loops: Point2[][]; openChains: number } {
  const { positions, axis, offset, epsilon = 0.00001 } = input
  const k = axis === "x" ? 0 : axis === "y" ? 1 : 2
  const len = positions.length
  let minimum = Infinity,
    maximum = -Infinity
  for (let i = k; i < len; i += 3) {
    const value = positions[i]!
    if (value < minimum) minimum = value
    if (value > maximum) maximum = value
  }
  if (offset <= minimum + epsilon || offset >= maximum - epsilon)
    return { loops: [], openChains: 0 }
  const u = (k + 1) % 3
  const v = (k + 2) % 3
  const invEps = 1 / epsilon
  const keyToId = new Map<number | string, number>()
  const points: Point2[] = []
  const orderKeys: string[] = []
  const adjacency: number[][] = []
  const edgeA: number[] = []
  const edgeB: number[] = []
  const seenEdges = new Set<number>()
  const negEps = -epsilon
  // Keep 2D quantized vertex keys and edge pair keys exact in JS numbers.
  const QUANT_HALF = 33554432
  const PAIR_STRIDE = 67108864

  for (let i = 0; i < len; i += 9) {
    const d0 = positions[i + k]! - offset
    const d1 = positions[i + 3 + k]! - offset
    const d2 = positions[i + 6 + k]! - offset
    if (
      (d0 > epsilon && d1 > epsilon && d2 > epsilon) ||
      (d0 < negEps && d1 < negEps && d2 < negEps)
    )
      continue
    const on0 = d0 >= negEps && d0 <= epsilon
    const on1 = d1 >= negEps && d1 <= epsilon
    const on2 = d2 >= negEps && d2 <= epsilon
    const onPlane = (on0 ? 1 : 0) + (on1 ? 1 : 0) + (on2 ? 1 : 0)
    if (onPlane === 3) continue
    const hasPos = d0 > epsilon || d1 > epsilon || d2 > epsilon
    const hasNeg = d0 < negEps || d1 < negEps || d2 < negEps
    if (!(hasPos && hasNeg) && !(onPlane === 2 && hasNeg)) continue

    let k0: number | string = 0
    let k1: number | string = 0
    let p0x = 0,
      p0y = 0,
      p1x = 0,
      p1y = 0
    let q0x = 0,
      q0y = 0,
      q1x = 0,
      q1y = 0
    let uniqueCount = 0

    for (let j = 0; j < 3; j++) {
      const da = j === 0 ? d0 : j === 1 ? d1 : d2
      const db = j === 0 ? d1 : j === 1 ? d2 : d0
      const a = i + j * 3
      let hx = 0,
        hy = 0,
        hasHit = false
      if (da >= negEps && da <= epsilon) {
        hx = positions[a + u]!
        hy = positions[a + v]!
        hasHit = true
      } else if (da > 0 !== db > 0 && (db < negEps || db > epsilon)) {
        const b = i + (j === 2 ? 0 : (j + 1) * 3)
        const t = da / (da - db)
        hx = positions[a + u]! + t * (positions[b + u]! - positions[a + u]!)
        hy = positions[a + v]! + t * (positions[b + v]! - positions[a + v]!)
        hasHit = true
      }
      if (!hasHit) continue
      const qx = Math.round(hx * invEps)
      const qy = Math.round(hy * invEps)
      const hk: number | string =
        qx >= -QUANT_HALF &&
        qx < QUANT_HALF &&
        qy >= -QUANT_HALF &&
        qy < QUANT_HALF
          ? (qx + QUANT_HALF) * PAIR_STRIDE + (qy + QUANT_HALF)
          : `${qx},${qy}`
      if (uniqueCount === 0) {
        k0 = hk
        p0x = hx
        p0y = hy
        q0x = qx
        q0y = qy
        uniqueCount = 1
      } else if (hk === k0) {
        p0x = hx
        p0y = hy
      } else if (uniqueCount === 1) {
        k1 = hk
        p1x = hx
        p1y = hy
        q1x = qx
        q1y = qy
        uniqueCount = 2
      } else if (hk === k1) {
        p1x = hx
        p1y = hy
      } else {
        uniqueCount = 3
        break
      }
    }

    if (uniqueCount !== 2) continue
    let idA = keyToId.get(k0)
    if (idA === undefined) {
      idA = points.length
      keyToId.set(k0, idA)
      points.push([p0x, p0y])
      orderKeys.push(`${q0x},${q0y}`)
      adjacency.push([])
    } else {
      points[idA] = [p0x, p0y]
    }
    let idB = keyToId.get(k1)
    if (idB === undefined) {
      idB = points.length
      keyToId.set(k1, idB)
      points.push([p1x, p1y])
      orderKeys.push(`${q1x},${q1y}`)
      adjacency.push([])
    } else {
      points[idB] = [p1x, p1y]
    }
    const lo = idA < idB ? idA : idB
    const hi = idA < idB ? idB : idA
    const edgeKey = lo * PAIR_STRIDE + hi
    if (seenEdges.has(edgeKey)) continue
    seenEdges.add(edgeKey)
    const edgeIndex = edgeA.length
    // Match the baseline traversal direction: start at the lexicographically
    // smaller quantized vertex key so junction choices are identical.
    if (orderKeys[idA]! < orderKeys[idB]!) {
      edgeA.push(idA)
      edgeB.push(idB)
    } else {
      edgeA.push(idB)
      edgeB.push(idA)
    }
    adjacency[lo]!.push(edgeIndex)
    adjacency[hi]!.push(edgeIndex)
  }

  const numEdges = edgeA.length
  const edgeUsed = new Uint8Array(numEdges)
  const loops: Point2[][] = []
  let openChains = 0
  let edgeCursor = 0

  while (edgeCursor < numEdges) {
    while (edgeCursor < numEdges && edgeUsed[edgeCursor]) edgeCursor++
    if (edgeCursor >= numEdges) break
    const start = edgeA[edgeCursor]!
    const next = edgeB[edgeCursor]!
    edgeUsed[edgeCursor] = 1
    edgeCursor++

    const path: Point2[] = [points[start]!]
    let previous = start
    let current = next

    while (current !== start) {
      path.push(points[current]!)
      const incident = adjacency[current]!
      let chosenEdge = -1
      let chosenNext = -1
      let available = 0

      for (let m = 0; m < incident.length; m++) {
        const e = incident[m]!
        if (edgeUsed[e]) continue
        available++
        if (available === 1) {
          chosenEdge = e
          chosenNext = edgeA[e] === current ? edgeB[e]! : edgeA[e]!
        }
      }

      if (available === 0) break

      // Prefer the straightest continuation only at welded junctions (degree > 2).
      if (available > 1) {
        const p = points[previous]!
        const c = points[current]!
        const dx = c[0] - p[0]
        const dy = c[1] - p[1]
        let bestScore = -Infinity
        for (let m = 0; m < incident.length; m++) {
          const e = incident[m]!
          if (edgeUsed[e]) continue
          const neighbor = edgeA[e] === current ? edgeB[e]! : edgeA[e]!
          const n = points[neighbor]!
          const nx = n[0] - c[0]
          const ny = n[1] - c[1]
          const norm = Math.hypot(nx, ny) || 1
          const score = (dx * nx + dy * ny) / norm
          if (score > bestScore) {
            bestScore = score
            chosenEdge = e
            chosenNext = neighbor
          }
        }
      }

      edgeUsed[chosenEdge] = 1
      previous = current
      current = chosenNext
    }

    if (current === start && path.length >= 3) loops.push(path)
    else openChains++
  }
  return { loops, openChains }
}

function contains(p: Point2, polygon: Point2[]) {
  let inside = false
  const px = p[0],
    py = p[1]
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!,
      b = polygon[j]!
    if (
      a[1] > py !== b[1] > py &&
      px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside
  }
  return inside
}

interface RingEntry {
  points: Point2[]
  area: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  parent: number
  depth: number
}

interface QuadNode {
  minX: number
  minY: number
  maxX: number
  maxY: number
  midX: number
  midY: number
  depth: number
  items: number[]
  children: [QuadNode, QuadNode, QuadNode, QuadNode] | null
}

const QUAD_MAX_ITEMS = 16
const QUAD_MAX_DEPTH = 10

function createQuadNode(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  depth: number,
): QuadNode {
  return {
    minX,
    minY,
    maxX,
    maxY,
    midX: (minX + maxX) * 0.5,
    midY: (minY + maxY) * 0.5,
    depth,
    items: [],
    children: null,
  }
}

function quadrantForBox(node: QuadNode, ring: RingEntry): number {
  const left = ring.maxX <= node.midX
  const right = ring.minX >= node.midX
  const bottom = ring.maxY <= node.midY
  const top = ring.minY >= node.midY
  if (bottom) {
    if (left) return 0
    if (right) return 1
  } else if (top) {
    if (left) return 2
    if (right) return 3
  }
  return -1
}

function insertRing(node: QuadNode, ringIndex: number, rings: RingEntry[]) {
  let current = node
  const ring = rings[ringIndex]!
  while (true) {
    if (current.children) {
      const q = quadrantForBox(current, ring)
      if (q !== -1) {
        current = current.children[q]!
        continue
      }
      current.items.push(ringIndex)
      return
    }
    current.items.push(ringIndex)
    if (
      current.items.length <= QUAD_MAX_ITEMS ||
      current.depth >= QUAD_MAX_DEPTH ||
      current.midX === current.minX ||
      current.midY === current.minY
    )
      return

    const { minX, minY, maxX, maxY, midX, midY, depth } = current
    const nextDepth = depth + 1
    current.children = [
      createQuadNode(minX, minY, midX, midY, nextDepth),
      createQuadNode(midX, minY, maxX, midY, nextDepth),
      createQuadNode(minX, midY, midX, maxY, nextDepth),
      createQuadNode(midX, midY, maxX, maxY, nextDepth),
    ]
    const existing = current.items
    current.items = []
    for (let i = 0; i < existing.length; i++) {
      const idx = existing[i]!
      const q = quadrantForBox(current, rings[idx]!)
      if (q !== -1) current.children[q]!.items.push(idx)
      else current.items.push(idx)
    }
    return
  }
}

function findEnclosingRing(
  root: QuadNode,
  point: Point2,
  rings: RingEntry[],
): number {
  const px = point[0],
    py = point[1]
  let bestParent = -1
  let current: QuadNode | null = root
  while (current) {
    const items = current.items
    // Items are appended in ascending ring index; scanning backwards finds the
    // innermost enclosing parent in this node first.
    for (let m = items.length - 1; m >= 0; m--) {
      const j = items[m]!
      if (j <= bestParent) break
      const candidate = rings[j]!
      if (
        px >= candidate.minX &&
        px <= candidate.maxX &&
        py >= candidate.minY &&
        py <= candidate.maxY &&
        contains(point, candidate.points)
      ) {
        bestParent = j
        break
      }
    }
    if (!current.children) break
    const q: number =
      (py >= current.midY ? 2 : 0) + (px >= current.midX ? 1 : 0)
    current = current.children[q]!
  }
  return bestParent
}

export function buildSectionCap(loops: Point2[][], spec: SectionSpec) {
  let globalMinX = Infinity,
    globalMinY = Infinity,
    globalMaxX = -Infinity,
    globalMaxY = -Infinity

  const rings: RingEntry[] = loops
    .map((points) => {
      let area2 = 0
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity
      for (let p = 0, q = points.length - 1; p < points.length; q = p++) {
        const a = points[q]!,
          b = points[p]!
        area2 += a[0] * b[1] - b[0] * a[1]
        if (b[0] < minX) minX = b[0]
        if (b[0] > maxX) maxX = b[0]
        if (b[1] < minY) minY = b[1]
        if (b[1] > maxY) maxY = b[1]
      }
      if (minX < globalMinX) globalMinX = minX
      if (minY < globalMinY) globalMinY = minY
      if (maxX > globalMaxX) globalMaxX = maxX
      if (maxY > globalMaxY) globalMaxY = maxY
      return {
        points,
        area: Math.abs(area2) * 0.5,
        minX,
        minY,
        maxX,
        maxY,
        parent: -1,
        depth: 0,
      }
    })
    .sort((a, b) => b.area - a.area)

  const useQuadtree =
    rings.length > QUAD_MAX_ITEMS &&
    globalMinX < globalMaxX &&
    globalMinY < globalMaxY
  const quadRoot = useQuadtree
    ? createQuadNode(globalMinX, globalMinY, globalMaxX, globalMaxY, 0)
    : null

  const holesByParent: Point2[][][] = Array.from(
    { length: rings.length },
    () => [],
  )

  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i]!
    const point = ring.points[0]!
    if (quadRoot) {
      ring.parent = findEnclosingRing(quadRoot, point, rings)
      insertRing(quadRoot, i, rings)
    } else {
      const px = point[0],
        py = point[1]
      for (let j = i - 1; j >= 0; j--) {
        const candidate = rings[j]!
        if (
          px >= candidate.minX &&
          px <= candidate.maxX &&
          py >= candidate.minY &&
          py <= candidate.maxY &&
          contains(point, candidate.points)
        ) {
          ring.parent = j
          break
        }
      }
    }
    ring.depth = ring.parent < 0 ? 0 : rings[ring.parent]!.depth + 1
    if (ring.depth % 2 === 1 && ring.parent >= 0) {
      holesByParent[ring.parent]!.push(ring.points)
    }
  }

  const positions: number[] = [],
    uv: number[] = []
  const k = spec.axis === "x" ? 0 : spec.axis === "y" ? 1 : 2
  const offset = spec.offset
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i]!
    if (ring.depth % 2) continue
    const contour = ring.points.map((p) => new THREE.Vector2(p[0], p[1]))
    const holes = holesByParent[i]!.map((pts) =>
      pts.map((p) => new THREE.Vector2(p[0], p[1])),
    )
    // ShapeUtils may remove duplicate end vertices; flatten after triangulating.
    const triangles = THREE.ShapeUtils.triangulateShape(contour, holes)
    const flat = holes.length ? [...contour, ...holes.flat()] : contour
    for (let t = 0; t < triangles.length; t++) {
      const triangle = triangles[t]!
      const i0 = spec.flipped ? triangle[0]! : triangle[2]!
      const i1 = triangle[1]!
      const i2 = spec.flipped ? triangle[2]! : triangle[0]!
      const p0 = flat[i0]!
      const p1 = flat[i1]!
      const p2 = flat[i2]!
      if (k === 0) {
        positions.push(
          offset,
          p0.x,
          p0.y,
          offset,
          p1.x,
          p1.y,
          offset,
          p2.x,
          p2.y,
        )
      } else if (k === 1) {
        positions.push(
          p0.y,
          offset,
          p0.x,
          p1.y,
          offset,
          p1.x,
          p2.y,
          offset,
          p2.x,
        )
      } else {
        positions.push(
          p0.x,
          p0.y,
          offset,
          p1.x,
          p1.y,
          offset,
          p2.x,
          p2.y,
          offset,
        )
      }
      // A fixed physical scale keeps hatching stable across meshes and movement.
      uv.push(
        p0.x * 0.125,
        p0.y * 0.125,
        p1.x * 0.125,
        p1.y * 0.125,
        p2.x * 0.125,
        p2.y * 0.125,
      )
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  )
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  return geometry
}

export function sectionPlane(spec: SectionSpec) {
  const normal = new THREE.Vector3()
  normal[spec.axis] = spec.flipped ? -1 : 1
  return new THREE.Plane(normal, -spec.offset * normal[spec.axis])
}

/** Same 45-degree tile and colors as gltf-slice/create-hatch-texture. */
export function createSectionHatch() {
  const size = 128,
    data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const color =
        (x + size - 1 - y) % 16 < 3 ? [52, 49, 45, 255] : [255, 214, 102, 255]
      data.set(color, (y * size + x) * 4)
    }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

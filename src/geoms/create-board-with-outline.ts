import { extrudeLinear } from "@jscad/modeling/src/operations/extrusions"
import { subtract } from "@jscad/modeling/src/operations/booleans"
import {
  circle,
  cuboid,
  polygon,
  rectangle,
  roundedRectangle,
} from "@jscad/modeling/src/primitives"
import type { Geom2, Geom3 } from "@jscad/modeling/src/geometries/types"
import type { Vec2 } from "@jscad/modeling/src/maths/types"
import type { PcbCutout, Point } from "circuit-json"
import { rotateZ, translate } from "@jscad/modeling/src/operations/transforms"
import { expand } from "@jscad/modeling/src/operations/expansions"
import {
  clampRectBorderRadius,
  extractRectBorderRadius,
} from "../utils/rect-border-radius"

const CUTOUT_ROUNDED_SEGMENTS = 64

export const arePointsClockwise = (points: Vec2[]): boolean => {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length
    area += points[i]![0] * points[j]![1]
    area -= points[j]![0] * points[i]![1]
  }
  const signedArea = area / 2
  return signedArea <= 0
}

export const createCutoutGeom2 = (cutout: PcbCutout): Geom2 | null => {
  switch (cutout.shape) {
    case "rect": {
      if (cutout.width <= 0 || cutout.height <= 0) return null
      const rectCornerRadius = clampRectBorderRadius(
        cutout.width,
        cutout.height,
        extractRectBorderRadius(cutout),
      )
      let shape: Geom2 =
        rectCornerRadius > 0
          ? roundedRectangle({
              size: [cutout.width, cutout.height],
              roundRadius: rectCornerRadius,
              segments: CUTOUT_ROUNDED_SEGMENTS,
            })
          : rectangle({ size: [cutout.width, cutout.height] })
      if (cutout.rotation) {
        shape = rotateZ((cutout.rotation * Math.PI) / 180, shape)
      }
      return translate([cutout.center.x, cutout.center.y, 0], shape)
    }
    case "circle": {
      if (cutout.radius <= 0) return null
      return circle({
        center: [cutout.center.x, cutout.center.y],
        radius: cutout.radius,
      })
    }
    case "polygon": {
      let pointsVec2: Vec2[] = cutout.points.map((p) => [p.x, p.y])
      if (pointsVec2.length < 3) {
        console.warn(
          `PCB Cutout [${cutout.pcb_cutout_id}] polygon has fewer than 3 points, skipping.`,
        )
        return null
      }
      if (arePointsClockwise(pointsVec2)) {
        pointsVec2 = pointsVec2.reverse()
      }
      return polygon({ points: pointsVec2 })
    }
    default:
      return null
  }
}

export const createBoardGeomWithCutouts = (
  board: {
    center: { x: number; y: number }
    width?: number
    height?: number
    outline?: Point[]
  },
  depth = 1.2,
  cutouts: PcbCutout[] = [],
): { boardGeom: Geom3; cutoutsAppliedIn2d: boolean } => {
  if (cutouts.length > 0) {
    try {
      let board2d: Geom2
      if (board.outline && board.outline.length > 0) {
        let outlineVec2: Vec2[] = board.outline.map((p) => [p.x, p.y])
        if (arePointsClockwise(outlineVec2)) {
          outlineVec2 = outlineVec2.reverse()
        }
        board2d = polygon({ points: outlineVec2 })
      } else {
        board2d = rectangle({
          size: [board.width ?? 10, board.height ?? 10],
          center: [board.center.x, board.center.y],
        })
      }

      const cutout2ds = cutouts
        .map((cutout) => createCutoutGeom2(cutout))
        .filter((geom): geom is Geom2 => geom !== null && geom.sides.length > 0)

      const result2d =
        cutout2ds.length > 0 ? subtract(board2d, ...cutout2ds) : board2d

      if (result2d.sides.length > 0) {
        return {
          boardGeom: translate(
            [0, 0, -depth / 2],
            extrudeLinear({ height: depth }, result2d),
          ),
          cutoutsAppliedIn2d: true,
        }
      }
    } catch {
      // Fall back to 3D board + sequential cutout subtraction for degenerate inputs.
    }
  }

  const boardGeom =
    board.outline && board.outline.length > 0
      ? createBoardGeomWithOutline({ outline: board.outline }, depth)
      : cuboid({
          size: [board.width ?? 10, board.height ?? 10, depth],
          center: [board.center.x, board.center.y, 0],
        })

  return { boardGeom, cutoutsAppliedIn2d: false }
}

type CreateBoardGeomWithOutlineOptions = {
  xyOutset?: number
}

export const createBoardGeomWithOutline = (
  board: { center?: { x: number; y: number }; outline: Point[] },
  depth = 1.2,
  options: CreateBoardGeomWithOutlineOptions = {},
): Geom3 => {
  const { xyOutset = 0 } = options
  const { outline } = board
  let outlineVec2: Vec2[] = outline.map((point) => [point.x, point.y])

  if (arePointsClockwise(outlineVec2)) {
    outlineVec2 = outlineVec2.reverse()
  }

  let shape: Geom2 = polygon({ points: outlineVec2 })

  if (xyOutset !== 0) {
    shape = expand({ delta: xyOutset, corners: "edge" }, shape)
  }

  let boardGeom: Geom3 = extrudeLinear({ height: depth }, shape)

  boardGeom = translate([0, 0, -depth / 2], boardGeom)

  return boardGeom
}

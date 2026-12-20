import { expect, test } from "bun:test"
import type { AnyCircuitElement, PcbBoard } from "circuit-json"
import * as THREE from "three"
import { createRotationPlayback } from "../src/assembly-explosion/rotation-playback"
import { fitCameraToBounds } from "../src/reference-objects/fit-camera-to-bounds"
import {
  buildSectionCap,
  findSectionLoops,
} from "../src/sections/section-geometry"
import { getCadModelFitScale } from "../src/utils/cad-model-fit"
import { getInitialCameraPosition } from "../src/utils/get-initial-camera-position"
import { getLayerTextureResolution } from "../src/utils/layer-texture-resolution"

test("getCadModelFitScale upscales planar meshes in contain_within_bounds and guards invalid targetSize", () => {
  const planar = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  const scale = getCadModelFitScale(
    planar,
    [10, 10, 10],
    "contain_within_bounds",
  )
  expect(scale[0]).toBeCloseTo(5)
  expect(scale[1]).toBeCloseTo(5)
  expect(scale[2]).toBeCloseTo(5)

  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2))
  const invalidFill = getCadModelFitScale(
    box,
    [Number.NaN, -4, Number.POSITIVE_INFINITY],
    "fill_bounds",
  )
  expect(invalidFill).toEqual([1, 1, 1])

  const invalidContain = getCadModelFitScale(
    box,
    [Number.NaN, 0, -2],
    "contain_within_bounds",
  )
  expect(invalidContain).toEqual([1, 1, 1])
})

test("fitCameraToBounds guards zero aspect, invalid padding, and collapsed orthographic frustum", () => {
  const bounds = { minX: -5, maxX: 5, minY: -5, maxY: 5, minZ: -1, maxZ: 1 }

  const persp = new THREE.PerspectiveCamera(45, 0, 0.1, 100)
  const perspRes = fitCameraToBounds(persp, null, bounds, Number.NaN)
  expect(Number.isFinite(perspRes.distance)).toBe(true)
  expect(perspRes.distance).toBeGreaterThan(0)
  expect(Number.isFinite(persp.far)).toBe(true)
  expect(Number.isFinite(persp.position.x)).toBe(true)
  expect(Number.isFinite(persp.position.y)).toBe(true)
  expect(Number.isFinite(persp.position.z)).toBe(true)

  const ortho = new THREE.OrthographicCamera(0, 0, 10, -10, 0.1, 100)
  ortho.zoom = 1
  fitCameraToBounds(ortho, null, bounds, 0)
  expect(Number.isFinite(ortho.zoom)).toBe(true)
  expect(ortho.zoom).toBeGreaterThan(0)
})

test("section-geometry guards empty/degenerate loops, invalid epsilon/offset, and trailing positions while remaining serializable", () => {
  const cap = buildSectionCap(
    [
      [],
      [
        [0, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4],
      ],
    ],
    { axis: "z", offset: 0, flipped: false },
  )
  expect(cap.getAttribute("position").count).toBe(6)

  const box = new THREE.BoxGeometry(4, 4, 4).toNonIndexed()
  const basePos = box.getAttribute("position").array as Float32Array
  const withTrailing = new Float32Array(basePos.length + 3)
  withTrailing.set(basePos)

  expect(
    findSectionLoops({
      positions: withTrailing,
      axis: "x",
      offset: Number.NaN,
    }),
  ).toEqual({ loops: [], openChains: 0 })

  const zeroEps = findSectionLoops({
    positions: withTrailing,
    axis: "x",
    offset: 0,
    epsilon: 0,
  })
  expect(zeroEps.loops).toHaveLength(1)
  expect(zeroEps.openChains).toBe(0)

  const workerFn = new Function(`return (${findSectionLoops.toString()})`)()
  expect(
    workerFn({
      positions: withTrailing,
      axis: "x",
      offset: 0,
      epsilon: 0,
    }),
  ).toEqual(zeroEps)
})

test("getInitialCameraPosition guards non-finite boardDimensions and boardCenter", () => {
  const nanDims = getInitialCameraPosition({
    boardDimensions: { width: Number.NaN, height: Number.POSITIVE_INFINITY },
    boardCenter: { x: 10, y: 20 },
  })
  expect(nanDims.every(Number.isFinite)).toBe(true)

  const nanCenter = getInitialCameraPosition({
    boardDimensions: { width: 20, height: 10 },
    boardCenter: { x: Number.NaN, y: 0 },
  })
  expect(nanCenter).toEqual([5, -5, 5])
})

test("getLayerTextureResolution guards non-finite or non-positive resolution options", () => {
  const board: PcbBoard = {
    type: "pcb_board",
    pcb_board_id: "board_0",
    center: { x: 0, y: 0 },
    width: 40,
    height: 30,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  }

  const nanRes = getLayerTextureResolution(board, Number.NaN)
  expect(Number.isFinite(nanRes)).toBe(true)
  expect(nanRes).toBeGreaterThan(0)

  const badOpts = getLayerTextureResolution(board, 32, {
    maxTexturePixels: -100,
    maxTextureDimension: 0,
    minTextureResolution: Number.NaN,
  })
  expect(Number.isFinite(badOpts)).toBe(true)
  expect(badOpts).toBeGreaterThan(0)
})

test("createRotationPlayback tolerates a move referencing a missing stage ID", () => {
  const assembled = [
    {
      type: "cad_component",
      cad_component_id: "cad_1",
      position: { x: 0, y: 0, z: 0 },
    },
    {
      type: "cad_explosion_stage",
      cad_explosion_stage_id: "stage_1",
      name: "Stage 1",
      order: 0,
      cad_component_ids: ["cad_1"],
    },
    {
      type: "cad_explosion_move",
      cad_explosion_move_id: "move_1",
      cad_explosion_stage_id: "stage_1",
      order: 0,
      targets: [
        { type: "cad_component", cad_component_id: "cad_1" },
        {
          type: "cad_explosion_stage",
          cad_explosion_stage_id: "missing_stage",
        },
      ],
      translation: { x: 10, y: 0, z: 0 },
    },
  ] as unknown as AnyCircuitElement[]

  const play = createRotationPlayback(assembled, [
    {
      stageName: "Stage 1",
      axis: "z",
      angleDegrees: 90,
      pivot: [0, 0, 0],
    },
  ])
  const result = play({
    circuitJson: assembled,
    stageIndex: 0,
    stageProgress: 1,
  } as any)
  expect(result.assemblyTransforms?.has("cad_1")).toBe(true)
})

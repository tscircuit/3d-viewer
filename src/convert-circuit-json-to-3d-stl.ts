import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import Debug from "debug"
import * as THREE from "three"
import { addCadComponentToScene } from "./stl-export/add-cad-component-to-scene"
import { buildBoardGeomsForStl } from "./stl-export/build-board-geoms-for-stl"
import { exportSceneToStl } from "./stl-export/export-scene-to-stl"
import { createCadCableObject, getCadCables } from "./three-components/CadCable"
import { createGeometryFromPolygons } from "./utils/create-geometry-from-polygons"

export interface CircuitToStlOptions {
  binary?: boolean
  includeBoard?: boolean
  simplifiedBoard?: boolean
}

const log = Debug("tscircuit:3d-viewer:convert-circuit-json-to-3d-stl")

export async function convertCircuitJsonTo3dStl(
  circuitJson: AnyCircuitElement[],
  options: CircuitToStlOptions & { binary: true },
): Promise<ArrayBuffer>
export async function convertCircuitJsonTo3dStl(
  circuitJson: AnyCircuitElement[],
  options?: CircuitToStlOptions & { binary?: false },
): Promise<string>
export async function convertCircuitJsonTo3dStl(
  circuitJson: AnyCircuitElement[],
  options?: CircuitToStlOptions,
): Promise<string | ArrayBuffer>
export async function convertCircuitJsonTo3dStl(
  circuitJson: AnyCircuitElement[],
  options: CircuitToStlOptions = {},
): Promise<string | ArrayBuffer> {
  const {
    binary = false,
    includeBoard = true,
    simplifiedBoard = false,
  } = options

  const scene = new THREE.Scene()

  const components = su(circuitJson).cad_component.list()
  for (const component of components) {
    await addCadComponentToScene(component, scene)
  }

  for (const cable of getCadCables(circuitJson)) {
    try {
      scene.add(createCadCableObject(cable))
    } catch (error) {
      log(`Failed to build CAD cable ${cable.cad_cable_id} for STL`, error)
    }
  }

  if (includeBoard) {
    const boardGeoms = buildBoardGeomsForStl({
      circuitJson,
      simplifiedBoard,
    })
    const boardMaterial = new THREE.MeshBasicMaterial()
    for (const boardGeom of boardGeoms) {
      if (!boardGeom.polygons || boardGeom.polygons.length === 0) continue
      const geometry = createGeometryFromPolygons(boardGeom.polygons)
      scene.add(new THREE.Mesh(geometry, boardMaterial))
    }
  }

  return exportSceneToStl(scene, { binary })
}

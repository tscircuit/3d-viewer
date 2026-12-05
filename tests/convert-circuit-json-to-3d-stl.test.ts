import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import * as THREE from "three"
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js"
import { convertCircuitJsonTo3dStl, exportSceneToStl } from "../src/index"

test("convertCircuitJsonTo3dStl combines board and multiple 3D component models in world space", async () => {
  const holderBytes = await Bun.file(
    new URL("../stories/assets/gimbal-phone-holder.stl", import.meta.url),
  ).arrayBuffer()
  const holderBase64 = Buffer.from(holderBytes).toString("base64")
  const holderDataUrl = `data:model/stl;base64,${holderBase64}`

  const circuitJson: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "board_main",
      center: { x: 0, y: 0 },
      width: 20,
      height: 10,
      thickness: 1.6,
      num_layers: 2,
      material: "fr4",
    },
    {
      type: "cad_component",
      cad_component_id: "cad_ic_soic8",
      pcb_component_id: "pcb_ic_soic8",
      source_component_id: "src_ic_soic8",
      anchor_alignment: "center",
      model_object_fit: "contain_within_bounds",
      position: { x: -4, y: 0, z: 0.8 },
      rotation: { x: 0, y: 0, z: 90 },
      footprinter_string: "soic8",
    },
    {
      type: "cad_component",
      cad_component_id: "cad_jscad_post",
      pcb_component_id: "pcb_jscad_post",
      source_component_id: "src_jscad_post",
      anchor_alignment: "center",
      model_object_fit: "contain_within_bounds",
      position: { x: 25, y: 12, z: 2 },
      rotation: { x: 0, y: 0, z: 0 },
      model_jscad: {
        type: "cube",
        size: 4,
      },
    },
    {
      type: "cad_component",
      cad_component_id: "cad_external_stl",
      pcb_component_id: "pcb_external_stl",
      source_component_id: "src_external_stl",
      anchor_alignment: "center",
      model_object_fit: "contain_within_bounds",
      position: { x: 4, y: -2, z: 1 },
      rotation: { x: 0, y: 0, z: 0 },
      model_stl_url: holderDataUrl,
    },
  ]

  const boardOnlyStl = await convertCircuitJsonTo3dStl(circuitJson.slice(0, 1))
  const componentsOnlyStl = await convertCircuitJsonTo3dStl(circuitJson, {
    includeBoard: false,
  })
  const combinedAsciiStl = await convertCircuitJsonTo3dStl(circuitJson)

  expect(combinedAsciiStl.startsWith("solid exported")).toBe(true)
  expect(combinedAsciiStl.trimEnd().endsWith("endsolid exported")).toBe(true)

  const loader = new STLLoader()
  const boardGeom = loader.parse(boardOnlyStl)
  const componentsGeom = loader.parse(componentsOnlyStl)
  const combinedGeom = loader.parse(combinedAsciiStl)

  const boardTriangles = boardGeom.getAttribute("position").count / 3
  const componentTriangles = componentsGeom.getAttribute("position").count / 3
  const combinedTriangles = combinedGeom.getAttribute("position").count / 3

  expect(boardTriangles).toBeGreaterThan(0)
  expect(componentTriangles).toBeGreaterThan(500)
  expect(combinedTriangles).toBe(boardTriangles + componentTriangles)

  combinedGeom.computeBoundingBox()
  const bbox = combinedGeom.boundingBox!
  expect(bbox.min.x).toBeLessThanOrEqual(-9.9)
  expect(bbox.max.x).toBeGreaterThanOrEqual(26.9)
  expect(bbox.max.y).toBeGreaterThanOrEqual(13.9)

  const combinedBinaryStl = await convertCircuitJsonTo3dStl(circuitJson, {
    binary: true,
  })
  expect(combinedBinaryStl).toBeInstanceOf(ArrayBuffer)
  const headerView = new DataView(combinedBinaryStl)
  const binaryTriangles = headerView.getUint32(80, true)
  expect(binaryTriangles).toBe(combinedTriangles)
  expect(combinedBinaryStl.byteLength).toBe(84 + binaryTriangles * 50)

  const parsedBinaryGeom = loader.parse(combinedBinaryStl)
  expect(parsedBinaryGeom.getAttribute("position").count / 3).toBe(
    combinedTriangles,
  )
})

test("exportSceneToStl applies nested world transforms across multiple meshes", () => {
  const rootGroup = new THREE.Group()
  const childGroup = new THREE.Group()
  childGroup.position.set(15, -5, 3)

  const firstMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2))
  const secondMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2))
  secondMesh.position.set(5, 0, 0)
  childGroup.add(secondMesh)

  rootGroup.add(firstMesh)
  rootGroup.add(childGroup)

  const stlText = exportSceneToStl(rootGroup)
  const parsedGeom = new STLLoader().parse(stlText)
  parsedGeom.computeBoundingBox()

  expect(parsedGeom.getAttribute("position").count / 3).toBe(24)
  expect(parsedGeom.boundingBox!.min.x).toBeCloseTo(-1, 4)
  expect(parsedGeom.boundingBox!.max.x).toBeCloseTo(21, 4)
  expect(parsedGeom.boundingBox!.min.y).toBeCloseTo(-6, 4)
  expect(parsedGeom.boundingBox!.max.z).toBeCloseTo(4, 4)
})

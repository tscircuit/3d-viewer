import type { Geom3 } from "@jscad/modeling/src/geometries/types"
import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement, PcbBoard } from "circuit-json"
import Debug from "debug"
import * as THREE from "three"
import { SVGRenderer } from "three/examples/jsm/renderers/SVGRenderer.js"
import { BoardGeomBuilder } from "./BoardGeomBuilder"
import { createSimplifiedBoardGeom } from "./soup-to-3d"
import { createCadCableObject, getCadCables } from "./three-components/CadCable"
import { createBoardMaterial } from "./utils/create-board-material"
import { createGeometryFromPolygons } from "./utils/create-geometry-from-polygons"
import { getBoardEdgeColor } from "./utils/get-board-edge-color"
import { getBoardsInPanel, resolveViewerBoard } from "./utils/panel-board"
import { renderComponent } from "./utils/render-component"

interface CircuitToSvgOptions {
  width?: number
  height?: number
  viewAngle?: "top" | "isometric" | "front" | "side"
  backgroundColor?: string
  padding?: number
  zoom?: number
  camera?: {
    position: {
      x: number
      y: number
      z: number
    }
    lookAt?: {
      x: number
      y: number
      z: number
    }
  }
}

const log = Debug("tscircuit:3d-viewer:convert-circuit-json-to-3d-svg")

function buildDetailedPanelGeoms(circuitJson: AnyCircuitElement[]): Geom3[] {
  let builtGeoms: Geom3[] = []
  const builder = new BoardGeomBuilder(circuitJson, (geoms) => {
    builtGeoms = geoms
  })
  while (!builder.step(100)) {}
  return builtGeoms.length > 0 ? builtGeoms : builder.getGeoms()
}

function addPanelChildOutlines({
  scene,
  boardsInPanel,
  outlineZ,
}: {
  scene: THREE.Scene
  boardsInPanel: PcbBoard[]
  outlineZ: number
}) {
  const outlineMaterial = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.65,
  })
  for (const board of boardsInPanel) {
    const points2d =
      board.outline && board.outline.length >= 3
        ? board.outline
        : board.width && board.height
          ? [
              {
                x: board.center.x - board.width / 2,
                y: board.center.y - board.height / 2,
              },
              {
                x: board.center.x + board.width / 2,
                y: board.center.y - board.height / 2,
              },
              {
                x: board.center.x + board.width / 2,
                y: board.center.y + board.height / 2,
              },
              {
                x: board.center.x - board.width / 2,
                y: board.center.y + board.height / 2,
              },
            ]
          : null
    if (!points2d || points2d.length < 3) continue
    const lineGeometry = new THREE.BufferGeometry().setFromPoints(
      points2d.map((pt) => new THREE.Vector3(pt.x, pt.y, outlineZ)),
    )
    scene.add(new THREE.LineLoop(lineGeometry, outlineMaterial))
  }
}

export async function convertCircuitJsonTo3dSvg(
  circuitJson: AnyCircuitElement[],
  options: CircuitToSvgOptions = {},
): Promise<string> {
  const {
    width = 800,
    height = 600,
    backgroundColor = "#ffffff",
    padding = 20,
    zoom = 1.5,
  } = options

  // Initialize scene and renderer
  const scene = new THREE.Scene()
  const renderer = new SVGRenderer()
  renderer.setSize(width, height)
  renderer.setClearColor(new THREE.Color(backgroundColor), 1)

  // Create camera with explicit type and parameters
  const camera = new THREE.OrthographicCamera()

  // Set camera properties
  const aspect = width / height
  const frustumSize = 100
  const halfFrustumSize = frustumSize / 2 / zoom

  // Set camera properties
  camera.left = -halfFrustumSize * aspect
  camera.right = halfFrustumSize * aspect
  camera.top = halfFrustumSize
  camera.bottom = -halfFrustumSize
  camera.near = -1000
  camera.far = 1000

  // Set camera position
  const position = options.camera?.position ?? { x: 0, y: 0, z: 100 }
  camera.position.set(position.x, position.y, position.z)

  // Set camera up vector
  camera.up.set(0, 1, 0)

  // Set camera look at
  const lookAt = options.camera?.lookAt ?? { x: 0, y: 0, z: 0 }
  camera.lookAt(new THREE.Vector3(lookAt.x, lookAt.y, lookAt.z))

  // Important: Update the camera matrix
  camera.updateProjectionMatrix()

  // Add lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, Math.PI / 2)
  scene.add(ambientLight)
  const pointLight = new THREE.PointLight(0xffffff, Math.PI / 4)
  pointLight.position.set(-10, -10, 10)
  scene.add(pointLight)

  // Add components
  const components = su(circuitJson).cad_component.list()
  for (const component of components) {
    await renderComponent(component, scene)
  }

  for (const cable of getCadCables(circuitJson)) {
    try {
      scene.add(createCadCableObject(cable))
    } catch (error) {
      log(`Failed to render CAD cable ${cable.cad_cable_id}`, error)
    }
  }

  const panels = su(circuitJson).pcb_panel.list()
  const boards = su(circuitJson).pcb_board.list()
  const viewerBoard = resolveViewerBoard(circuitJson)
  const hasPanel = panels.length > 0

  // Add board geometry after components
  const boardGeoms = hasPanel
    ? buildDetailedPanelGeoms(circuitJson)
    : createSimplifiedBoardGeom(circuitJson)
  if (boardGeoms.length > 0) {
    const edgeColor = getBoardEdgeColor({
      material: viewerBoard?.material ?? "fr4",
      solder_mask_color: viewerBoard?.solder_mask_color,
    })

    boardGeoms.forEach((geom, index) => {
      if (!geom.polygons || geom.polygons.length === 0) return
      const geometry = createGeometryFromPolygons(geom.polygons)
      const geomColor =
        index > 0 && geom.color
          ? new THREE.Color(geom.color[0], geom.color[1], geom.color[2])
          : edgeColor

      const material = createBoardMaterial({
        material: viewerBoard?.material,
        color: geomColor,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geometry, material)
      scene.add(mesh)
    })

    if (hasPanel) {
      const boardsInPanel = getBoardsInPanel({
        boards,
        panelId: panels[0]!.pcb_panel_id,
      })
      addPanelChildOutlines({
        scene,
        boardsInPanel,
        outlineZ: (viewerBoard?.thickness ?? 1.2) / 2 + 0.02,
      })
    }
  }

  // Add grid with thin lines and low opacity
  const gridColor = new THREE.Color(0x888888)
  const gridHelper = new THREE.GridHelper(100, 100, gridColor, gridColor)
  gridHelper.rotation.x = Math.PI / 2
  // Set grid material to have low opacity and proper color
  const materials = Array.isArray(gridHelper.material)
    ? gridHelper.material
    : [gridHelper.material]
  for (const mat of materials) {
    mat.transparent = true
    mat.opacity = 0.3
    if (mat instanceof THREE.LineBasicMaterial) {
      mat.color = gridColor
      mat.vertexColors = false
    }
  }
  scene.add(gridHelper)

  // Center and scale scene
  const box = new THREE.Box3().setFromObject(scene)
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())

  scene.position.sub(center)

  const maxDim = Math.max(size.x, size.y, size.z)
  if (maxDim > 0) {
    const scale = (1.0 - padding / 100) / maxDim
    scene.scale.multiplyScalar(scale * 100)
  }
  // Before rendering, ensure camera is updated
  camera.updateProjectionMatrix()

  // Render and return SVG with additional checks
  renderer.render(scene, camera)

  const serialized = new global.window.XMLSerializer()
    .serializeToString(renderer.domElement)
    .replace(
      /xmlns="[^"]*"\s+xmlns="[^"]*"/,
      'xmlns="http://www.w3.org/2000/svg"',
    )

  return serialized
}

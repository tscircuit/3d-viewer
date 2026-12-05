import { expect, test } from "bun:test"
import { JSDOM } from "jsdom"
import { act } from "react"
import { createRoot } from "react-dom/client"
import * as THREE from "three"
import { AssemblyExplosionControl } from "../src/assembly-explosion/AssemblyExplosionControl"
import {
  computeExplosionSolidBounds,
  fitExplosionCamera,
} from "../src/assembly-explosion/fit-explosion-camera"
import { extractExplosionStageMetadata } from "../src/assembly-explosion/stage-metadata"

function makePartGroup(
  id: string,
  size: [number, number, number],
  position: [number, number, number],
) {
  const group = new THREE.Group()
  group.userData.cad_component_id = id
  group.position.set(...position)
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size))
  group.add(mesh)
  return group
}

test("computeExplosionSolidBounds includes exploded parts, respects visibility, and ignores guides and faux boards", () => {
  const root = new THREE.Group()
  const base = makePartGroup("part_base", [10, 10, 4], [0, 0, 0])
  const removed = makePartGroup("part_removed", [8, 8, 6], [240, -120, 160])
  const hidden = makePartGroup("part_hidden", [20, 20, 20], [-900, 900, 500])
  hidden.visible = false

  const fauxBoard = new THREE.Group()
  fauxBoard.userData.pcb_board_id = "faux-board"
  fauxBoard.add(new THREE.Mesh(new THREE.BoxGeometry(500, 500, 1.6)))

  const guides = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(1000, 1000, 1000),
    ]),
  )
  guides.userData.assemblyExplosionGuides = true

  root.add(base, removed, hidden, fauxBoard, guides)

  const bounds = computeExplosionSolidBounds(root)
  expect(bounds).not.toBeNull()
  expect(bounds!.box.min.toArray()).toEqual([-5, -124, -2])
  expect(bounds!.box.max.toArray()).toEqual([244, 5, 163])
})

test("fitExplosionCamera frames perspective and orthographic cameras across desktop and mobile aspects without drift", () => {
  const root = new THREE.Group()
  root.add(
    makePartGroup("carrier", [16, 16, 10], [0, 0, 0]),
    makePartGroup("rack", [120, 12, 12], [260, 40, 180]),
    makePartGroup("lid", [40, 40, 6], [-80, -60, 95]),
  )

  for (const aspect of [1100 / 800, 390 / 844]) {
    const cam = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000)
    const target = new THREE.Vector3(5, -3, 10)
    cam.position.set(45, -75, 52)
    cam.lookAt(target)
    const controls = { target: target.clone(), update: () => {} }
    const initialDir = cam.position.clone().sub(controls.target).normalize()

    const first = fitExplosionCamera(cam, controls, root)
    expect(first).not.toBeNull()
    const fittedDir = cam.position.clone().sub(controls.target).normalize()
    expect(fittedDir.distanceTo(initialDir)).toBeLessThan(1e-9)

    const { corners } = computeExplosionSolidBounds(root)!
    for (const corner of corners) {
      const ndc = corner.clone().project(cam)
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95)
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(0.95)
    }

    const posSnapshot = cam.position.clone()
    const targetSnapshot = controls.target.clone()
    for (let i = 0; i < 4; i++) {
      fitExplosionCamera(cam, controls, root)
    }
    expect(cam.position.distanceTo(posSnapshot)).toBeLessThan(1e-9)
    expect(controls.target.distanceTo(targetSnapshot)).toBeLessThan(1e-9)

    const orthoHalfH = 50
    const orthoHalfW = orthoHalfH * aspect
    const ortho = new THREE.OrthographicCamera(
      -orthoHalfW,
      orthoHalfW,
      orthoHalfH,
      -orthoHalfH,
      0.1,
      1000,
    )
    ortho.position.set(-40, -60, 55)
    const orthoControls = {
      target: new THREE.Vector3(0, 0, 0),
      update: () => {},
    }
    fitExplosionCamera(ortho, orthoControls, root)
    const zoomSnapshot = ortho.zoom
    for (const corner of corners) {
      const ndc = corner.clone().project(ortho)
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95)
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(0.95)
    }
    fitExplosionCamera(ortho, orthoControls, root)
    expect(ortho.zoom).toBeCloseTo(zoomSnapshot, 9)
  }
})

test("stage displayName, plain-text instructions, fallback names, and unverified contact notices render safely", async () => {
  const elements: any[] = [
    {
      type: "cad_explosion_stage",
      cad_explosion_stage_id: "stage_1",
      name: "squeeze_snap_axle_remove_bearing_1",
      order: 0,
      display_name: "Remove Front Bearing",
      instructions:
        "Squeeze split snap-axle ears inward before pulling <b>625ZZ</b> <img src=x onerror=alert(1)>.",
    },
    {
      type: "cad_explosion_stage",
      cad_explosion_stage_id: "stage_2",
      name: "withdraw_rack",
      order: 1,
    },
    {
      type: "cad_explosion_collision_error",
      cad_explosion_collision_error_id: "diag_1",
      cad_explosion_stage_id: "stage_1",
      annotated: true,
      verification_status: "unverified",
      explanation:
        "Expected snap-axle retention overlap (1.21 mm³); manual squeeze required, not rigid-clearance validated",
    },
  ]

  const metadata = extractExplosionStageMetadata(elements)
  expect(metadata.squeeze_snap_axle_remove_bearing_1?.displayName).toBe(
    "Remove Front Bearing",
  )
  expect(metadata.withdraw_rack?.displayName).toBeUndefined()
  expect(metadata.withdraw_rack?.instructions).toBeUndefined()

  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" })
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: (globalThis as any).IS_REACT_ACT_ENVIRONMENT,
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  const root = createRoot(dom.window.document.getElementById("root")!)
  const stages = ["squeeze_snap_axle_remove_bearing_1", "withdraw_rack"]

  try {
    await act(async () =>
      root.render(
        <AssemblyExplosionControl
          stages={stages}
          stageMetadata={metadata}
          amount={1}
          onChange={() => {}}
          onFitExplosion={() => {}}
          autoFit={false}
          onAutoFitChange={() => {}}
        />,
      ),
    )

    const labelSpan = dom.window.document.querySelector("[data-stage-ref]")!
    expect(labelSpan.getAttribute("data-stage-ref")).toBe(
      "squeeze_snap_axle_remove_bearing_1",
    )
    expect(labelSpan.textContent).toBe("Remove Front Bearing")

    const instructionsEl = dom.window.document.querySelector(
      '[data-testid="explosion-stage-instructions"]',
    )!
    expect(instructionsEl.textContent).toContain("<b>625ZZ</b>")
    expect(instructionsEl.querySelectorAll("b, img")).toHaveLength(0)

    const contactEl = dom.window.document.querySelector(
      '[data-testid="explosion-unverified-contact"]',
    )!
    expect(contactEl.textContent).toContain("not rigid-clearance validated")

    await act(async () =>
      root.render(
        <AssemblyExplosionControl
          stages={stages}
          stageMetadata={metadata}
          amount={2}
          onChange={() => {}}
        />,
      ),
    )
    expect(
      dom.window.document.querySelector("[data-stage-ref]")?.textContent,
    ).toBe("withdraw_rack")
    expect(
      dom.window.document.querySelector(
        '[data-testid="explosion-stage-instructions"]',
      ),
    ).toBeNull()
    expect(
      dom.window.document.querySelector(
        '[data-testid="explosion-unverified-contact"]',
      ),
    ).toBeNull()
  } finally {
    await act(async () => root.unmount())
    Object.assign(globalThis, previous)
    dom.window.close()
  }
})

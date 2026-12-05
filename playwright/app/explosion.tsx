import React, { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import type { CameraController } from "../../src/hooks/cameraAnimation"
import { CadViewer } from "../../src/CadViewer"
import { explosionAssembly } from "../../stories/fixtures/explosion-assembly"

const params = new URLSearchParams(location.search)
localStorage.setItem("cadViewerEngine", params.get("engine") ?? "manifold")
if (params.get("cameraType")) {
  localStorage.setItem("cadViewerCameraType", params.get("cameraType")!)
}

const largePcblessCircuitJsonA = [
  {
    type: "source_component",
    source_component_id: "src_base",
    name: "housing",
    ftype: "simple_chip",
  },
  {
    type: "source_component",
    source_component_id: "src_bearing",
    name: "bearing",
    ftype: "simple_chip",
  },
  {
    type: "source_component",
    source_component_id: "src_rack",
    name: "rack",
    ftype: "simple_chip",
  },
  {
    type: "cad_component",
    cad_component_id: "cad_housing",
    source_component_id: "src_base",
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    model_jscad: { type: "cube", size: 16 },
  },
  {
    type: "cad_component",
    cad_component_id: "cad_bearing",
    source_component_id: "src_bearing",
    position: { x: 0, y: 0, z: 12 },
    rotation: { x: 0, y: 0, z: 0 },
    model_jscad: { type: "cube", size: 8 },
  },
  {
    type: "cad_component",
    cad_component_id: "cad_rack",
    source_component_id: "src_rack",
    position: { x: 0, y: 0, z: 22 },
    rotation: { x: 0, y: 0, z: 0 },
    model_jscad: { type: "cube", size: 12 },
  },
  {
    type: "cad_explosion_stage",
    cad_explosion_stage_id: "stage_snap_bearing",
    name: "squeeze_snap_axle_remove_bearing",
    display_name: "Release Snap Bearing",
    instructions:
      "Squeeze retaining ears inward before sliding bearing <non-html>.",
    order: 0,
    cad_component_ids: ["cad_bearing"],
    cad_reference_surface_ids: [],
  },
  {
    type: "cad_explosion_move",
    cad_explosion_move_id: "move_bearing",
    cad_explosion_stage_id: "stage_snap_bearing",
    order: 0,
    targets: [{ type: "cad_component", cad_component_id: "cad_bearing" }],
    translation: { x: -140, y: 80, z: 120 },
  },
  {
    type: "cad_explosion_collision_error",
    cad_explosion_collision_error_id: "snap_contact_1",
    cad_explosion_stage_id: "stage_snap_bearing",
    annotated: true,
    verification_status: "unverified",
    explanation:
      "Annotated snap-ear contact (manual deformation required; clearance unverified)",
  },
  {
    type: "cad_explosion_stage",
    cad_explosion_stage_id: "stage_withdraw_rack",
    name: "withdraw_rack_far",
    order: 1,
    cad_component_ids: ["cad_rack"],
    cad_reference_surface_ids: [],
  },
  {
    type: "cad_explosion_move",
    cad_explosion_move_id: "move_rack",
    cad_explosion_stage_id: "stage_withdraw_rack",
    order: 0,
    targets: [{ type: "cad_component", cad_component_id: "cad_rack" }],
    translation: { x: 260, y: -90, z: 190 },
  },
]

const compactCatalogCircuitJsonB = [
  {
    type: "source_component",
    source_component_id: "src_compact_a",
    name: "base_b",
    ftype: "simple_chip",
  },
  {
    type: "source_component",
    source_component_id: "src_compact_b",
    name: "cap_b",
    ftype: "simple_chip",
  },
  {
    type: "cad_component",
    cad_component_id: "cad_compact_a",
    source_component_id: "src_compact_a",
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    model_jscad: { type: "cube", size: 10 },
  },
  {
    type: "cad_component",
    cad_component_id: "cad_compact_b",
    source_component_id: "src_compact_b",
    position: { x: 0, y: 0, z: 8 },
    rotation: { x: 0, y: 0, z: 0 },
    model_jscad: { type: "cube", size: 6 },
  },
  {
    type: "cad_explosion_stage",
    cad_explosion_stage_id: "stage_cap_b",
    name: "lift_cap_b",
    order: 0,
    cad_component_ids: ["cad_compact_b"],
    cad_reference_surface_ids: [],
  },
  {
    type: "cad_explosion_move",
    cad_explosion_move_id: "move_cap_b",
    cad_explosion_stage_id: "stage_cap_b",
    order: 0,
    targets: [{ type: "cad_component", cad_component_id: "cad_compact_b" }],
    translation: { x: 0, y: 0, z: 30 },
  },
]

const frameAssembly = (controller: CameraController | null) =>
  controller?.animateTo({
    position: [65, -85, 65],
    target: [10, 0, 15],
    durationMs: 0,
  })

function FitFixtureApp() {
  const [entry, setEntry] = useState<"A" | "B">("A")
  const mobile = params.get("viewport") === "mobile"
  return (
    <div>
      <button
        type="button"
        aria-label="Switch catalog entry"
        onClick={() => setEntry((prev) => (prev === "A" ? "B" : "A"))}
      >
        Switch ({entry})
      </button>
      <div
        style={{
          width: mobile ? 390 : 900,
          height: mobile ? 760 : 700,
        }}
      >
        <CadViewer
          autoRotateDisabled
          circuitJson={
            entry === "A"
              ? largePcblessCircuitJsonA
              : compactCatalogCircuitJsonB
          }
          onCameraControllerReady={(ctrl) => {
            ;(window as any).__TEST_CAMERA_CONTROLLER = ctrl
            frameAssembly(ctrl)
          }}
        />
      </div>
    </div>
  )
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {params.get("mode") === "fit-fixture" ? (
      <FitFixtureApp />
    ) : (
      <div style={{ width: 900, height: 700 }}>
        <CadViewer autoRotateDisabled onCameraControllerReady={frameAssembly}>
          {explosionAssembly}
        </CadViewer>
      </div>
    )}
  </StrictMode>,
)

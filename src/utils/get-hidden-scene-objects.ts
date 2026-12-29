import type { AnyCircuitElement, CadComponent } from "circuit-json"
import type * as THREE from "three"
import { isObjectHidden, type ObjectVisibility } from "./object-visibility"
import type { PickedSceneObject } from "./pick-scene-object"
import { getGlbComponentMetadata, matchesGlbComponent } from "./prerendered-glb"

/** Include unmounted CAD models and invisible GLB nodes, not just pickable meshes. */
export const getHiddenSceneObjects = (
  circuitJson: AnyCircuitElement[],
  {
    rootObject,
    preRendered,
    ...visibility
  }: ObjectVisibility & {
    rootObject?: THREE.Object3D
    preRendered?: boolean
  },
): PickedSceneObject[] => {
  const names = new Map<PickedSceneObject["objectId"], string>()
  const glbFallbacks = new Map<CadComponent["cad_component_id"], CadComponent>()
  const sourceNames = new Map(
    circuitJson.flatMap((element) =>
      element.type === "source_component"
        ? [[element.source_component_id, element.name] as const]
        : [],
    ),
  )
  for (const element of circuitJson) {
    // A GLB keeps its hidden nodes mounted. JSON can supply missing names,
    // but only the loaded scene determines which objects can be restored.
    if (preRendered) {
      if (element.type === "cad_component")
        glbFallbacks.set(element.cad_component_id, element)
      continue
    }
    if (element.type === "cad_component")
      names.set(
        element.cad_component_id,
        sourceNames.get(element.source_component_id) ??
          element.cad_component_id,
      )
    if (element.type === "cad_cable")
      names.set(element.cad_cable_id, element.name ?? element.cad_cable_id)
  }
  // Boards remain mounted when hidden. Traversal also finds GLB-only identities.
  rootObject?.traverse((object) => {
    const { cad_component_id, pcb_board_id, cad_cable_id } = object.userData
    const id = cad_component_id ?? pcb_board_id ?? cad_cable_id
    if (typeof id !== "string" || names.has(id)) return
    const metadata = getGlbComponentMetadata(object)
    if (cad_component_id && preRendered) {
      const cad = glbFallbacks.get(id)
      const sourceName =
        cad && metadata && matchesGlbComponent(metadata, cad)
          ? sourceNames.get(cad.source_component_id)
          : undefined
      names.set(id, metadata?.componentName ?? sourceName ?? id)
      return
    }
    const isPanel = circuitJson.some(
      (element) => element.type === "pcb_panel" && element.pcb_panel_id === id,
    )
    names.set(
      id,
      metadata?.componentName ??
        (pcb_board_id
          ? isPanel
            ? "Panel"
            : "Board"
          : (object.userData.name ?? id)),
    )
  })
  // Preserve access to explicitly hidden objects even during a renderer reload.
  for (const id of visibility.hiddenIds) {
    if (!names.has(id)) names.set(id, id)
  }
  return Array.from(names, ([objectId, name]) => ({ objectId, name })).filter(
    ({ objectId }) => isObjectHidden(visibility, objectId),
  )
}

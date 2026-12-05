import type { CadComponent } from "circuit-json"
import * as THREE from "three"
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js"
import { renderComponent } from "../utils/render-component"

export async function addCadComponentToScene(
  component: CadComponent,
  scene: THREE.Scene,
): Promise<void> {
  if (
    component.model_stl_url &&
    !component.model_obj_url &&
    !component.model_wrl_url
  ) {
    const cleanUrl = component.model_stl_url.replace(/&cachebust_origin=$/, "")
    const response = await fetch(cleanUrl)
    if (response.ok) {
      const stlBuffer = await response.arrayBuffer()
      const geometry = new STLLoader().parse(stlBuffer)
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial())
      const scaleFactor = component.model_unit_to_mm_scale_factor ?? 1
      if (scaleFactor !== 1) {
        mesh.scale.setScalar(scaleFactor)
      }
      if (component.position) {
        mesh.position.set(
          component.position.x ?? 0,
          component.position.y ?? 0,
          (component.position.z ?? 0) + 0.5,
        )
      }
      if (component.rotation) {
        mesh.rotation.set(
          THREE.MathUtils.degToRad(component.rotation.x ?? 0),
          THREE.MathUtils.degToRad(component.rotation.y ?? 0),
          THREE.MathUtils.degToRad(component.rotation.z ?? 0),
        )
      }
      scene.add(mesh)
      return
    }
  }

  await renderComponent(component, scene)
}

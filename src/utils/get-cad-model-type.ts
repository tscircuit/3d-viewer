import type { CadComponent, CadModelFormat } from "circuit-json"

export type CadModelType = CadModelFormat | "footprinter" | "jscad" | "unknown"

export type RenderedCadModelType = Exclude<CadModelType, "step"> | "glb"

const hasNonEmptyString = (value: string | undefined): boolean =>
  typeof value === "string" && value.trim().length > 0

export const getCadModelType = (cadComponent: CadComponent): CadModelType => {
  if (
    hasNonEmptyString(cadComponent.model_glb_url) ||
    hasNonEmptyString(cadComponent.model_gltf_url)
  ) {
    return hasNonEmptyString(cadComponent.model_glb_url) ? "glb" : "gltf"
  }

  if (
    hasNonEmptyString(cadComponent.model_obj_url) ||
    hasNonEmptyString(cadComponent.model_wrl_url) ||
    hasNonEmptyString(cadComponent.model_stl_url)
  ) {
    if (hasNonEmptyString(cadComponent.model_wrl_url)) return "wrl"
    if (hasNonEmptyString(cadComponent.model_stl_url)) return "stl"
    return "obj"
  }

  if (cadComponent.model_jscad) return "jscad"
  if (hasNonEmptyString(cadComponent.footprinter_string)) return "footprinter"
  if (hasNonEmptyString(cadComponent.model_step_url)) return "step"
  return "unknown"
}

export const getRenderedCadModelType = (
  modelType: CadModelType,
): RenderedCadModelType => {
  // STEP assets are converted to GLB before rendering, so placement/origin math
  // must use the rendered GLB coordinate convention rather than raw STEP.
  return modelType === "step" ? "glb" : modelType
}

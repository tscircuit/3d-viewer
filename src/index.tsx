export type { AssemblyExplosionRotation } from "./assembly-explosion/rotation-playback"
export { CadViewer, type CadViewerProps } from "./CadViewer.tsx"
export {
  CameraControllerProvider,
  loadCameraFromSession,
  saveCameraToSession,
  useCameraController,
} from "./contexts/CameraControllerContext"
export {
  LayerVisibilityProvider,
  type LayerVisibilityState,
  useLayerVisibility,
} from "./contexts/LayerVisibilityContext.tsx"
export * from "./convert-circuit-json-to-3d-svg.ts"
export { CameraAnimatorWithContext } from "./hooks/cameraAnimation"
export * from "./hooks/index.ts"
export { useCameraSession } from "./hooks/useCameraSession"
export { Pcb3D, type Pcb3DProps } from "./Pcb3D.tsx"
export { Canvas } from "./react-three/Canvas.tsx"
export {
  ThreeContext,
  type ThreeContextState,
  useThree,
} from "./react-three/ThreeContext.ts"
export * from "./utils/jsdom-shim.ts"

export type { ViewSchematicComponentEvent } from "./utils/pick-schematic-component"
export type { CadViewport, CadViewportOptions } from "./viewport/CadViewport"

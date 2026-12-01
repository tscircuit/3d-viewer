import { createContext, useEffect, useRef } from "react"
import { Group, type Camera, type Matrix4, type Object3D } from "three"
import { useCameraController } from "../contexts/CameraControllerContext"
import { useThree } from "../react-three/ThreeContext"
import type { CameraProjection } from "../react-three/create-camera"
import { pickVisibleMesh } from "../utils/pick-visible-mesh"
import {
  createComponentTransforms,
  getPcbComponentId,
} from "./component-transforms"

type FrameListener = (elapsedSeconds: number, deltaSeconds: number) => void

export interface CadViewport {
  readonly canvas: HTMLCanvasElement
  /** The active camera, including after a projection change. */
  readonly camera: Camera
  setProjection: (projection: CameraProjection) => void
  /** Client coordinates in CSS pixels, as reported by a pointer event. */
  pickComponent: (position: { x: number; y: number }) => string | undefined
  getComponentObjects: (pcbComponentId: string) => readonly Object3D[]
  getBoardObjects: (boardOrPanelId: string) => readonly Object3D[]
  /** Replace all temporary transforms. Matrices are PCB world-space deltas from the loaded poses. */
  setComponentTransforms: (transforms: ReadonlyMap<string, Matrix4>) => void
  /** Attach caller-owned geometry outside the pickable board scene. */
  addOverlay: (object: Object3D) => () => void
  /** Run before each rendered frame and return an unsubscribe function. */
  subscribeFrame: (listener: FrameListener) => () => void
  requestRender: () => void
}

export interface CadViewportOptions {
  /** Called with null when this viewport is detached or replaced. */
  onViewportReady?: (viewport: CadViewport | null) => void
  /** Let an embedding editor handle pointer and keyboard input. */
  interactionMode?: "viewer" | "external"
  /** Render continuously by default, or invalidate frames as they are needed. */
  renderMode?: "continuous" | "demand"
  /** Override the grid visibility in external interaction mode. */
  showGrid?: boolean
}

export const CadViewportOptionsContext = createContext<CadViewportOptions>({})

export function CadViewportLifecycle({
  onViewportReady,
}: Pick<CadViewportOptions, "onViewportReady">) {
  const {
    scene,
    renderer,
    rootObject,
    requestRender,
    addFrameListener,
    removeFrameListener,
  } = useThree()
  const { mainCameraRef, setCameraType } = useCameraController()
  const onReadyRef = useRef(onViewportReady)
  onReadyRef.current = onViewportReady

  useEffect(() => {
    const initialCamera = mainCameraRef.current
    if (!initialCamera || !requestRender) return
    const components = createComponentTransforms(rootObject, requestRender)
    const overlays = new Group()
    const subscriptions = new Set<FrameListener>()
    scene.add(overlays)
    addFrameListener(components.refresh)

    const viewport: CadViewport = {
      canvas: renderer.domElement,
      get camera() {
        return mainCameraRef.current ?? initialCamera
      },
      setProjection: setCameraType,
      pickComponent(position) {
        components.refresh()
        let object: Object3D | null | undefined = pickVisibleMesh(
          { camera: viewport.camera, rootObject, renderer },
          position,
        )
        while (object && object !== rootObject) {
          const id = getPcbComponentId(object)
          if (id) return id
          object = object.parent
        }
      },
      getComponentObjects: components.getComponentObjects,
      getBoardObjects: components.getBoardObjects,
      setComponentTransforms: components.setTransforms,
      addOverlay(object) {
        overlays.add(object)
        requestRender()
        return () => {
          overlays.remove(object)
          requestRender()
        }
      },
      subscribeFrame(listener) {
        const subscription: FrameListener = (time, delta) =>
          listener(time, delta)
        subscriptions.add(subscription)
        addFrameListener(subscription)
        return () => {
          subscriptions.delete(subscription)
          removeFrameListener(subscription)
        }
      },
      requestRender,
    }
    onReadyRef.current?.(viewport)

    return () => {
      removeFrameListener(components.refresh)
      for (const subscription of subscriptions)
        removeFrameListener(subscription)
      components.dispose()
      overlays.clear()
      overlays.removeFromParent()
      requestRender()
      onReadyRef.current?.(null)
    }
  }, [
    scene,
    renderer,
    rootObject,
    requestRender,
    addFrameListener,
    removeFrameListener,
    mainCameraRef,
    setCameraType,
  ])

  return null
}

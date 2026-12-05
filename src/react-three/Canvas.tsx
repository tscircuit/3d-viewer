import React, {
  useRef,
  useEffect,
  useState,
  useCallback,
  forwardRef,
  useImperativeHandle,
  useMemo,
} from "react"
import * as THREE from "three"
import { ThreeContext, type ThreeContextState } from "./ThreeContext"
import { HoverProvider } from "./HoverContext"
import { removeExistingCanvases } from "./remove-existing-canvases"
import { configureRenderer } from "./configure-renderer"
import { useCameraController } from "../contexts/CameraControllerContext"
import { changeCameraProjection, createCamera } from "./create-camera"
import { observeSceneGraph } from "./observe-scene-graph"

declare global {
  interface Window {
    __TSCIRCUIT_THREE_OBJECT?: THREE.Object3D
    __TSCIRCUIT_MAIN_CAMERA?: THREE.Camera
  }
}

type RenderMode = "continuous" | "demand"
type CanvasState = Omit<ThreeContextState, "camera"> & {
  camera: ReturnType<typeof createCamera>
}

interface CanvasProps {
  children: React.ReactNode
  scene?: Record<string, any>
  camera?: Record<string, any>
  style?: React.CSSProperties
  renderMode?: RenderMode
  hoverEnabled?: boolean
  onCreated?: (state: {
    camera: THREE.Camera
    renderer: THREE.WebGLRenderer
  }) => void
}

function getAspect(mount: HTMLElement) {
  return (mount.clientWidth || 1) / (mount.clientHeight || 1)
}

export const Canvas = forwardRef<THREE.Object3D, CanvasProps>(
  (
    {
      children,
      scene: sceneProps,
      camera: cameraProps,
      style,
      onCreated,
      renderMode = "continuous",
      hoverEnabled = true,
    },
    ref,
  ) => {
    const { cameraType, controlsRef, defaultTarget } = useCameraController()
    const mountRef = useRef<HTMLDivElement>(null)
    const activeContext = useRef<CanvasState | null>(null)
    const [contextState, setContextState] = useState<CanvasState | null>(null)
    const frameListeners = useRef<Array<(time: number, delta: number) => void>>(
      [],
    )
    const onCreatedRef = useRef(onCreated)
    onCreatedRef.current = onCreated
    const cameraTypeRef = useRef(cameraType)
    cameraTypeRef.current = cameraType
    const cameraPropsRef = useRef(cameraProps)
    cameraPropsRef.current = cameraProps
    const renderModeRef = useRef(renderMode)
    renderModeRef.current = renderMode
    const scheduleFrame = useRef<(() => void) | null>(null)
    const requestRender = useCallback(() => scheduleFrame.current?.(), [])

    const addFrameListener = useCallback(
      (listener: (time: number, delta: number) => void) => {
        frameListeners.current.push(listener)
        requestRender()
      },
      [requestRender],
    )
    const removeFrameListener = useCallback(
      (listener: (time: number, delta: number) => void) => {
        frameListeners.current = frameListeners.current.filter(
          (existing) => existing !== listener,
        )
      },
      [],
    )

    const scene = useMemo(() => new THREE.Scene(), [])
    if (sceneProps?.up) {
      scene.up.set(sceneProps.up.x, sceneProps.up.y, sceneProps.up.z)
    }
    const rootObject = useMemo(() => new THREE.Object3D(), [])
    useImperativeHandle(ref, () => rootObject, [rootObject])

    useEffect(() => {
      const mount = mountRef.current
      if (!mount) return

      removeExistingCanvases(mount)
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      configureRenderer(renderer)
      let width = mount.clientWidth
      let height = mount.clientHeight
      renderer.setSize(width, height)
      renderer.setPixelRatio(window.devicePixelRatio)
      mount.appendChild(renderer.domElement)

      const camera = createCamera(cameraTypeRef.current, getAspect(mount))
      const initialCameraProps = cameraPropsRef.current
      if (initialCameraProps?.up) camera.up.fromArray(initialCameraProps.up)
      if (initialCameraProps?.position) {
        camera.position.fromArray(initialCameraProps.position)
      }
      camera.lookAt(0, 0, 0)

      scene.add(rootObject)
      window.__TSCIRCUIT_THREE_OBJECT = rootObject
      window.__TSCIRCUIT_MAIN_CAMERA = camera
      const state = {
        scene,
        camera,
        renderer,
        rootObject,
        addFrameListener,
        removeFrameListener,
        requestRender,
      }
      activeContext.current = state
      let frame: number | null = null
      const clock = new THREE.Clock()
      let isVisible = true

      function animate() {
        frame = null
        const current = activeContext.current
        if (!isVisible || !current) return
        const delta = clock.getDelta()
        frameListeners.current.forEach((listener) =>
          listener(clock.elapsedTime, delta),
        )
        renderer.render(scene, current.camera)
        if (renderModeRef.current === "continuous") requestRender()
      }

      scheduleFrame.current = () => {
        if (isVisible && frame === null) frame = requestAnimationFrame(animate)
      }

      const handleResize = () => {
        const currentCamera = activeContext.current?.camera
        if (!currentCamera || !mount.clientWidth || !mount.clientHeight) return
        if (width !== mount.clientWidth || height !== mount.clientHeight) {
          width = mount.clientWidth
          height = mount.clientHeight
          const aspect = width / height
          if (currentCamera instanceof THREE.PerspectiveCamera) {
            currentCamera.aspect = aspect
          } else {
            currentCamera.right = currentCamera.top * aspect
            currentCamera.left = -currentCamera.right
          }
          currentCamera.updateProjectionMatrix()
          renderer.setSize(width, height)
        }
        requestRender()
      }

      const visibilityObserver = new IntersectionObserver(([entry]) => {
        isVisible = entry?.isIntersecting ?? false
        if (isVisible) handleResize()
      })
      visibilityObserver.observe(mount)
      const resizeObserver =
        typeof ResizeObserver === "undefined"
          ? undefined
          : new ResizeObserver(handleResize)
      resizeObserver?.observe(mount)
      window.addEventListener("resize", handleResize)
      renderer.domElement.addEventListener(
        "webglcontextrestored",
        requestRender,
      )
      setContextState(state)
      onCreatedRef.current?.({ camera, renderer })
      requestRender()

      return () => {
        scheduleFrame.current = null
        activeContext.current = null
        window.removeEventListener("resize", handleResize)
        renderer.domElement.removeEventListener(
          "webglcontextrestored",
          requestRender,
        )
        if (frame !== null) cancelAnimationFrame(frame)
        visibilityObserver.disconnect()
        resizeObserver?.disconnect()
        renderer.domElement.remove()
        renderer.dispose()
        renderer.forceContextLoss()
        scene.remove(rootObject)
        if (window.__TSCIRCUIT_THREE_OBJECT === rootObject) {
          window.__TSCIRCUIT_THREE_OBJECT = undefined
          window.__TSCIRCUIT_MAIN_CAMERA = undefined
        }
      }
    }, [
      scene,
      rootObject,
      addFrameListener,
      removeFrameListener,
      requestRender,
    ])

    useEffect(() => {
      const current = activeContext.current
      const mount = mountRef.current
      if (!current || !mount) return
      const projection =
        current.camera instanceof THREE.PerspectiveCamera
          ? "perspective"
          : "orthographic"
      if (projection === cameraType) return
      const camera = changeCameraProjection(
        current.camera,
        cameraType,
        getAspect(mount),
        controlsRef.current?.target ?? defaultTarget,
      )
      const next = { ...current, camera }
      window.__TSCIRCUIT_MAIN_CAMERA = camera
      activeContext.current = next
      setContextState(next)
      onCreatedRef.current?.({ camera, renderer: current.renderer })
      requestRender()
    }, [cameraType, controlsRef, defaultTarget, requestRender])

    useEffect(() => {
      if (renderMode === "demand")
        return observeSceneGraph(scene, requestRender)
    }, [renderMode, scene, requestRender])

    useEffect(() => {
      requestRender()
    })

    return (
      <div ref={mountRef} style={{ width: "100%", height: "100%", ...style }}>
        {contextState && (
          <ThreeContext.Provider value={contextState}>
            <HoverProvider enabled={hoverEnabled}>{children}</HoverProvider>
          </ThreeContext.Provider>
        )}
      </div>
    )
  },
)

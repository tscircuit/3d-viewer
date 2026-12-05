import type { AssemblyExplosionRotation } from "./assembly-explosion/rotation-playback"
import { SectionProvider, useSection } from "./sections/SectionContext"
import { SectionPanel } from "./sections/SectionPanel"
import { SchematicNavigationContext } from "./contexts/SchematicNavigationContext"
import type { ThreeContextState } from "./react-three/ThreeContext"
import {
  pickSchematicComponent,
  type ViewSchematicComponentEvent,
} from "./utils/pick-schematic-component"
import { resolveFoldPcbs } from "./utils/resolve-fold-pcbs"
import {
  pickSceneObject,
  type PickedSceneObject,
} from "./utils/pick-scene-object"
import { useObjectVisibility } from "./hooks/useObjectVisibility"
import { hasHiddenObjects } from "./utils/object-visibility"
import { getHiddenSceneObjects } from "./utils/get-hidden-scene-objects"
import { findModelObject } from "./utils/find-model-object"
import { configureRuntimeFont } from "./utils/configure-runtime-font"
import {
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import * as THREE from "three"

// Constants for camera initialization - defined once, reused across renders
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0)
const INITIAL_CAMERA_POSITION = [5, -5, 5] as const

const readStoredCameraType = (): "perspective" | "orthographic" | undefined => {
  if (typeof window === "undefined") return undefined
  const stored = window.localStorage.getItem("cadViewerCameraType")
  return stored === "orthographic" || stored === "perspective"
    ? stored
    : undefined
}

import type { RootCircuit } from "@tscircuit/core"
import { useAssemblyExplosion } from "./assembly-explosion/use-assembly-explosion"
import { AssemblyExplosionContext } from "./assembly-explosion/AssemblyExplosionScene"
import { AssemblyExplosionControl } from "./assembly-explosion/AssemblyExplosionControl"
import { fitExplosionCamera } from "./assembly-explosion/fit-explosion-camera"
import type { AnyCircuitElement } from "circuit-json"

import { CadViewerJscad } from "./CadViewerJscad"
import { CadViewerGlb } from "./CadViewerGlb"
import { ContextMenu } from "./components/ContextMenu"
import { KeyboardShortcutsDialog } from "./components/KeyboardShortcutsDialog"
import { AppearanceProvider } from "./contexts/appearance-context"
import {
  CameraControllerProvider,
  useCameraController,
} from "./contexts/CameraControllerContext"
import {
  LayerVisibilityProvider,
  useLayerVisibility,
} from "./contexts/LayerVisibilityContext"
import { ToastProvider, useToast } from "./contexts/ToastContext"
import type { CameraController, CameraPreset } from "./hooks/cameraAnimation"
import { useCameraPreset } from "./hooks/useCameraPreset"
import { useContextMenu } from "./hooks/useContextMenu"
import { useGlobalDownloadGltf } from "./hooks/useGlobalDownloadGltf"
import {
  registerHotkeyViewer,
  useRegisteredHotkey,
} from "./hooks/useRegisteredHotkey"
import {
  type ReferenceObjectType,
  toggleReferenceObject,
} from "./reference-objects/reference-object"
import {
  CadViewportOptionsContext,
  type CadViewportOptions,
} from "./viewport/CadViewport"

// Keep the geometry renderer out of the GLB viewer's initial module graph.
const CadViewerManifold = lazy(() => import("./CadViewerManifold"))

export type CadViewerProps = Omit<
  React.ComponentProps<typeof CadViewerJscad>,
  "circuitJson" | "objectVisibility"
> &
  CadViewportOptions & {
    // Preserve support for raw JSON imports whose `type` fields widen to string.
    circuitJson?: any[]
    /** Settled circuit retaining authored assembly.explosion stages. */
    circuit?: RootCircuit
    /** Optional rotations for authored explosion moves; pivots are in circuit-world mm. */
    assemblyExplosionRotations?: readonly AssemblyExplosionRotation[]
    /**
     * Pre-rendered circuit-json-to-gltf GLB URL. Bypasses geometry/model generation.
     * Changing the GLB preserves the camera. Change the viewer key to frame a different board.
     */
    glbUrl?: string
    /** In-memory alternative to glbUrl. Supply only one GLB source. */
    glbData?: ArrayBuffer
    foldPcbs?: boolean
    /** Select an engine for rigid Circuit JSON boards. Flex boards use Manifold. */
    geometryEngine?: "jscad" | "manifold"
    /** Enable right-click navigation using the same identity as the PCB viewer. */
    onViewSchematicComponent?: (event: ViewSchematicComponentEvent) => void
  }

const CadViewerInner = (props: CadViewerProps) => {
  const section = useSection()
  const externalInput = props.interactionMode === "external"
  const glbSource = props.glbUrl ?? props.glbData
  const explosion = useAssemblyExplosion(
    props.circuitJson || glbSource !== undefined ? undefined : props.children,
    props.circuitJson || glbSource !== undefined ? undefined : props.circuit,
    glbSource === undefined ? props.circuitJson : undefined,
    glbSource === undefined ? props.assemblyExplosionRotations : undefined,
  )
  const circuitJson: AnyCircuitElement[] =
    props.circuitJson ?? explosion.assembled
  const [explosionPanelSource, setExplosionPanelSource] = useState<
    AnyCircuitElement[] | null
  >(null)
  const explosionPanelOpen = explosionPanelSource === circuitJson
  const [autoFitSource, setAutoFitSource] = useState<
    AnyCircuitElement[] | null
  >(null)
  const autoFitExplosion = autoFitSource === circuitJson
  const [sliderDragging, setSliderDragging] = useState(false)
  const [explosionPlaying, setExplosionPlaying] = useState(false)
  const syncExplosionPoseRef = useRef<(() => void) | null>(null)
  const programmaticFitRef = useRef(false)
  const hasAssembly = circuitJson.some(
    (element) => element.type === "cad_component" && !element.pcb_component_id,
  )
  const hasBends = circuitJson.some((element) => element.type === "pcb_bend")
  const hasFlexGeometry =
    hasBends || circuitJson.some((element) => element.type === "pcb_stiffener")
  const [foldPcbsOverride, setFoldPcbs] = useState<boolean | undefined>(
    undefined,
  )
  const foldPcbs = foldPcbsOverride ?? props.foldPcbs
  const resolvedFoldPcbs = resolveFoldPcbs(circuitJson, foldPcbs)
  const circuitJsonKey = useMemo(
    () => (glbSource === undefined ? JSON.stringify(circuitJson) : undefined),
    [glbSource, circuitJson],
  )
  const circuitKey = glbSource ?? circuitJsonKey!
  const {
    objectVisibility,
    hideObject,
    isolateObject,
    unhideObject,
    unhideAllObjects,
  } = useObjectVisibility(circuitKey)
  const resolvedProps = {
    ...props,
    circuitJson,
    children: undefined,
    objectVisibility,
  }
  const [savedEngine, setSavedEngine] = useState<"jscad" | "manifold">(() => {
    const stored = window.localStorage.getItem("cadViewerEngine")
    return stored === "jscad" || stored === "manifold" ? stored : "manifold"
  })
  const engine = props.geometryEngine ?? savedEngine
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [isKeyboardShortcutsDialogOpen, setIsKeyboardShortcutsDialogOpen] =
    useState(false)
  const [autoRotate, setAutoRotate] = useState(() => {
    const stored = window.localStorage.getItem("cadViewerAutoRotate")
    return stored !== "false"
  })
  const [autoRotateUserToggled, setAutoRotateUserToggled] = useState(() => {
    const stored = window.localStorage.getItem("cadViewerAutoRotateUserToggled")
    return stored === "true"
  })
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("Custom")
  const [referenceObject, setReferenceObject] =
    useState<ReferenceObjectType | null>(null)
  const { cameraType, mainCameraRef, controlsRef } = useCameraController()
  const { visibility, setLayerVisibility } = useLayerVisibility()
  const { showToast } = useToast()

  const cameraControllerRef = useRef<CameraController | null>(null)
  const externalCameraControllerReady = props.onCameraControllerReady as
    | ((controller: CameraController | null) => void)
    | undefined

  const sceneRef = useContext(SchematicNavigationContext)!
  const [selectedComponent, setSelectedComponent] =
    useState<ViewSchematicComponentEvent>()
  const [selectedObject, setSelectedObject] = useState<PickedSceneObject>()
  // Download GLTF exports only a right-clicked model; the board or empty
  // space still exports the whole scene.
  const [selectedModel, setSelectedModel] = useState<PickedSceneObject>()
  const handleMenuOpen = useCallback(
    (position: { x: number; y: number }) => {
      const picked = pickSceneObject(sceneRef.current, position, circuitJson)
      setSelectedObject(picked)
      setSelectedModel(
        picked &&
          sceneRef.current &&
          findModelObject(sceneRef.current.rootObject, picked.objectId)
          ? picked
          : undefined,
      )
      setSelectedComponent(
        props.onViewSchematicComponent
          ? pickSchematicComponent(sceneRef.current, position, circuitJson)
          : undefined,
      )
    },
    [sceneRef, circuitJson, props.onViewSchematicComponent],
  )

  const {
    menuVisible,
    menuPos,
    menuRef,
    contextMenuEventHandlers,
    setMenuVisible,
  } = useContextMenu({
    containerRef,
    onOpen: handleMenuOpen,
    enabled: !externalInput,
  })

  const autoRotateUserToggledRef = useRef(autoRotateUserToggled)
  autoRotateUserToggledRef.current = autoRotateUserToggled

  const isAnimatingRef = useRef(false)
  const lastPresetSelectTime = useRef(0)
  const PRESET_COOLDOWN = 1000 // 1 second cooldown after selecting a preset

  const handleUserInteraction = useCallback(() => {
    if (programmaticFitRef.current) return
    // Stop automatic explosion fitting after manual camera interaction until re-enabled.
    setAutoFitSource(null)

    // Don't update if we're in the middle of an animation or just selected a preset
    if (
      isAnimatingRef.current ||
      Date.now() - lastPresetSelectTime.current < PRESET_COOLDOWN
    ) {
      return
    }

    if (!autoRotateUserToggledRef.current) {
      setAutoRotate(false)
    }

    // Only set to Custom if the user is actually interacting with the camera
    // and not just clicking on the preset menu
    if (!menuVisible) {
      setCameraPreset("Custom")
    }
  }, [menuVisible])

  const toggleAutoRotate = useCallback(() => {
    setAutoRotate((prev) => !prev)
    setAutoRotateUserToggled(true)
  }, [])

  const downloadGltf = useGlobalDownloadGltf()

  const closeMenu = useCallback(() => {
    setMenuVisible(false)
  }, [setMenuVisible])

  const handleCameraControllerReady = useCallback(
    (controller: CameraController | null) => {
      cameraControllerRef.current = controller
      externalCameraControllerReady?.(controller)
      if (controller && cameraPreset !== "Custom") {
        controller.animateToPreset(cameraPreset)
      }
    },
    [cameraPreset, externalCameraControllerReady],
  )

  const { handleCameraPresetSelect } = useCameraPreset({
    setAutoRotate,
    setAutoRotateUserToggled,
    setCameraPreset,
    closeMenu,
    cameraControllerRef,
    isAnimatingRef,
    lastPresetSelectTime,
  })

  useRegisteredHotkey(
    "open_keyboard_shortcuts_dialog",
    () => {
      setIsKeyboardShortcutsDialogOpen(true)
    },
    {
      shortcut: "shift+?",
      description: "Open keyboard shortcuts",
    },
    !externalInput,
  )

  useRegisteredHotkey(
    "toggle_smt_models",
    () => {
      const newVisibility = !visibility.smtModels
      setLayerVisibility("smtModels", newVisibility)
      showToast(
        newVisibility ? "SMT components visible" : "SMT components hidden",
        1500,
      )
    },
    {
      shortcut: "shift+s",
      description: "Toggle surface mount components",
    },
    !externalInput,
  )

  useRegisteredHotkey(
    "toggle_through_hole_models",
    () => {
      const newVisibility = !visibility.throughHoleModels
      setLayerVisibility("throughHoleModels", newVisibility)
      showToast(
        newVisibility
          ? "Through-hole components visible"
          : "Through-hole components hidden",
        1500,
      )
    },
    {
      shortcut: "shift+t",
      description: "Toggle through-hole components",
    },
    !externalInput,
  )

  useRegisteredHotkey(
    "toggle_translucent_models",
    () => {
      const newVisibility = !visibility.translucentModels
      setLayerVisibility("translucentModels", newVisibility)
      showToast(
        newVisibility
          ? "Translucent components visible"
          : "Translucent components hidden",
        1500,
      )
    },
    {
      shortcut: "shift+v",
      description: "Toggle translucent components",
    },
    !externalInput,
  )

  const viewerKey = props.circuitJson ? circuitJsonKey : undefined
  // Register the viewer element for hotkey bounds checking
  useEffect(() => {
    if (!externalInput && containerRef.current) {
      return registerHotkeyViewer(containerRef.current)
    }
  }, [externalInput, viewerKey])

  useEffect(() => {
    if (!externalInput && props.geometryEngine === undefined) {
      window.localStorage.setItem("cadViewerEngine", savedEngine)
    }
  }, [externalInput, props.geometryEngine, savedEngine])

  useEffect(() => {
    if (!externalInput)
      window.localStorage.setItem("cadViewerAutoRotate", String(autoRotate))
  }, [externalInput, autoRotate])

  useEffect(() => {
    if (!externalInput) {
      window.localStorage.setItem(
        "cadViewerAutoRotateUserToggled",
        String(autoRotateUserToggled),
      )
    }
  }, [externalInput, autoRotateUserToggled])

  const handleFitExplosion = useCallback(() => {
    const camera = mainCameraRef.current
    const rootObject = sceneRef.current?.rootObject
    if (!camera || !rootObject) return
    programmaticFitRef.current = true
    try {
      syncExplosionPoseRef.current?.()
      fitExplosionCamera(camera, controlsRef.current, rootObject)
      sceneRef.current?.requestRender?.()
    } finally {
      programmaticFitRef.current = false
    }
  }, [mainCameraRef, controlsRef, sceneRef])

  const explosionFitStep = explosionPlaying
    ? explosion.amount <= 0
      ? "0"
      : `stage:${Math.ceil(explosion.amount)}`
    : `pose:${explosion.amount.toFixed(4)}`
  const lastAutoFittedKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (!explosionPanelOpen || !autoFitExplosion) {
      lastAutoFittedKeyRef.current = null
      return
    }
    if (sliderDragging) return
    const visibilityKey = JSON.stringify(objectVisibility)
    const fitKey = `${explosionFitStep}:${cameraType}:${visibilityKey}`
    if (lastAutoFittedKeyRef.current === fitKey) return
    lastAutoFittedKeyRef.current = fitKey
    handleFitExplosion()
  }, [
    explosionPanelOpen,
    autoFitExplosion,
    sliderDragging,
    explosionFitStep,
    cameraType,
    objectVisibility,
    handleFitExplosion,
  ])

  const explosionContextValue = useMemo(
    () => ({
      ...explosion,
      syncPoseRef: syncExplosionPoseRef,
    }),
    [explosion],
  )

  // Sync camera type to localStorage
  useEffect(() => {
    if (!externalInput)
      window.localStorage.setItem("cadViewerCameraType", cameraType)
  }, [externalInput, cameraType])

  return (
    <AssemblyExplosionContext.Provider value={explosionContextValue}>
      <div
        key={viewerKey}
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          position: "relative",
          userSelect: "none",
          MozUserSelect: "none",
          msUserSelect: "none",
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
        }}
        {...contextMenuEventHandlers}
      >
        {!externalInput && explosionPanelOpen && (
          <AssemblyExplosionControl
            stages={explosion.stages}
            stageMetadata={explosion.stageMetadata}
            amount={explosion.amount}
            onChange={explosion.setAmount}
            showGuidelines={explosion.showGuidelines}
            onShowGuidelinesChange={explosion.setShowGuidelines}
            onFitExplosion={handleFitExplosion}
            autoFit={autoFitExplosion}
            onAutoFitChange={(enabled) =>
              setAutoFitSource(enabled ? circuitJson : null)
            }
            onSliderDragChange={setSliderDragging}
            onPlayingChange={setExplosionPlaying}
            error={explosion.error}
            onClose={() => {
              explosion.setAmount(0)
              setAutoFitSource(null)
              setExplosionPlaying(false)
              setExplosionPanelSource(null)
            }}
          />
        )}
        {glbSource !== undefined ? (
          <CadViewerGlb
            source={glbSource}
            objectVisibility={objectVisibility}
            autoRotateDisabled={props.autoRotateDisabled || !autoRotate}
            clickToInteractEnabled={props.clickToInteractEnabled}
            onUserInteraction={handleUserInteraction}
            onCameraControllerReady={handleCameraControllerReady}
            referenceObject={referenceObject}
          />
        ) : (
          <Suspense fallback={<div role="status">Loading 3D renderer...</div>}>
            {hasFlexGeometry ? (
              <CadViewerManifold
                {...resolvedProps}
                foldPcbs={foldPcbs}
                autoRotateDisabled={props.autoRotateDisabled || !autoRotate}
                onUserInteraction={handleUserInteraction}
                onCameraControllerReady={handleCameraControllerReady}
                referenceObject={referenceObject}
              />
            ) : engine === "jscad" ? (
              <CadViewerJscad
                {...resolvedProps}
                autoRotateDisabled={props.autoRotateDisabled || !autoRotate}
                cameraType={cameraType}
                onUserInteraction={handleUserInteraction}
                onCameraControllerReady={handleCameraControllerReady}
                referenceObject={referenceObject}
              />
            ) : (
              <CadViewerManifold
                {...resolvedProps}
                autoRotateDisabled={props.autoRotateDisabled || !autoRotate}
                cameraType={cameraType}
                onUserInteraction={handleUserInteraction}
                onCameraControllerReady={handleCameraControllerReady}
                referenceObject={referenceObject}
              />
            )}
          </Suspense>
        )}
        {!externalInput && <SectionPanel />}
        {!externalInput && menuVisible && (
          <ContextMenu
            hasAssembly={hasAssembly}
            objectName={selectedObject?.name}
            hiddenComponents={getHiddenSceneObjects(
              circuitJson,
              objectVisibility,
              sceneRef.current?.rootObject,
            )}
            onUnhideComponent={(id) => {
              unhideObject(id)
              closeMenu()
            }}
            onHideObject={
              selectedObject
                ? () => {
                    hideObject(selectedObject.objectId)
                    closeMenu()
                  }
                : undefined
            }
            onIsolateObject={
              selectedObject &&
              objectVisibility.isolatedId !== selectedObject.objectId
                ? () => {
                    isolateObject(selectedObject.objectId)
                    closeMenu()
                  }
                : undefined
            }
            onUnhideAll={
              hasHiddenObjects(objectVisibility)
                ? () => {
                    unhideAllObjects()
                    closeMenu()
                  }
                : undefined
            }
            onViewSchematicComponent={
              selectedComponent && props.onViewSchematicComponent
                ? () => {
                    props.onViewSchematicComponent?.(selectedComponent)
                    closeMenu()
                  }
                : undefined
            }
            explosionAvailable={
              explosion.stages.length > 0 || !!explosion.error
            }
            onExplosionView={() => {
              setExplosionPanelSource(circuitJson)
              setAutoRotate(false)
              closeMenu()
            }}
            onSectionView={() => {
              if (!section?.spec)
                section?.setSpec({
                  axis: "x",
                  offset: section.bounds
                    ? (section.bounds.min.x + section.bounds.max.x) / 2
                    : 0,
                  flipped: false,
                })
              section?.setEditing(true)
              setAutoRotate(false)
              closeMenu()
            }}
            menuRef={menuRef}
            menuPos={menuPos}
            engine={engine}
            preRendered={glbSource !== undefined}
            flexScene={hasFlexGeometry}
            foldPcbs={resolvedFoldPcbs}
            onFoldPcbsToggle={
              hasBends && glbSource === undefined
                ? () => {
                    setFoldPcbs(!resolvedFoldPcbs)
                    setCameraPreset("Custom")
                    closeMenu()
                  }
                : undefined
            }
            cameraPreset={cameraPreset}
            autoRotate={autoRotate}
            referenceObject={referenceObject}
            onEngineSwitch={
              props.geometryEngine === undefined
                ? (newEngine) => {
                    setSavedEngine(newEngine)
                    closeMenu()
                  }
                : undefined
            }
            onCameraPresetSelect={handleCameraPresetSelect}
            onAutoRotateToggle={() => {
              toggleAutoRotate()
              closeMenu()
            }}
            onReferenceObjectSelect={(nextReferenceObject) => {
              setReferenceObject((currentReferenceObject) =>
                toggleReferenceObject(
                  currentReferenceObject,
                  nextReferenceObject,
                ),
              )
              setAutoRotate(false)
              setAutoRotateUserToggled(true)
              setCameraPreset("Custom")
              closeMenu()
            }}
            downloadModelName={selectedModel?.name}
            onDownloadGltf={() => {
              downloadGltf(selectedModel, sceneRef.current?.rootObject)
              closeMenu()
            }}
            onOpenKeyboardShortcuts={() => {
              setIsKeyboardShortcutsDialogOpen(true)
              closeMenu()
            }}
          />
        )}
        {!externalInput && (
          <KeyboardShortcutsDialog
            open={isKeyboardShortcutsDialogOpen}
            onClose={() => setIsKeyboardShortcutsDialogOpen(false)}
          />
        )}
      </div>
    </AssemblyExplosionContext.Provider>
  )
}

export const CadViewer = (props: CadViewerProps) => {
  configureRuntimeFont()
  const sceneRef = useRef<ThreeContextState | null>(null)
  const { interactionMode, renderMode, showGrid, onViewportReady } = props
  const viewportOptions = useMemo(
    () => ({ interactionMode, renderMode, showGrid, onViewportReady }),
    [interactionMode, renderMode, showGrid, onViewportReady],
  )
  return (
    <SchematicNavigationContext.Provider value={sceneRef}>
      <CameraControllerProvider
        defaultTarget={DEFAULT_TARGET}
        initialCameraPosition={INITIAL_CAMERA_POSITION}
        initialCameraType={props.cameraType ?? readStoredCameraType()}
      >
        <LayerVisibilityProvider>
          <AppearanceProvider>
            <ToastProvider>
              <SectionProvider>
                <CadViewportOptionsContext.Provider value={viewportOptions}>
                  <CadViewerInner {...props} />
                </CadViewportOptionsContext.Provider>
              </SectionProvider>
            </ToastProvider>
          </AppearanceProvider>
        </LayerVisibilityProvider>
      </CameraControllerProvider>
    </SchematicNavigationContext.Provider>
  )
}

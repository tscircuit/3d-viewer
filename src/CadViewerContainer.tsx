import { AssemblyExplosionScene } from "./assembly-explosion/AssemblyExplosionScene"
import { useSection } from "./sections/SectionContext"
import { SectionScene } from "./sections/SectionScene"
import type * as React from "react"
import {
  forwardRef,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import * as THREE from "three"
import { zIndexMap } from "../lib/utils/z-index-map"
import packageJson from "../package.json"
import { useAppearance } from "./contexts/appearance-context"
import { useCameraController } from "./contexts/CameraControllerContext"
import { SchematicNavigationScene } from "./contexts/SchematicNavigationContext"
import type { CameraController } from "./hooks/cameraAnimation"
import { CameraAnimatorWithContext } from "./hooks/cameraAnimation"
import { useCameraSession } from "./hooks/useCameraSession"
import { Canvas } from "./react-three/Canvas"
import { Grid } from "./react-three/Grid"
import { Lights } from "./react-three/Lights"
import { OrbitControls } from "./react-three/OrbitControls"
import { useFrame, useThree } from "./react-three/ThreeContext"
import {
  getComparisonBounds,
  type ReferenceObjectType,
} from "./reference-objects/reference-object"
import { OrientationCubeCanvas } from "./three-components/OrientationCubeCanvas"
import { FitCameraToModels } from "./three-components/FitCameraToModels"
import {
  FitCameraToComparison,
  ReferenceObject,
} from "./three-components/reference-object"
import {
  CadViewportLifecycle,
  CadViewportOptionsContext,
} from "./viewport/CadViewport"

export type {
  CameraController,
  CameraPreset,
} from "./hooks/cameraAnimation"

const GRID_ROTATION: [number, number, number] = [Math.PI / 2, 0, 0]

export const RotationTracker = () => {
  const { camera } = useThree()
  const { setCameraRotation } = useCameraController()

  useFrame(() => {
    if (camera) {
      setCameraRotation(camera.rotation)
    }
  })

  return null
}

interface Props {
  autoRotateDisabled?: boolean
  gizmoCubeDisabled?: boolean
  initialCameraPosition?: readonly [number, number, number] | undefined
  clickToInteractEnabled?: boolean
  boardDimensions?: { width?: number; height?: number }
  boardCenter?: { x: number; y: number }
  cameraSessionScope?: string
  fitCameraToModels?: boolean
  referenceObject?: ReferenceObjectType | null
  onUserInteraction?: () => void
  onCameraControllerReady?: (controller: CameraController | null) => void
}

export const CadViewerContainer = forwardRef<
  THREE.Object3D,
  React.PropsWithChildren<Props>
>(
  (
    {
      children,
      initialCameraPosition = [5, -5, 5],
      autoRotateDisabled,
      gizmoCubeDisabled = false,
      clickToInteractEnabled = false,
      boardDimensions,
      boardCenter,
      cameraSessionScope,
      fitCameraToModels = false,
      referenceObject,
      onUserInteraction,
      onCameraControllerReady,
    },
    ref,
  ) => {
    const section = useSection()
    const { interactionMode, renderMode, onViewportReady, showGrid } =
      useContext(CadViewportOptionsContext)
    const externalInput = interactionMode === "external"
    const userInteractedRef = useRef(false)
    const cameraConfiguredRef = useRef(false)
    const [isInteractionEnabled, setIsInteractionEnabled] = useState(
      !clickToInteractEnabled,
    )

    const { mainCameraRef, handleControlsChange, controller } =
      useCameraController()
    const { darkBackgroundEnabled, gridEnabled, lightingEnabled } =
      useAppearance()
    const {
      handleCameraCreated,
      restoredCameraRef,
      handleControlsChange: handleSessionControlsChange,
    } = useCameraSession({ cameraSessionScope })

    const exposedController = useMemo<CameraController | null>(() => {
      if (!controller || !fitCameraToModels) return controller
      // An embedding app's explicit view takes priority over initial framing,
      // including when its models finish loading after the camera command.
      return {
        animateTo: (config) => {
          cameraConfiguredRef.current = true
          controller.animateTo(config)
        },
        animateToPreset: (preset) => {
          if (preset !== "Custom") cameraConfiguredRef.current = true
          controller.animateToPreset(preset)
        },
      }
    }, [controller, fitCameraToModels])

    useEffect(() => {
      if (onCameraControllerReady) {
        onCameraControllerReady(exposedController)
      }
    }, [exposedController, onCameraControllerReady])

    const comparisonBounds = useMemo(() => {
      if (!referenceObject) return undefined
      return getComparisonBounds(referenceObject, boardDimensions, boardCenter)
    }, [referenceObject, boardDimensions, boardCenter])

    const gridSectionSize = useMemo(() => {
      if (!boardDimensions) return 10
      const width = boardDimensions.width ?? 0
      const height = boardDimensions.height ?? 0
      return Math.max(Math.max(width, height) * 1.5, 10)
    }, [boardDimensions])

    const orbitTarget = useMemo(() => {
      if (comparisonBounds) {
        return [
          (comparisonBounds.minX + comparisonBounds.maxX) / 2,
          (comparisonBounds.minY + comparisonBounds.maxY) / 2,
          (comparisonBounds.minZ + comparisonBounds.maxZ) / 2,
        ] as [number, number, number]
      }
      if (!boardCenter) return undefined
      return [boardCenter.x, boardCenter.y, 0] as [number, number, number]
    }, [boardCenter, comparisonBounds])

    return (
      <div
        style={{ position: "relative", width: "100%", height: "100%" }}
        onPointerDownCapture={() => {
          userInteractedRef.current = true
        }}
        onWheelCapture={() => {
          userInteractedRef.current = true
        }}
      >
        {!externalInput && !gizmoCubeDisabled && <OrientationCubeCanvas />}
        <Canvas
          key={cameraSessionScope}
          ref={ref}
          scene={{ up: new THREE.Vector3(0, 0, 1) }}
          camera={{ up: [0, 0, 1], position: initialCameraPosition }}
          renderMode={renderMode}
          hoverEnabled={!externalInput}
          onCreated={({ camera }) => {
            mainCameraRef.current = camera
            handleCameraCreated(camera)
          }}
        >
          {!externalInput && (
            <>
              <SectionScene />
              <SchematicNavigationScene />
              <AssemblyExplosionScene />
              <RotationTracker />
            </>
          )}
          <CameraAnimatorWithContext />
          {!externalInput && isInteractionEnabled && (
            <OrbitControls
              autoRotate={!autoRotateDisabled && !section?.spec}
              autoRotateSpeed={1}
              onStart={onUserInteraction}
              rotateSpeed={0.5}
              panSpeed={0.75}
              zoomSpeed={0.5}
              enableDamping={true}
              dampingFactor={0.1}
              target={orbitTarget}
              onControlsChange={(controls) => {
                handleControlsChange(controls)
                handleSessionControlsChange()
              }}
            />
          )}
          <Lights
            boardDimensions={boardDimensions}
            boardCenter={boardCenter}
            darkBackgroundEnabled={darkBackgroundEnabled}
            shadowsEnabled={lightingEnabled}
          />
          {referenceObject && (
            <ReferenceObject
              type={referenceObject}
              boardDimensions={boardDimensions}
              boardCenter={boardCenter}
            />
          )}
          {comparisonBounds && (
            <FitCameraToComparison bounds={comparisonBounds} />
          )}
          {(externalInput ? (showGrid ?? gridEnabled) : gridEnabled) && (
            <Grid
              rotation={GRID_ROTATION}
              infiniteGrid
              cellSize={3}
              sectionSize={gridSectionSize}
            />
          )}
          {children}
          {fitCameraToModels && (
            <FitCameraToModels
              enabled={!referenceObject}
              restoredCameraRef={restoredCameraRef}
              userInteractedRef={userInteractedRef}
              cameraConfiguredRef={cameraConfiguredRef}
            />
          )}
          {onViewportReady && (
            <CadViewportLifecycle onViewportReady={onViewportReady} />
          )}
        </Canvas>
        {!externalInput && (
          <div
            style={{
              position: "absolute",
              right: 24,
              bottom: 24,
              fontFamily: "sans-serif",
              color: "white",
              WebkitTextStroke: "0.5px rgba(0, 0, 0, 0.5)",
              fontSize: 11,
            }}
          >
            @{packageJson.version}
          </div>
        )}
        {!externalInput && clickToInteractEnabled && !isInteractionEnabled && (
          <button
            type="button"
            onClick={() => setIsInteractionEnabled(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                setIsInteractionEnabled(true)
              }
            }}
            style={{
              position: "absolute",
              inset: 0,
              cursor: "pointer",
              zIndex: zIndexMap.clickToInteractOverlay,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                backgroundColor: "rgba(0, 0, 0, 0.8)",
                color: "white",
                padding: "12px 24px",
                borderRadius: "8px",
                fontSize: "16px",
                fontFamily: "sans-serif",
                pointerEvents: "none",
              }}
            >
              Click to Interact
            </div>
          </button>
        )}
      </div>
    )
  },
)

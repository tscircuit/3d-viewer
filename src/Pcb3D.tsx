import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import type * as React from "react"
import {
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
} from "react"
import * as THREE from "three"
import { AnyCadComponent } from "./AnyCadComponent"
import {
  LayerVisibilityContext,
  LayerVisibilityProvider,
} from "./contexts/LayerVisibilityContext"
import { useConvertChildrenToCircuitJson } from "./hooks/use-convert-children-to-soup"
import { useStlsFromGeom } from "./hooks/use-stls-from-geom"
import { useBoardGeomBuilder } from "./hooks/useBoardGeomBuilder"
import { usePcbThickness } from "./hooks/usePcbThickness"
import {
  HoverContext,
  type HoverContextState,
} from "./react-three/HoverContext"
import { ThreeContext, useThree } from "./react-three/ThreeContext"
import { BoardGroup } from "./three-components/BoardGroup"
import { CadCable, getCadCables } from "./three-components/CadCable"
import { Error3d } from "./three-components/Error3d"
import { JscadBoardTextures } from "./three-components/JscadBoardTextures"
import { ThreeErrorBoundary } from "./three-components/ThreeErrorBoundary"
import { VisibleSTLModel } from "./three-components/VisibleSTLModel"
import {
  isObjectHidden,
  type ObjectVisibility,
} from "./utils/object-visibility"
import { addFauxBoardIfNeeded } from "./utils/preprocess-circuit-json"

const NOOP_HOVER_CONTEXT: HoverContextState = {
  addHoverable: () => {},
  removeHoverable: () => {},
}

export interface Pcb3DProps {
  circuitJson?: AnyCircuitElement[]
  children?: React.ReactNode
  position?: readonly [number, number, number]
  rotation?: readonly [number, number, number]
  resolveStaticAsset?: (modelUrl: string) => string
  objectVisibility?: ObjectVisibility
}

const Pcb3DSceneContent = ({
  circuitJson,
  children,
  resolveStaticAsset,
  objectVisibility,
}: Omit<Pcb3DProps, "position" | "rotation">) => {
  const childrenCircuitJson = useConvertChildrenToCircuitJson(children)
  const internalCircuitJson = useMemo(() => {
    return addFauxBoardIfNeeded(
      circuitJson ?? childrenCircuitJson,
    ) as AnyCircuitElement[]
  }, [circuitJson, childrenCircuitJson])

  const boardGeom = useBoardGeomBuilder(internalCircuitJson)
  const { stls: boardStls } = useStlsFromGeom(boardGeom)
  const pcbThickness = usePcbThickness(internalCircuitJson)

  const isFauxBoard = useMemo(() => {
    if (!internalCircuitJson) return false
    try {
      const board = su(internalCircuitJson).pcb_board.list()[0]
      return !!board && board.pcb_board_id === "faux-board"
    } catch {
      return false
    }
  }, [internalCircuitJson])

  const renderedBoardId = useMemo(() => {
    const panel = internalCircuitJson.find((e) => e.type === "pcb_panel")
    if (panel?.type === "pcb_panel") return panel.pcb_panel_id
    return su(internalCircuitJson)
      .pcb_board.list()
      .find((board) => !board.pcb_panel_id)?.pcb_board_id
  }, [internalCircuitJson])

  const cadComponents = useMemo(
    () =>
      su(internalCircuitJson)
        .cad_component.list()
        .filter(
          (cad) => !isObjectHidden(objectVisibility, cad.cad_component_id),
        ),
    [internalCircuitJson, objectVisibility],
  )
  const cadCables = useMemo(
    () =>
      getCadCables(internalCircuitJson).filter(
        (cable) => !isObjectHidden(objectVisibility, cable.cad_cable_id),
      ),
    [internalCircuitJson, objectVisibility],
  )

  return (
    <>
      <BoardGroup
        pcbBoardId={renderedBoardId}
        hidden={isObjectHidden(objectVisibility, renderedBoardId)}
      >
        {boardStls.map(({ stlData, color, layerType }, index) => (
          <VisibleSTLModel
            key={`${layerType ?? "board"}-${String(color)}-${stlData.byteLength}`}
            stlData={stlData}
            color={color}
            opacity={index === 0 ? (isFauxBoard ? 0.8 : 0.95) : 1}
            layerType={layerType}
          />
        ))}
        <JscadBoardTextures
          circuitJson={internalCircuitJson}
          pcbThickness={pcbThickness}
          isFaux={isFauxBoard}
        />
      </BoardGroup>
      {cadComponents.map((cad_component) => (
        <ThreeErrorBoundary
          key={cad_component.cad_component_id}
          fallback={({ error }) => (
            <Error3d cad_component={cad_component} error={error} />
          )}
        >
          <AnyCadComponent
            key={cad_component.cad_component_id}
            cad_component={cad_component}
            circuitJson={internalCircuitJson}
            resolveStaticAsset={resolveStaticAsset}
          />
        </ThreeErrorBoundary>
      ))}
      {cadCables.map((cable) => (
        <CadCable key={cable.cad_cable_id} cable={cable} />
      ))}
    </>
  )
}

/**
 * Composable Three.js PCB scene component. Mounts a single `THREE.Group`
 * ("pcb-3d") into the active `ThreeContext` without owning a canvas, camera,
 * lighting, or controls so callers can embed PCBs inside custom 3D scenes.
 */
export const Pcb3D = forwardRef<THREE.Group, Pcb3DProps>(
  (
    {
      circuitJson,
      children,
      position,
      rotation,
      resolveStaticAsset,
      objectVisibility,
    },
    ref,
  ) => {
    const parentScene = useThree()
    const hasLayerVisibility = useContext(LayerVisibilityContext) !== undefined
    const hasHoverContext = useContext(HoverContext) !== null

    const group = useMemo(() => {
      const next = new THREE.Group()
      next.name = "pcb-3d"
      return next
    }, [])

    useImperativeHandle(ref, () => group, [group])

    useEffect(() => {
      parentScene.rootObject.add(group)
      return () => {
        parentScene.rootObject.remove(group)
      }
    }, [parentScene.rootObject, group])

    useEffect(() => {
      if (position) {
        group.position.set(position[0], position[1], position[2])
      } else {
        group.position.set(0, 0, 0)
      }
      if (rotation) {
        group.rotation.set(rotation[0], rotation[1], rotation[2])
      } else {
        group.rotation.set(0, 0, 0)
      }
      parentScene.requestRender?.()
    }, [
      group,
      parentScene,
      position?.[0],
      position?.[1],
      position?.[2],
      rotation?.[0],
      rotation?.[1],
      rotation?.[2],
    ])

    const scopedScene = useMemo(
      () => ({ ...parentScene, rootObject: group }),
      [parentScene, group],
    )

    let content: React.ReactNode = (
      <Pcb3DSceneContent
        circuitJson={circuitJson}
        resolveStaticAsset={resolveStaticAsset}
        objectVisibility={objectVisibility}
      >
        {children}
      </Pcb3DSceneContent>
    )

    if (!hasLayerVisibility) {
      content = <LayerVisibilityProvider>{content}</LayerVisibilityProvider>
    }

    if (!hasHoverContext) {
      content = (
        <HoverContext.Provider value={NOOP_HOVER_CONTEXT}>
          {content}
        </HoverContext.Provider>
      )
    }

    return (
      <ThreeContext.Provider value={scopedScene}>
        {content}
      </ThreeContext.Provider>
    )
  },
)

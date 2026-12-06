import { su } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import type * as React from "react"
import { forwardRef, useMemo } from "react"
import type * as THREE from "three"
import { CadViewerContainer } from "./CadViewerContainer"
import type { CameraController } from "./hooks/cameraAnimation"
import { useConvertChildrenToCircuitJson } from "./hooks/use-convert-children-to-soup"
import { Pcb3D } from "./Pcb3D"
import type { ReferenceObjectType } from "./reference-objects/reference-object"
import { getInitialCameraPosition } from "./utils/get-initial-camera-position"
import type { ObjectVisibility } from "./utils/object-visibility"
import { calculateOutlineBounds } from "./utils/outline-bounds"
import { addFauxBoardIfNeeded } from "./utils/preprocess-circuit-json"

interface Props {
  /**
   * @deprecated Use circuitJson instead.
   */
  soup?: AnyCircuitElement[]
  circuitJson?: AnyCircuitElement[]
  autoRotateDisabled?: boolean
  clickToInteractEnabled?: boolean
  cameraType?: "orthographic" | "perspective"
  onUserInteraction?: () => void
  onCameraControllerReady?: (controller: CameraController | null) => void
  resolveStaticAsset?: (modelUrl: string) => string
  referenceObject?: ReferenceObjectType | null
  objectVisibility?: ObjectVisibility
}

export const CadViewerJscad = forwardRef<
  THREE.Object3D,
  React.PropsWithChildren<Props>
>(
  (
    {
      circuitJson,
      children,
      autoRotateDisabled,
      clickToInteractEnabled,
      onUserInteraction,
      onCameraControllerReady,
      resolveStaticAsset,
      referenceObject,
      objectVisibility,
    },
    ref,
  ) => {
    const childrenSoup = useConvertChildrenToCircuitJson(children)
    const internalCircuitJson = useMemo(() => {
      return addFauxBoardIfNeeded(
        circuitJson ?? childrenSoup,
      ) as AnyCircuitElement[]
    }, [circuitJson, childrenSoup])

    const boardDimensions = useMemo(() => {
      if (!internalCircuitJson) return undefined
      try {
        const board = su(internalCircuitJson).pcb_board.list()[0]
        if (!board) return undefined
        const bounds = calculateOutlineBounds(board)
        return { width: bounds.width, height: bounds.height }
      } catch (e) {
        console.error(e)
        return undefined
      }
    }, [internalCircuitJson])

    const boardCenter = useMemo(() => {
      if (!internalCircuitJson) return undefined
      try {
        const board = su(internalCircuitJson).pcb_board.list()[0]
        if (!board) return undefined
        const bounds = calculateOutlineBounds(board)
        return { x: bounds.centerX, y: bounds.centerY }
      } catch (e) {
        console.error(e)
        return undefined
      }
    }, [internalCircuitJson])

    const cameraSessionScope = useMemo(() => {
      if (!internalCircuitJson) return undefined
      const board = su(internalCircuitJson).pcb_board.list()[0]
      if (!board) return undefined
      return JSON.stringify({
        pcbBoardId: board.pcb_board_id,
        center: boardCenter,
        dimensions: boardDimensions,
      })
    }, [internalCircuitJson, boardCenter, boardDimensions])

    const initialCameraPosition = useMemo(() => {
      return getInitialCameraPosition({ boardDimensions, boardCenter })
    }, [boardDimensions, boardCenter])

    return (
      <CadViewerContainer
        ref={ref}
        autoRotateDisabled={autoRotateDisabled}
        initialCameraPosition={initialCameraPosition}
        clickToInteractEnabled={clickToInteractEnabled}
        boardDimensions={boardDimensions}
        boardCenter={boardCenter}
        cameraSessionScope={cameraSessionScope}
        fitCameraToModels={!boardDimensions}
        referenceObject={referenceObject}
        onUserInteraction={onUserInteraction}
        onCameraControllerReady={onCameraControllerReady}
      >
        <Pcb3D
          circuitJson={internalCircuitJson}
          resolveStaticAsset={resolveStaticAsset}
          objectVisibility={objectVisibility}
        />
      </CadViewerContainer>
    )
  },
)

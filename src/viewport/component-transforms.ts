import { Matrix4, type Object3D } from "three"
import { observeSceneGraph } from "../react-three/observe-scene-graph"

export function getPcbComponentId(object: Object3D): string | undefined {
  const id: unknown = object.userData.pcb_component_id
  return typeof id === "string" ? id : undefined
}

export function createComponentTransforms(
  root: Object3D,
  requestRender: () => void,
) {
  const components = new Map<string, Object3D[]>()
  const boards = new Map<string, Object3D[]>()
  const originals = new Map<
    Object3D,
    { matrix: Matrix4; autoUpdate: boolean }
  >()
  let transforms = new Map<string, Matrix4>()
  let needsIndex = true
  const local = new Matrix4()
  const stopObserving = observeSceneGraph(root, () => {
    needsIndex = true
    requestRender()
  })

  function restore(
    object: Object3D,
    original: { matrix: Matrix4; autoUpdate: boolean },
  ) {
    object.matrix.copy(original.matrix)
    object.matrixAutoUpdate = original.autoUpdate
    object.matrixWorldNeedsUpdate = true
    originals.delete(object)
  }

  function apply() {
    const next = new Set<Object3D>()
    for (const [id, transform] of transforms) {
      for (const object of components.get(id) ?? []) {
        const parent = object.parent
        if (!parent) continue
        next.add(object)
        let original = originals.get(object)
        if (!original) {
          if (object.matrixAutoUpdate) object.updateMatrix()
          original = {
            matrix: object.matrix.clone(),
            autoUpdate: object.matrixAutoUpdate,
          }
          originals.set(object, original)
        }
        // Convert the scene-space transform into the component's parent space.
        parent.updateWorldMatrix(true, false)
        object.matrix.copy(
          local
            .copy(parent.matrixWorld)
            .invert()
            .multiply(transform)
            .multiply(parent.matrixWorld)
            .multiply(original.matrix),
        )
        object.matrixAutoUpdate = false
        object.matrixWorldNeedsUpdate = true
      }
    }
    for (const [object, original] of originals) {
      if (!next.has(object)) restore(object, original)
    }
  }

  function refresh() {
    if (!needsIndex) return false
    needsIndex = false
    components.clear()
    boards.clear()
    // Only index the outermost group for each identity along a branch.
    function visit(object: Object3D, component?: string, board?: string) {
      const componentId = getPcbComponentId(object) ?? component
      const boardData: unknown =
        object.userData.pcb_board_id ?? object.userData.pcb_panel_id
      const boardId = typeof boardData === "string" ? boardData : board
      if (componentId && componentId !== component) {
        const objects = components.get(componentId) ?? []
        objects.push(object)
        components.set(componentId, objects)
      }
      if (boardId && boardId !== board) {
        const objects = boards.get(boardId) ?? []
        objects.push(object)
        boards.set(boardId, objects)
      }
      for (const child of object.children) visit(child, componentId, boardId)
    }
    visit(root)
    apply()
    return true
  }

  return {
    refresh,
    getComponentObjects(id: string): readonly Object3D[] {
      refresh()
      return components.get(id) ?? []
    },
    getBoardObjects(id: string): readonly Object3D[] {
      refresh()
      return boards.get(id) ?? []
    },
    setTransforms(next: ReadonlyMap<string, Matrix4>) {
      transforms = new Map(
        Array.from(next, ([id, transform]) => [id, transform.clone()]),
      )
      if (!refresh()) apply()
      requestRender()
    },
    dispose() {
      stopObserving()
      for (const [object, original] of originals) restore(object, original)
    },
  }
}

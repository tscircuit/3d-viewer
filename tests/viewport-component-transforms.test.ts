import { expect, mock, test } from "bun:test"
import { Group, Matrix4, Vector3 } from "three"
import { createComponentTransforms } from "../src/viewport/component-transforms"

function component(id: string) {
  const object = new Group()
  object.userData.pcb_component_id = id
  return object
}

test("preview matrices are applied in world space to each component once", () => {
  const root = new Group()
  const board = new Group()
  board.userData.pcb_board_id = "board"
  board.rotation.z = Math.PI / 2
  root.add(board)
  const first = component("pcb1")
  const second = component("pcb1")
  const nested = component("pcb1")
  const untouched = component("pcb2")
  first.position.x = 2
  second.position.y = 3
  nested.position.z = 1
  first.add(nested)
  board.add(first, second, untouched)
  const preview = createComponentTransforms(root, () => {})
  const read = (group: Group) => group.getWorldPosition(new Vector3())
  const original = [first, second, nested, untouched].map(read)
  const transform = new Matrix4()
    .makeTranslation(4, -2, 1)
    .multiply(new Matrix4().makeRotationX(Math.PI))

  expect(preview.getComponentObjects("pcb1")).toEqual([first, second])
  expect(preview.getBoardObjects("board")).toEqual([board])
  const transforms = new Map([["pcb1", transform]])
  preview.setTransforms(transforms)
  preview.setTransforms(transforms)
  for (const [index, object] of [first, second, nested, untouched].entries()) {
    const expected = original[index]!.clone()
    if (object !== untouched) expected.applyMatrix4(transform)
    expect(read(object).distanceTo(expected)).toBeLessThan(1e-8)
  }

  preview.setTransforms(new Map())
  for (const [index, object] of [first, second, nested, untouched].entries()) {
    expect(read(object).distanceTo(original[index]!)).toBeLessThan(1e-8)
    expect(object.matrixAutoUpdate).toBe(true)
  }
  preview.dispose()
})

test("late and removed model groups share the preview and restore their original matrices", () => {
  const root = new Group()
  const requestRender = mock(() => {})
  const preview = createComponentTransforms(root, requestRender)
  const parent = new Group()
  root.add(parent)
  const transform = new Matrix4().makeTranslation(7, 0, 0)
  preview.setTransforms(new Map([["pcb1", transform]]))
  transform.identity()

  const first = component("pcb1")
  first.matrixAutoUpdate = false
  first.matrix.makeTranslation(2, 0, 0)
  parent.add(first)
  expect(requestRender).toHaveBeenCalled()
  expect(preview.getComponentObjects("pcb1")).toEqual([first])
  expect(first.getWorldPosition(new Vector3()).x).toBe(9)

  const replacement = component("pcb1")
  parent.remove(first)
  parent.add(replacement)
  preview.refresh()
  expect(first.getWorldPosition(new Vector3()).x).toBe(2)
  expect(first.matrixAutoUpdate).toBe(false)
  expect(replacement.getWorldPosition(new Vector3()).x).toBe(7)

  preview.dispose()
  expect(replacement.getWorldPosition(new Vector3()).x).toBe(0)
  expect(replacement.matrixAutoUpdate).toBe(true)
  const redraws = requestRender.mock.calls.length
  parent.add(component("pcb2"))
  expect(requestRender.mock.calls.length).toBe(redraws)
})

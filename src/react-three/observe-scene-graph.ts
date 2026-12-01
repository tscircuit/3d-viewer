import type { Object3D } from "three"

export function observeSceneGraph(root: Object3D, onChange: () => void) {
  const add = ({ child }: { child: Object3D }) => {
    child.traverse(observe)
    onChange()
  }
  const remove = ({ child }: { child: Object3D }) => {
    child.traverse(unobserve)
    onChange()
  }
  function observe(object: Object3D) {
    object.addEventListener("childadded", add)
    object.addEventListener("childremoved", remove)
  }
  function unobserve(object: Object3D) {
    object.removeEventListener("childadded", add)
    object.removeEventListener("childremoved", remove)
  }

  root.traverse(observe)
  return () => root.traverse(unobserve)
}

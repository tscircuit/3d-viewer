import type * as THREE from "three"
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js"

export interface ExportSceneToStlOptions {
  binary?: boolean
}

export function exportSceneToStl(
  rootObject: THREE.Object3D,
  options: ExportSceneToStlOptions & { binary: true },
): ArrayBuffer
export function exportSceneToStl(
  rootObject: THREE.Object3D,
  options?: ExportSceneToStlOptions & { binary?: false },
): string
export function exportSceneToStl(
  rootObject: THREE.Object3D,
  options?: ExportSceneToStlOptions,
): string | ArrayBuffer
export function exportSceneToStl(
  rootObject: THREE.Object3D,
  options: ExportSceneToStlOptions = {},
): string | ArrayBuffer {
  rootObject.updateMatrixWorld(true)
  const exporter = new STLExporter()

  if (options.binary) {
    const stlView = exporter.parse(rootObject, { binary: true })
    const stlBytes = new Uint8Array(stlView.byteLength)
    stlBytes.set(
      new Uint8Array(stlView.buffer, stlView.byteOffset, stlView.byteLength),
    )
    return stlBytes.buffer
  }

  return exporter.parse(rootObject, { binary: false })
}

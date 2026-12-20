import { describe, expect, test } from "bun:test"
import { JSDOM } from "jsdom"
import * as THREE from "three"
import { loadCameraSession } from "../src/utils/camera-session-storage"
import { clampRectBorderRadius } from "../src/utils/rect-border-radius"
import {
  resolveSoldermaskColor,
  resolveSoldermaskOpacity,
  soldermaskColorToCss,
} from "../src/utils/soldermask-color"
import { parseDimensionToMm } from "../src/utils/units"

describe("parseDimensionToMm unit and syntax validation", () => {
  test("rejects unit-only/unknown-unit strings and supports signed/scientific dimensions", () => {
    expect(parseDimensionToMm("mm")).toBeUndefined()
    expect(parseDimensionToMm("in")).toBeUndefined()
    expect(parseDimensionToMm("mil")).toBeUndefined()
    expect(parseDimensionToMm("10cm")).toBeUndefined()
    expect(parseDimensionToMm("10foo")).toBeUndefined()

    expect(parseDimensionToMm("+1in")).toBeCloseTo(25.4)
    expect(parseDimensionToMm("1e-1in")).toBeCloseTo(2.54)
    expect(parseDimensionToMm(".5mm")).toBeCloseTo(0.5)
    expect(parseDimensionToMm("100mil")).toBeCloseTo(2.54)
  })
})

describe("soldermask-color prototype key and channel clamping guards", () => {
  test("ignores Object.prototype keys and clamps out-of-gamut CSS channels", () => {
    expect(resolveSoldermaskColor("toString")).toBeNull()
    expect(resolveSoldermaskColor("constructor")).toBeNull()
    expect(resolveSoldermaskColor("valueOf")).toBeNull()

    expect(resolveSoldermaskOpacity("toString")).toBe(0.875)
    expect(resolveSoldermaskOpacity("constructor")).toBe(0.875)

    const outOfRange = new THREE.Color().setRGB(2, -0.5, 0.5)
    expect(soldermaskColorToCss(outOfRange)).toBe("rgb(255,0,188)")
  })
})

describe("loadCameraSession atomic validation", () => {
  test("rejects partial or non-finite session payloads without mutating the camera", () => {
    const dom = new JSDOM("", { url: "https://3d-viewer.test" })
    const previousSessionStorage = globalThis.sessionStorage
    globalThis.sessionStorage = dom.window.sessionStorage

    try {
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000)
      camera.position.set(10, 20, 30)
      const controls = {
        target: new THREE.Vector3(1, 2, 3),
        update: () => {},
      }

      // Missing target: previously mutated position/quaternion/up/fov before failing.
      dom.window.sessionStorage.setItem(
        "cadViewerCameraStateSession:partial",
        JSON.stringify({
          position: [99, 88, 77],
          quaternion: [0, 0, 0, 1],
          up: [0, 1, 0],
          fov: 60,
        }),
      )
      expect(
        loadCameraSession({
          camera,
          controls,
          cameraSessionScope: "partial",
        }),
      ).toBeFalse()
      expect(camera.position.toArray()).toEqual([10, 20, 30])
      expect(camera.fov).toBe(45)

      // Invalid fov=0 / non-finite position: previously silently returned true with broken camera.
      dom.window.sessionStorage.setItem(
        "cadViewerCameraStateSession:invalid-values",
        JSON.stringify({
          position: [1, 2, null],
          quaternion: [0, 0, 0, 1],
          up: [0, 1, 0],
          fov: 0,
          target: [0, 0, 0],
        }),
      )
      expect(
        loadCameraSession({
          camera,
          controls,
          cameraSessionScope: "invalid-values",
        }),
      ).toBeFalse()
      expect(camera.position.toArray()).toEqual([10, 20, 30])
      expect(camera.fov).toBe(45)
    } finally {
      globalThis.sessionStorage = previousSessionStorage
    }
  })
})

describe("clampRectBorderRadius dimension validation", () => {
  test("returns 0 when width or height is non-finite or non-positive", () => {
    expect(clampRectBorderRadius(Number.NaN, 10, 1)).toBe(0)
    expect(clampRectBorderRadius(10, Number.NaN, 1)).toBe(0)
    expect(clampRectBorderRadius(0, 10, 1)).toBe(0)
    expect(clampRectBorderRadius(-4, 10, 1)).toBe(0)
  })
})

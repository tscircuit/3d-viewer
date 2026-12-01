import { expect, test } from "@playwright/test"

for (const engine of ["jscad", "manifold", "glb"]) {
  test(`${engine} provides a stable viewport for placement tools`, async ({
    page,
  }) => {
    await page.goto(`viewport.html?engine=${engine}`)
    await expect
      .poll(() =>
        page.evaluate(() =>
          Boolean(
            window.viewportTest?.getCenter(0) &&
              window.viewportTest?.getCenter(1),
          ),
        ),
      )
      .toBe(true)
    await expect(page.locator("canvas")).toHaveCount(2)

    const orientation = await page.evaluate(() => {
      const { viewports, getCenter } = window.viewportTest
      const { camera, requestRender } = viewports[0]!
      const center = getCenter(0)!
      camera.position.set(center.x, center.y, 30)
      camera.up.set(0, 1, 0)
      camera.lookAt(center.x, center.y, 0)
      requestRender()
      return camera.quaternion.toArray()
    })
    const bounds = (await page.locator("canvas").first().boundingBox())!
    await page.mouse.move(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    )
    await page.mouse.down()
    await page.mouse.move(
      bounds.x + bounds.width / 2 + 40,
      bounds.y + bounds.height / 2 + 20,
      { steps: 4 },
    )
    await page.mouse.up()
    expect(
      await page.evaluate(() =>
        window.viewportTest.viewports[0]!.camera.quaternion.toArray(),
      ),
    ).toEqual(orientation)

    const preview = await page.evaluate(() => {
      const { viewports, mounts, componentId, getCenter } = window.viewportTest
      const viewport = viewports[0]!
      const component = viewport.getComponentObjects(componentId)[0]!
      const before = getCenter(0)!
      const otherBefore = getCenter(1)!
      const transforms = new Map([
        [componentId, component.matrix.clone().makeTranslation(3, 0, 0)],
      ])
      viewport.setComponentTransforms(transforms)
      const after = getCenter(0)!
      const rect = viewport.canvas.getBoundingClientRect()
      const point = after.clone().project(viewport.camera)
      const picked = viewport.pickComponent({
        x: rect.left + ((point.x + 1) * rect.width) / 2,
        y: rect.top + ((1 - point.y) * rect.height) / 2,
      })
      window.viewportTest.canvas = viewport.canvas
      window.viewportTest.component = component
      viewport.setProjection("perspective")
      window.viewportTest.rerender()
      return {
        delta: after.x - before.x,
        picked: picked === componentId,
        isolated: otherBefore.equals(getCenter(1)!),
        mountCount: mounts[0],
        originalX: before.x,
      }
    })
    expect(preview.delta).toBeCloseTo(3)
    expect(preview.picked).toBe(true)
    expect(preview.isolated).toBe(true)
    await expect
      .poll(() =>
        page.evaluate(() => window.viewportTest.viewports[0]?.camera.type),
      )
      .toBe("PerspectiveCamera")

    const result = await page.evaluate(async () => {
      const { canvas, component, componentId, viewports, mounts, getCenter } =
        window.viewportTest
      const viewport = viewports[0]!
      const mounted =
        viewport.canvas === canvas &&
        viewport.getComponentObjects(componentId)[0] === component
      const overlay = component!.clone(false)
      overlay.userData.pcb_component_id = "overlay"
      const removeOverlay = viewport.addOverlay(overlay)
      const overlayAttached =
        overlay.parent !== null &&
        viewport.getComponentObjects("overlay").length === 0
      removeOverlay()
      let frames = 0
      const stop = viewport.subscribeFrame(() => frames++)
      const waitForFrames = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      await waitForFrames()
      const first = frames
      await waitForFrames()
      const idle = frames - first
      viewport.requestRender()
      viewport.requestRender()
      await waitForFrames()
      const requested = frames - first - idle
      stop()
      viewport.setComponentTransforms(new Map())
      return {
        mounted,
        mountCount: mounts[0],
        idle,
        requested,
        overlayDetached: overlayAttached && overlay.parent === null,
        restoredX: getCenter(0)!.x,
      }
    })
    expect(result).toEqual({
      mounted: true,
      mountCount: preview.mountCount,
      idle: 0,
      requested: 1,
      overlayDetached: true,
      restoredX: expect.closeTo(preview.originalX),
    })
    await page.evaluate(() => window.viewportTest.unmount())
    await expect(page.locator("canvas")).toHaveCount(0)
    expect(await page.evaluate(() => window.viewportTest.viewports)).toEqual([
      null,
      null,
    ])
  })
}

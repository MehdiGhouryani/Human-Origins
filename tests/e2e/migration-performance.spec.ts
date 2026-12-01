import {expect,test} from '@playwright/test'

// Verify that the high-resolution coastline is fetched only when the map can display it.
test.describe('migration map detail loading',()=>{
  test('does not request the fine coastline until the map is zoomed in',async({page})=>{
    if(test.info().project.name!=='phone') test.skip()
    let fineLandRequests=0
    await page.route('**/geo/land-50m.json',async route=>{
      fineLandRequests++
      await route.continue()
    })
    await page.setViewportSize({width:390,height:844})
    await page.goto('/?mode=migration',{waitUntil:'networkidle'})
    await page.waitForTimeout(300)
    expect(fineLandRequests,'the 50m coastline is not visible at the initial scene zoom').toBe(0)

    const zoomIn=page.getByRole('button',{name:'Zoom in'})
    await zoomIn.click()
    await zoomIn.click()
    await expect.poll(()=>fineLandRequests,{timeout:5000}).toBe(1)
  })
})

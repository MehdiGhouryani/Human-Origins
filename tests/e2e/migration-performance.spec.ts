import {expect,test} from '@playwright/test'

// Verify that the high-resolution coastline is fetched only when the map can display it.
test.describe('migration map detail loading',()=>{
  test('starts with mobile scene details collapsed without a layout shift',async({page})=>{
    if(test.info().project.name!=='phone') test.skip()
    await page.addInitScript(()=>{
      const state={value:0}
      Object.defineProperty(window,'__migrationLayoutShift',{value:state})
      new PerformanceObserver(list=>{
        for(const entry of list.getEntries() as Array<PerformanceEntry&{hadRecentInput?:boolean;value?:number}>){
          if(!entry.hadRecentInput) state.value+=entry.value??0
        }
      }).observe({type:'layout-shift',buffered:true})
    })
    await page.setViewportSize({width:390,height:844})
    await page.goto('/?mode=migration',{waitUntil:'networkidle'})
    const collapsed=page.locator('.atlas-bottom .atlas-card-collapsed')
    await expect(collapsed).toBeVisible()
    const before=await page.locator('.atlas-bottom').boundingBox()
    await page.waitForTimeout(3600)
    const after=await page.locator('.atlas-bottom').boundingBox()
    const cls=await page.evaluate(()=>(
      window as Window&{__migrationLayoutShift?:{value:number}}
    ).__migrationLayoutShift?.value??null)
    expect(before).not.toBeNull()
    expect(after).not.toBeNull()
    expect(cls).not.toBeNull()
    expect(cls??1,'mobile map should not shift after hydration').toBeLessThan(0.01)
    expect(Math.abs((after?.y??0)-(before?.y??0)),'mobile story dock should remain in place').toBeLessThanOrEqual(1)
  })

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

    const zoomIn=page.getByRole('button',{name:'Zoom in',exact:true})
    await zoomIn.click()
    await zoomIn.click()
    await expect.poll(()=>fineLandRequests,{timeout:5000}).toBe(1)
  })
})

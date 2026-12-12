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

    await page.getByRole('button',{name:'Map controls',exact:true}).click()
    const zoomIn=page.getByRole('button',{name:'Zoom in',exact:true})
    await zoomIn.click()
    await zoomIn.click()
    await expect.poll(()=>fineLandRequests,{timeout:5000}).toBe(1)
  })
  test('loads map panels on demand and keeps their controls usable',async({page})=>{
    if(test.info().project.name!=='phone') test.skip()
    await page.setViewportSize({width:390,height:844})
    await page.goto('/?mode=migration',{waitUntil:'networkidle'})

    const controls=page.getByRole('button',{name:'Map controls',exact:true})
    await expect(controls).toBeVisible()
    await expect(page.getByRole('button',{name:'Zoom in',exact:true})).toBeHidden()
    await expect(page.getByRole('button',{name:'Layers',exact:true})).toBeHidden()
    await expect(page.locator('.atlas-pips')).toBeHidden()
    await expect(page.getByRole('slider',{name:'Story timeline'})).toBeVisible()
    await expect(controls).toHaveAttribute('aria-expanded','false')
    const visibleControls=await page.evaluate(()=>{
      const selector='button,a[href],input,select,textarea,summary,[role=tab],[role=button]'
      return [...document.querySelectorAll<HTMLElement>(selector)].filter(element=>{
        if(element.closest('.atlas-overlay')) return false // Site pins and corridors are map content, not chrome controls.
        if(element.getClientRects().length===0) return false
        let ancestor:HTMLElement|null=element
        while(ancestor){
          const style=getComputedStyle(ancestor)
          if(ancestor.hidden||style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse') return false
          if(ancestor instanceof HTMLDetailsElement&&!ancestor.open){
            const summary=[...ancestor.children].find(child=>child.tagName==='SUMMARY')
            if(!summary?.contains(element)) return false
          }
          ancestor=ancestor.parentElement
        }
        const box=element.getBoundingClientRect()
        return box.width>0&&box.height>0&&box.left<innerWidth&&box.right>0&&box.top<innerHeight&&box.bottom>0
      }).length
    })
    expect(visibleControls,'mobile Migration controls above the fold').toBeLessThanOrEqual(20)

    await controls.click()
    await expect(page.getByRole('button',{name:'Zoom in',exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'Reset view',exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'Layers',exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Layers',exact:true}).click()
    const layers=page.getByRole('dialog',{name:'Layers'})
    await expect(layers).toBeVisible()
    await expect(layers.getByRole('radiogroup',{name:'Map projection'})).toBeVisible()
    await expect(layers.getByLabel('Homo sapiens corridors (schematic)')).toBeVisible()
    await expect(controls).toHaveAttribute('aria-expanded','false')
    await expect(controls).toBeFocused()
    await layers.getByRole('button',{name:'Close Layers'}).click()

    await controls.click()
    await page.getByRole('button',{name:'Sites list',exact:true}).click()
    const sites=page.getByRole('dialog',{name:/Sites on the map/})
    await expect(sites).toBeVisible()
    await expect(controls).toHaveAttribute('aria-expanded','false')
    await expect(controls).toBeFocused()
    await sites.getByRole('button',{name:/Close Sites on the map/}).click()

    await controls.click()
    await page.getByRole('button',{name:'About this map',exact:true}).click()
    const about=page.getByRole('dialog',{name:'About this map'})
    await expect(about).toBeVisible()
    await expect(controls).toHaveAttribute('aria-expanded','false')
    await expect(controls).toBeFocused()
    await expect(about.getByText('Coastlines are present-day.')).toBeVisible()
  })

})

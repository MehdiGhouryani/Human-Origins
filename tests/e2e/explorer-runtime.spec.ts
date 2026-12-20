import {expect,test} from '@playwright/test'

for(const mode of ['compare','migration']){
  test(`global playback stops on entering ${mode}`,async({page})=>{
    await page.goto('/?mode=timeline&time=30',{waitUntil:'networkidle'})
    await page.getByRole('button',{name:'Play time',exact:true}).click()
    const time=()=>new URL(page.url()).searchParams.get('time')
    await expect.poll(time).not.toBe('30')
    await page.locator('#mode-tab-'+mode).click()
    await expect(page).toHaveURL(new RegExp('mode='+mode))
    const paused=time()
    // Observe more than two URL update intervals.
    await page.waitForTimeout(750)
    expect(time()).toBe(paused)
    await page.locator('#mode-tab-timeline').click()
    await expect(page.getByRole('button',{name:'Play time',exact:true})).toBeVisible()
  })
}

for(const width of [390,768,1440]){
  test(`migration skips the hidden hero at ${width}px and restores it on exit`,async({page})=>{
    await page.setViewportSize({width,height:844})
    const images:string[]=[]
    page.on('request',request=>{
      if(request.url().includes('/assets/hero-')) images.push(request.url())
    })
    await page.goto('/?mode=migration',{waitUntil:'networkidle'})
    await expect(page.locator('.hero')).toBeHidden()
    expect(images).toHaveLength(0)
    await page.locator('#mode-tab-timeline').click()
    await expect(page.locator('.hero')).toBeVisible()
    await expect.poll(()=>images.length).toBe(1)
  })
}

test('Journey defers relationship data until Tree opens',async({page})=>{
  const calls:string[]=[]
  page.on('request',request=>{
    if(request.url().includes('research?scope=relationships')) calls.push(request.url())
  })
  await page.goto('/?journey=1',{waitUntil:'networkidle'})
  await expect(page.locator('.journey-view')).toBeVisible()
  expect(calls).toHaveLength(0)
  await page.locator('#mode-tab-tree').click()
  await expect.poll(()=>calls.length).toBe(1)
})

test('Evidence recovers shared sources after a failed request',async({page})=>{
  let attempts=0
  await page.route('**/api/explorer/research?taxon=neanderthal',route=>{
    attempts++
    return attempts===1?route.fulfill({status:503}):route.continue()
  })
  await page.goto('/?mode=evidence&species=neanderthal')
  const library=page.locator('.evidence-library-view')
  await expect(library.getByText('Sources unavailable.')).toBeVisible()
  await expect(library.locator('.evidence-claim-card').first()).toBeVisible()
  await library.getByRole('button',{name:'Try again'}).click()
  await expect(library.locator('.evidence-claim-sources a').first()).toBeVisible()
  await expect(library.locator('.research-notice')).toHaveCount(0)
  await page.locator('#species-tab-evidence').click()
  await expect(page.locator('.inspector .source-card').first()).toBeVisible()
  expect(attempts).toBe(2)
})

test('saved taxa survive hydration and can be removed after a reload',async({page})=>{
  await page.goto('/',{waitUntil:'networkidle'})
  const bookmark=page.locator('.inspector .bookmark')
  const saved=page.locator('.taxon-chip[data-taxon="neanderthal"] .taxon-chip-saved')
  await bookmark.click()
  await expect(saved).toBeVisible()
  await page.reload({waitUntil:'networkidle'})
  await expect(saved).toBeVisible()
  await expect(bookmark).toHaveAttribute('aria-pressed','true')
  await bookmark.click()
  await expect(saved).toHaveCount(0)
})

test('small mobile thumbnails use bounded image candidates',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  const icons=page.locator('.taxon-chip-thumb img')
  await expect(icons).toHaveCount(18)
  for(const image of await icons.all()){
    await expect(image).toHaveAttribute('srcset',/ 1x, .* 2x$/)
  }
})

test('mobile home defers the italic face until a view needs it',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  const italic:string[]=[]
  page.on('request',request=>{
    if(request.resourceType()==='font'&&request.url().includes('400_italic')) italic.push(request.url())
  })
  await page.goto('/',{waitUntil:'networkidle'})
  await page.evaluate(()=>document.fonts.ready.then(()=>true))
  expect(italic).toHaveLength(0)
  await page.setViewportSize({width:1440,height:900})
  await expect(page.locator('.hero .tagline')).toBeVisible()
  await expect.poll(()=>italic.length).toBe(1)
})

test('scrubbing pauses playback and keeps all timeline markers aligned',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('/?mode=timeline&time=20',{waitUntil:'networkidle'})
  const slider=page.getByRole('slider',{name:'Time travel'})
  await page.getByRole('button',{name:'Play time',exact:true}).click()
  await expect(slider).not.toHaveValue('20')
  await slider.fill('66')
  await expect(page.getByRole('button',{name:'Play time',exact:true})).toBeVisible()
  await expect(page.locator('.timeline-view h3 em')).toHaveText('500 ka ago')
  await expect.poll(()=>new URL(page.url()).searchParams.get('time')).toBe('66')
  for(const value of [0,40,100]){
    await slider.fill(String(value))
    const markers=page.locator('.timeline-scale i,.timeline-rows em')
    const positions=await markers.evaluateAll(items=>items.map(item=>{
      const track=item.parentElement!.getBoundingClientRect()
      return Math.round(100*(item.getBoundingClientRect().left-track.left)/track.width)
    }))
    expect(positions.length).toBeGreaterThan(1)
    expect([...new Set(positions)]).toEqual([value])
  }
  await expect(page.locator('.timeline-rows button.active').first()).toHaveAccessibleName(/alive at the selected time/)
})

test('hiding the page stops the global clock until explicitly restarted',async({page})=>{
  await page.goto('/?mode=timeline&time=20',{waitUntil:'networkidle'})
  const play=page.getByRole('button',{name:'Play time',exact:true})
  await play.click()
  await expect(page.getByRole('slider',{name:'Time travel'})).not.toHaveValue('20')
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(play).toBeVisible()
  await page.evaluate(()=>{
    Reflect.deleteProperty(document,'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(play).toBeVisible()
})

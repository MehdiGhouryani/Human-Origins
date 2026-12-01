import {expect,test,type Page} from '@playwright/test'

const WIDTHS=[320,360,390,768,1024] as const
const PAGES=['/','/?mode=timeline','/?mode=migration','/?mode=evidence','/?journey=1','/species','/species/neanderthal'] as const

async function blockRemote(page:Page){await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/,route=>route.abort())}

test.describe('responsive layout contract',()=>{
  test.skip(({browserName})=>browserName!=='chromium')
  for(const width of WIDTHS) for(const path of PAGES){
    test(`${path} @${width}px: no horizontal overflow, text ≥ 11px`,async({page})=>{
      await blockRemote(page)
      await page.setViewportSize({width,height:820})
      await page.goto(path,{waitUntil:'networkidle'})
      const result=await page.evaluate(()=>{
        const de=document.documentElement
        const tiny:string[]=[]
        for(const el of document.querySelectorAll<HTMLElement>('body *')){
          if(el instanceof SVGElement||el.closest('svg,.sr-only,.media-image-fallback')) continue
          if(![...el.childNodes].some(n=>n.nodeType===3&&n.textContent?.trim())) continue
          const cs=getComputedStyle(el),box=el.getBoundingClientRect()
          if(cs.display==='none'||cs.visibility==='hidden'||!box.width) continue
          if(parseFloat(cs.fontSize)<11) tiny.push(`${el.tagName}.${el.className} (${cs.fontSize})`)
        }
        return {overflow:de.scrollWidth-de.clientWidth,tiny:[...new Set(tiny)]}
      })
      expect(result.overflow,'horizontal page overflow (px)').toBeLessThanOrEqual(0)
      if(width<=820) expect(result.tiny,'text below the 11px legibility floor').toEqual([])
    })
  }

  test('only the tree uses a bounded inner scroll panel on phones',async({page})=>{
    await page.setViewportSize({width:390,height:820})
    for(const path of ['/?mode=timeline','/?mode=evidence','/?mode=migration']){
      await page.goto(path)
      const shell=page.locator('.tree-shell')
      await expect(shell).toHaveClass(/is-panel/)
      const trapped=await shell.evaluate(el=>el.scrollHeight>el.clientHeight+2&&getComputedStyle(el).overflowY!=='visible')
      expect(trapped,`${path} content trapped in a nested scroll box`).toBe(false)
    }
  })

  test('Evidence mode expands in normal page flow on a small phone',async({page})=>{
    // This is a 320px small-phone contract; run once in the phone project, not redundantly in every device project.
    if(test.info().project.name!=='phone') test.skip()
    await page.setViewportSize({width:320,height:568})
    await page.goto('/?mode=evidence',{waitUntil:'networkidle'})
    const shell=page.locator('.tree-shell.is-evidence')
    await expect(shell).toBeVisible()
    await expect(page.locator('.model-note')).toHaveCount(0)
    const layout=await page.evaluate(()=>{
      const shell=document.querySelector<HTMLElement>('.tree-shell.is-evidence')!
      const lastCards=shell.querySelectorAll<HTMLElement>('.evidence-claim-card')
      const integrity=shell.querySelector<HTMLElement>('.evidence-integrity')!
      const timebar=document.querySelector<HTMLElement>('.timebar')!
      const bottom=(element:HTMLElement)=>element.getBoundingClientRect().bottom+window.scrollY
      return {
        overflow:getComputedStyle(shell).overflowY,
        maxHeight:getComputedStyle(shell).maxHeight,
        height:getComputedStyle(shell).height,
        cardCount:lastCards.length,
        shellBottom:bottom(shell),
        lastCardBottom:bottom(lastCards[lastCards.length-1]),
        integrityBottom:bottom(integrity),
        timebarTop:timebar.getBoundingClientRect().top+window.scrollY,
      }
    })
    expect(layout.cardCount).toBeGreaterThan(0)
    expect(layout.overflow).toBe('visible')
    expect(layout.maxHeight).toBe('none')
    expect(layout.height).not.toBe('880px')
    expect(layout.shellBottom).toBeGreaterThanOrEqual(layout.lastCardBottom)
    expect(layout.shellBottom).toBeGreaterThanOrEqual(layout.integrityBottom)
    expect(layout.timebarTop).toBeGreaterThanOrEqual(layout.integrityBottom)
  })

  test('mobile menu: focus moves in, Tab is trapped, Escape closes and restores focus',async({page})=>{
    await page.setViewportSize({width:390,height:820})
    await page.goto('/')
    const toggle=page.getByRole('button',{name:'Open navigation'})
    await toggle.click()
    const menu=page.locator('#mobile-navigation')
    await expect(menu).toBeVisible()
    await expect(menu.locator('a:focus')).toHaveCount(1)
    for(let i=0;i<10;i++) await page.keyboard.press('Tab')
    expect(await page.evaluate(()=>Boolean(document.activeElement?.closest('#mobile-navigation,.mobile-menu-toggle')))).toBe(true)
    const outline=await menu.locator('a:focus').evaluate(el=>getComputedStyle(el).outlineStyle).catch(()=> 'none')
    expect(outline).not.toBe('none')
    await page.keyboard.press('Escape')
    // The menu is a native disclosure: its markup stays in the DOM and closes through the [open] attribute.
    await expect(menu).toBeHidden()
    await expect(page.getByRole('button',{name:'Open navigation'})).toBeFocused()
    await toggle.click(); await page.mouse.click(200,700)
    await expect(menu).toBeHidden()
  })

  test('primary touch targets are at least 44px',async({page})=>{
    await page.setViewportSize({width:390,height:820})
    await page.goto('/')
    const small=await page.$$eval('.mode-tabs button,.mobile-menu-toggle,.timebar .play,.timebar .world,.inspector .tabs [role=tab],.atlas-graph-zoom button,.cta',els=>els.filter(el=>{const r=el.getBoundingClientRect();return r.width&&(r.height<44||r.width<44)}).map(el=>el.textContent||el.getAttribute('aria-label')))
    expect(small).toEqual([])
  })
})

import {expect,test} from '@playwright/test'

test.describe('Evidence source progressive disclosure',()=>{
  test('shows two sources first and keeps every remaining source available',async({page})=>{
    if(test.info().project.name!=='phone') test.skip()
    await page.setViewportSize({width:390,height:844})
    await page.goto('/?mode=evidence&species=neanderthal',{waitUntil:'networkidle'})

    const claim=page.locator('.evidence-claim-card').filter({
      hasText:'Neanderthal 1 from Feldhofer was discovered in 1856',
    })
    await expect(claim).toBeVisible()
    const sources=claim.locator('.evidence-claim-sources')
    await expect(sources.locator(':scope > a')).toHaveCount(1)

    const more=sources.locator('details.evidence-more-sources')
    await expect(more).toHaveCount(1)
    await expect(more.locator('summary')).toHaveText('More sources (2)')
    const additionalSources=more.locator('a')
    await expect(additionalSources).toHaveCount(2)
    await expect(additionalSources.first()).toBeHidden()

    await more.locator('summary').click()
    await expect(additionalSources.first()).toBeVisible()
    await expect(additionalSources.first()).toHaveAttribute('target','_blank')
    await expect(additionalSources.first()).toHaveAttribute('rel','noreferrer')
  })
  test('Evidence keeps the primary time slider and discloses secondary time landmarks',async({page})=>{
    if(test.info().project.name!=='desktop') test.skip()
    await page.setViewportSize({width:1440,height:900})
    await page.goto('/?mode=evidence',{waitUntil:'networkidle'})

    await expect(page.getByRole('slider',{name:'Time travel'})).toBeVisible()
    const landmarks=page.locator('.evidence-time-landmarks')
    await expect(landmarks).toBeVisible()
    await expect(landmarks.locator(':scope > summary')).toHaveText('Time landmarks')
    const jumps=landmarks.locator('.time-milestone')
    await expect(jumps).not.toHaveCount(0)
    await expect(jumps.first()).toBeHidden()

    const visibleControls=await page.evaluate(()=>{
      const selector='button,a[href],input,select,textarea,summary,[role=tab],[role=button]'
      return [...document.querySelectorAll<HTMLElement>(selector)].filter(element=>{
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
    expect(visibleControls,'Evidence controls above the fold').toBeLessThanOrEqual(25)

    await landmarks.locator('summary').click()
    await expect(jumps.first()).toBeVisible()
  })

})

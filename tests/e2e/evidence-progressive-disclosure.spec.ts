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
    await expect(sources.locator(':scope > a')).toHaveCount(2)

    const more=sources.locator('details.evidence-more-sources')
    await expect(more).toHaveCount(1)
    await expect(more.locator('summary')).toHaveText('More sources (1)')
    const additionalSource=more.locator('a')
    await expect(additionalSource).toHaveCount(1)
    await expect(additionalSource).toBeHidden()

    await more.locator('summary').click()
    await expect(additionalSource).toBeVisible()
    await expect(additionalSource).toHaveAttribute('target','_blank')
    await expect(additionalSource).toHaveAttribute('rel','noreferrer')
  })
})

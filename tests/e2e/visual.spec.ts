import {expect,test} from '@playwright/test'

// Candidate coverage for the nine primary product surfaces across all four Chromium viewports.
// The candidate workflow generates fresh PNGs as an artifact; it does not commit snapshots or enable a release gate.
const SHOTS=[
  ['about','/about'],
  ['compare-route','/compare?cmp=sapiens,neanderthal'],
  ['home-compare','/?mode=compare&cmp=sapiens,neanderthal,erectus'],
  ['home-evidence','/?mode=evidence'],
  ['home-journey','/?journey=1'],
  ['home-migration','/?mode=migration'],
  ['home-profile-sapiens','/?species=sapiens'],
  ['home-timeline','/?mode=timeline'],
  ['home-tree','/?mode=tree'],
] as const

for(const [name,path] of SHOTS){
  test(`visual: ${name}`,async({page})=>{
    await page.route(/^https?:\\/\\/(?!127\\.0\\.0\\.1|localhost)/,route=>route.abort())
    await page.goto(path,{waitUntil:'networkidle'})
    await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'})
    await page.waitForTimeout(400)
    await expect(page).toHaveScreenshot(`${name}.png`,{fullPage:true})
  })
}

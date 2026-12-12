import {expect,test} from '@playwright/test'

test('species dossier renders a source-backed page',async({page})=>{
  await page.goto('/species/neanderthal')
  await expect(page.getByRole('heading',{level:1,name:'Homo neanderthalensis'})).toBeVisible()
  // An authored page shows the At a glance table; “Key facts” is the fallback for taxa without an authored page.
  await expect(page.getByRole('heading',{name:'At a glance'})).toBeVisible()
  await expect(page.getByRole('heading',{name:/Place in the tree/})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Record completeness'})).toBeVisible()
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1)
})

test('Neanderthal evidence and specimen views retain their scoped records',async({page})=>{
  await page.goto('/species/neanderthal')
  const evidence=page.locator('.evidence-graph')
  await expect(evidence).toHaveAttribute('aria-label','Evidence graph for Homo neanderthalensis')
  await expect(evidence.locator('.graph-record').first()).toHaveCount(1)
  const specimens=page.locator('.specimen-gallery')
  await expect(specimens).toHaveAttribute('aria-label','Specimen records for Homo neanderthalensis')
  await expect(specimens.locator('.specimen-list button').first()).toHaveCount(1)
})

test('the Inspector call to action opens the species page',async({page})=>{
  await page.goto('/?species=sapiens&mode=tree')
  await page.getByRole('link',{name:/Explore full species profile/}).click()
  await expect(page).toHaveURL(/\/species\/sapiens$/)
  await expect(page.getByRole('heading',{level:1,name:'Homo sapiens'})).toBeVisible()
})

test('unknown species ids return the 404 surface',async({page})=>{
  const response=await page.goto('/species/not-a-real-taxon')
  expect(response?.status()).toBe(404)
})

test('species index lists every taxon',async({page})=>{
  await page.goto('/species')
  await expect(page.getByRole('heading',{level:1,name:'Species of the atlas'})).toBeVisible()
  // One entry per taxon in the catalogue (18). The session cookie is Secure in production, so admin tests use localhost.
  await expect(page.locator('.species-index-group li')).toHaveCount(18)
})

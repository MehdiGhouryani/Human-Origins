import {expect,test} from '@playwright/test'

/**
 * Media delivery smoke test.
 *
 * This runs against the local production build in CI; it does not need a public domain.
 * It checks browser decoding, not just whether an asset path exists in Git.
 */
test('tree icons and all species thumbnails decode in the browser',async({page})=>{
  test.setTimeout(120_000)
  const failedImages:string[]=[]
  page.on('response',response=>{
    if(response.request().resourceType()==='image'&&response.status()>=400){
      failedImages.push(`${response.status()} ${response.url()}`)
    }
  })

  await page.goto('/')
  const tree=page.locator('.atlas-graph-canvas:visible')
  await expect(tree).toBeVisible()
  const treeImages=tree.locator('image')
  await expect(treeImages).toHaveCount(11)

  const treeSources=await treeImages.evaluateAll(elements=>elements.map(element=>
    element.getAttribute('href')??element.getAttributeNS('http://www.w3.org/1999/xlink','href')??'',
  ))
  expect(treeSources.every(Boolean),'every graph avatar has a media URL').toBe(true)

  for(const src of treeSources){
    const decoded=await page.evaluate(async source=>{
      const image=new Image()
      image.src=source
      try{
        await image.decode()
        return {width:image.naturalWidth,height:image.naturalHeight}
      }catch{
        return {width:0,height:0}
      }
    },src)
    expect(decoded.width,`tree image failed to decode: ${src}`).toBeGreaterThan(0)
    expect(decoded.height,`tree image has no height: ${src}`).toBeGreaterThan(0)
    expect(Math.abs(decoded.width-decoded.height),`tree icon is not square: ${src}`).toBeLessThanOrEqual(2)
  }

  await page.goto('/species')
  const thumbnails=page.locator('img.species-thumb-image')
  await expect(thumbnails).toHaveCount(18)
  for(const thumbnail of await thumbnails.all()){
    await thumbnail.scrollIntoViewIfNeeded()
    await expect.poll(()=>thumbnail.evaluate(element=>{const image=element as HTMLImageElement;return image.complete&&image.naturalWidth>0})).toBe(true)
    const details=await thumbnail.evaluate(element=>{const image=element as HTMLImageElement;return {alt:image.alt,width:image.naturalWidth,height:image.naturalHeight}})
    expect(details.alt,'species thumbnail is decorative because the linked species name is adjacent').toBe('')
    expect(details.width,'species thumbnail has no decoded width').toBeGreaterThan(0)
    expect(details.height,'species thumbnail has no decoded height').toBeGreaterThan(0)
  }

  expect(failedImages,'image requests returned HTTP errors').toEqual([])
})

test('every species dossier portrait decodes in the browser',async({page})=>{
  test.setTimeout(120_000)
  const failedImages:string[]=[]
  page.on('response',response=>{
    if(response.request().resourceType()==='image'&&response.status()>=400){
      failedImages.push(`${response.status()} ${response.url()}`)
    }
  })

  await page.goto('/species')
  const links=page.locator('.species-index-group a[href^="/species/"]')
  await expect(links).toHaveCount(18)
  const ids=await links.evaluateAll(elements=>elements.map(element=>
    (element.getAttribute('href')??'').split('/').filter(Boolean).at(-1)??'',
  ))
  expect(ids.every(Boolean),'all species index links have an id').toBe(true)

  for(const id of ids){
    await page.goto(`/species/${encodeURIComponent(id)}`,{waitUntil:'domcontentloaded'})
    const portrait=page.locator('img.dossier-portrait-image')
    await expect(portrait, `${id} dossier portrait should be present`).toBeVisible()
    await expect.poll(()=>portrait.evaluate(element=>{const image=element as HTMLImageElement;return image.complete&&image.naturalWidth>0}),{message:`${id} portrait should decode`}).toBe(true)
    const details=await portrait.evaluate(element=>{const image=element as HTMLImageElement;return {alt:image.alt,width:image.naturalWidth,height:image.naturalHeight}})
    expect(details.alt.trim().length,`${id} portrait needs accessible alternative text`).toBeGreaterThan(0)
    expect(details.width,`${id} portrait has no decoded width`).toBeGreaterThan(0)
    expect(details.height,`${id} portrait has no decoded height`).toBeGreaterThan(0)
    expect(details.width/details.height,`${id} portrait aspect ratio should remain portrait`).toBeGreaterThan(0.72)
    expect(details.width/details.height,`${id} portrait aspect ratio should remain portrait`).toBeLessThan(0.88)
  }

  expect(failedImages,'image requests returned HTTP errors').toEqual([])
})

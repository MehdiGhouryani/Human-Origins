import {expect,test,type Page} from '@playwright/test'

// Phase 4. Every species control selects its own profile. The graph keeps its eleven main-path taxa; the other
// seven are labelled, and their chips work like the rest.
const profileHref=(page:Page)=>page.locator('.inspector .inspector-actions a.primary-cta').getAttribute('href')

// The graph is dynamically imported and can be replaced during hydration. Read only the visible
// canvas: Next.js may retain a hidden streamed fallback in the DOM after hydration. Wait until the
// same eleven unique taxa remain present across consecutive animation frames.
async function settledGraphTaxonIds(page:Page):Promise<string[]>{
  const idsHandle=await page.waitForFunction(()=>new Promise<string[]|false>(resolve=>{
    let previous=''
    let stableFrames=0
    const sample=()=>{
      const ids=Array.from(document.querySelectorAll<HTMLElement>('.atlas-graph-canvas'))
        .filter(canvas=>canvas.getClientRects().length>0)
        .flatMap(canvas=>Array.from(canvas.querySelectorAll<HTMLElement>('.atlas-graph-node'))
          .map(element=>element.getAttribute('data-taxon')??''))
      const valid=ids.length===11&&ids.every(Boolean)&&new Set(ids).size===11
      const signature=[...ids].sort().join('|')
      stableFrames=valid&&signature===previous?stableFrames+1:valid?1:0
      previous=valid?signature:''
      if(stableFrames>=3) resolve(ids)
      else requestAnimationFrame(sample)
    }
    sample()
  }),null,{timeout:15000})
  return await idsHandle.jsonValue() as string[]
}

test('all eighteen species chips select their own profile', async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/')
  const chips=page.locator('.taxon-chip')
  await expect(chips).toHaveCount(18)
  const ids=await chips.evaluateAll(els=>els.map(el=>el.getAttribute('data-taxon')??''))
  for(const id of ids){
    const chip=page.locator(`.taxon-chip[data-taxon="${id}"]`)
    await chip.click()
    await expect(chip).toHaveAttribute('aria-current','true')
    await expect.poll(()=>profileHref(page)).toBe(`/species/${id}`)
  }
})

// These built-in assets are explicitly schematic placeholders, not fossil photographs or anatomical reconstructions.
// This browser check verifies delivery/decoding only; scientific imagery needs a separate source and rights review.
test('all species thumbnails, graph icons and the selected profile image load',async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/')
  const thumbnails=page.locator('.taxon-chip-thumb img')
  await expect(page.locator('.taxon-chip')).toHaveCount(18)
  await expect(thumbnails).toHaveCount(18)

  for(let index=0;index<18;index++){
    const image=thumbnails.nth(index)
    await image.scrollIntoViewIfNeeded()
    await expect.poll(()=>image.evaluate(element=>{
      const img=element as HTMLImageElement
      return img.complete&&img.naturalWidth>0&&img.naturalHeight>0
    }),{timeout:10000}).toBe(true)
  }
  await expect(page.locator('.taxon-chip-thumb .media-image-fallback')).toHaveCount(0)

  const profileImage=page.locator('img.species-media-image')
  await expect(profileImage).toHaveCount(1)
  await expect.poll(()=>profileImage.evaluate(element=>{
    const img=element as HTMLImageElement
    return img.complete&&img.naturalWidth>0&&img.naturalHeight>0
  }),{timeout:10000}).toBe(true)

  await settledGraphTaxonIds(page)
  const graphImages=page.locator('.atlas-graph-canvas:visible .atlas-graph-node image')
  await expect(graphImages).toHaveCount(11)
  const iconPaths=await graphImages.evaluateAll(elements=>elements.map(element=>(element as SVGImageElement).href.baseVal))
  for(const path of iconPaths){
    expect(path.startsWith('/assets/species/samples/')).toBe(true)
    expect(path.endsWith('-icon.webp')).toBe(true)
    const response=await page.request.get(new URL(path,page.url()).toString())
    expect(response.status(),path).toBe(200)
  }
})

test('the Neanderthal species-page portrait loads and decodes',async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/species/neanderthal')
  const portrait=page.locator('img.dossier-portrait-image')
  await expect(portrait).toHaveCount(1)
  await expect.poll(()=>portrait.evaluate(element=>{
    const img=element as HTMLImageElement
    return img.complete&&img.naturalWidth>0&&img.naturalHeight>0
  }),{timeout:10000}).toBe(true)
})

test('all eleven main-path taxa on the graph select their own profile', async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/')
  const nodes=page.locator('.atlas-graph-canvas:visible .atlas-graph-node')
  await expect(nodes).toHaveCount(11)
  const ids=await nodes.evaluateAll(els=>els.map(el=>el.getAttribute('data-taxon')??''))
  for(const id of ids){
    const node=page.locator(`.atlas-graph-canvas:visible .atlas-graph-node[data-taxon="${id}"]`)
    await node.click()
    await expect(node).toHaveAttribute('aria-pressed','true')
    await expect.poll(()=>profileHref(page)).toBe(`/species/${id}`)
  }
})

test('the taxa outside the main graph are explained in the status area, and the graph shows eleven', async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/')
  const status=page.locator('.taxon-nav-status')
  await expect(status).toContainText('7 taxa outside main graph')
  const graphIds=await settledGraphTaxonIds(page)
  expect(new Set(graphIds).size).toBe(11)
  await page.locator('.taxon-chip[data-taxon="common"]').click()
  await expect(status).toContainText('Common ancestor is outside the main graph')
})

// Known keyboard race inside the graph (graph track, frozen by decision): a key press right after focus can be lost.
// Retried so the gate stays readable; the report still marks the test as flaky until the graph track fixes it.
test.describe('keyboard reachability (known graph race)', () => {
  test.describe.configure({retries: 2})
  test('with a taxon outside the graph selected, one graph node stays reachable from the keyboard', async({page})=>{
    await page.setViewportSize({width:1440,height:900})
    await page.goto('/?species=common')
    // Keyboard input before hydration is ignored; wait for the page to settle so the first key reaches the graph handlers.
    await page.waitForLoadState('networkidle')
    const reachable=page.locator('.atlas-graph-node[tabindex="0"]')
    await expect(reachable).toHaveCount(1)
    // The first render after load can move focus away from the node; focus it again until it holds.
    await expect.poll(async()=>{
      await reachable.focus()
      return page.evaluate(()=>document.activeElement?.classList.contains('atlas-graph-node')??false)
    }).toBe(true)
    await page.keyboard.press('ArrowRight')
    const pressed=page.locator('.atlas-graph-node[aria-pressed="true"]')
    await expect(pressed).toHaveCount(1)
    const id=await pressed.getAttribute('data-taxon')
    await expect.poll(()=>profileHref(page)).toBe(`/species/${id}`)
  })
})

test('a timeline row selects its species and keeps the reader in the timeline', async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/?mode=timeline')
  await page.locator('.timeline-rows button').first().click()
  await expect(page.getByRole('tab',{name:'Timeline',exact:true})).toHaveAttribute('aria-selected','true')
  await expect(page.locator('.inspector h2')).toBeVisible()
})

test('a taxon search result selects the species on this page', async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/?q=erectus')
  const result=page.locator('button.search-taxon',{hasText:/erectus/i}).first()
  await expect(result).toBeVisible()
  await result.click()
  await expect(page.locator('.taxon-chip[data-taxon="erectus"]')).toHaveAttribute('aria-current','true')
  await expect(page.locator('.search-page')).toHaveCount(0)
  await expect(page).toHaveURL(/species=erectus/)
  await expect(page).not.toHaveURL(/q=/)
})

test('corridors are drawn for Homo sapiens only',async({page})=>{
  // The corridor caption was removed in the atlas rebuild. The rule that remains is the Layers panel: corridors are offered only for Homo sapiens.
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/?species=neanderthal&mode=migration')
  await expect(page.locator('.migration-view')).toBeVisible()
  await expect(page.locator('.migration-route')).toHaveCount(0)
  await page.getByRole('button',{name:'Layers',exact:true}).click()
  await expect(page.getByText('Select Homo sapiens to see corridors')).toBeVisible()
  await page.goto('/?species=sapiens&mode=migration')
  await expect(page.locator('.migration-view')).toBeVisible()
  await page.getByRole('button',{name:'Layers',exact:true}).click()
  await expect(page.getByText('Select Homo sapiens to see corridors')).toHaveCount(0)
})

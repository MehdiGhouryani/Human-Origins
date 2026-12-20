import {expect,test} from '@playwright/test'

type ResultGroup={kind:string;label:string;items:{id:string;title:string;href:string;external:boolean}[]}

test('server search still finds deferred sites, specimens, sources and publications',async({request})=>{
  const response=await request.get('/api/search?q=Dmanisi')
  expect(response.status()).toBe(200)
  const data=await response.json() as {query:string;total:number;groups:ResultGroup[]}
  expect(data.query).toBe('Dmanisi')
  const itemsFor=(kind:string)=>data.groups.find(group=>group.kind===kind)?.items??[]
  expect(itemsFor('site').some(item=>item.title==='Dmanisi')).toBe(true)
  expect(itemsFor('specimen').some(item=>item.title==='D2282')).toBe(true)
  expect(itemsFor('source').some(item=>item.title==='D2282')).toBe(true)
  expect(itemsFor('publication').some(item=>item.title.includes('Dmanisi hominid-bearing levels'))).toBe(true)
})

test('home fetches a taxon research projection only when the Evidence profile tab opens',async({page})=>{
  await page.setViewportSize({width:1440,height:900})
  const requests:string[]=[]
  page.on('request',request=>{
    if(request.url().includes('/api/explorer/research?taxon=')) requests.push(request.url())
  })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expect(requests).toHaveLength(0)

  const evidenceResponsePromise=page.waitForResponse(response=>response.url().includes('/api/explorer/research?taxon=neanderthal'))
  await page.getByRole('tab',{name:'Evidence',exact:true}).click()
  const evidenceResponse=await evidenceResponsePromise
  expect(evidenceResponse.status()).toBe(200)
  await expect.poll(()=>requests.length).toBe(1)
  await expect(page.locator('.source-intel-list .source-intel-card').first()).toBeVisible()
})

test('the query view renders the server-side search projection from the URL',async({page})=>{
  await page.goto('/?q=Dmanisi')
  await expect(page.getByRole('heading',{name:/results for “Dmanisi”/i})).toBeVisible()
  const groups=page.locator('.search-page-group')
  await expect(groups.filter({has:page.getByRole('heading',{name:'Sites'})}).getByText('Dmanisi')).toBeVisible()
  await expect(groups.filter({has:page.getByRole('heading',{name:'Specimens'})}).getByText('D2282')).toBeVisible()
  await expect(groups.filter({has:page.getByRole('heading',{name:'Sources'})}).getByText('D2282')).toBeVisible()
})
test('query navigation aborts an in-flight search for the previous URL',async({page})=>{
  let requestStarted=()=>{}
  let releaseResponse=()=>{}
  const started=new Promise<void>(resolve=>{requestStarted=resolve})
  const responseGate=new Promise<void>(resolve=>{releaseResponse=resolve})
  let previousRequestAborted=false

  page.on('requestfailed',request=>{
    if(request.url().includes('/api/search?q=Dmanisi')) previousRequestAborted=true
  })
  await page.route('**/api/search?q=Dmanisi',async route=>{
    requestStarted()
    await responseGate
    await route.continue().catch(()=>undefined)
  })

  await page.goto('/?q=Dmanisi')
  await started
  await page.evaluate(()=>window.history.pushState(null,'','/?q=Olduvai'))
  await expect(page.getByRole('heading',{name:/results for “Olduvai”/i})).toBeVisible()
  await expect(page.getByRole('heading',{name:/results for “Dmanisi”/i})).toHaveCount(0)
  await expect.poll(()=>previousRequestAborted).toBe(true)

  releaseResponse()
})

test('a closed search box follows the URL without fetching duplicate suggestions',async({page})=>{
  const requests:string[]=[]
  page.on('request',request=>{
    const url=new URL(request.url())
    if(url.pathname==='/api/search') requests.push(url.searchParams.get('q')??'')
  })
  await page.goto('/?q=Dmanisi',{waitUntil:'networkidle'})
  const search=page.getByRole('combobox')
  await expect(search).toHaveValue('Dmanisi')
  await expect(page.locator('#search-page-title')).toContainText('Dmanisi')
  expect(requests).toEqual(['Dmanisi'])
  await page.evaluate(()=>window.history.pushState(null,'','/?q=Olduvai'))
  await expect(search).toHaveValue('Olduvai')
  await expect(page.locator('#search-page-title')).toContainText('Olduvai')
  await page.locator('.search-clear').click()
  await expect(search).toHaveValue('')
  expect(requests).toEqual(['Dmanisi','Olduvai'])
  await search.fill('Dmanisi')
  await expect(page.getByRole('option').first()).toBeVisible()
  await search.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.locator('.global-search [role=status]')).toBeEmpty()
})

test('header search retries in place and closes when keyboard focus leaves',async({page})=>{
  let calls=0
  await page.route('**/api/search?q=Dmanisi',route=>++calls===1?route.fulfill({status:503}):route.continue())
  await page.goto('/')
  const input=page.locator('.global-search input[type=search]')
  await input.fill('Dmanisi')
  await expect(page.locator('.global-search [role=alert]')).toBeVisible()
  await input.press('Enter')
  const first=page.getByRole('option').first()
  await expect(first).toBeVisible()
  expect(calls).toBe(2)
  await expect(page).toHaveURL(/\/$/)
  await first.focus()
  await page.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await expect(first).toHaveCount(0)
  await input.press('ArrowDown')
  await expect(first).toBeVisible()
  await input.press('Shift+Tab')
  await expect(first).toHaveCount(0)
})

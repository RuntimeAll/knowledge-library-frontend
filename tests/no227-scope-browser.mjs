import assert from 'node:assert/strict'
export async function checkScope(page,site,screen) {
  const route = '**/dev-api/knowledge/material/901227/versions/1**'
  const calls = []
  let old = false, missing = true, invalidAsset = true
  const assetRoute = '**/dev-api/knowledge/asset/701227**'
  const versions = []
  await page.route(assetRoute, async req => {
    const path = new URL(req.request().url()).pathname
    if (path.endsWith('/content')) {
      return req.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')})
    }
    await req.fulfill({json:{code:200,data:{assetId:'701227',status:invalidAsset?'MISSING':'READY',originalName:'demo.png',contentType:'image/png'}}})
  })
  const paper = { schemaVersion:'kb-composition/v2', type:'EXAM', compositionId:'901227', structureVersion:1,
    title:'测试卷 · 仅联验', nodes:[{nodeId:'1',parentId:null}],slots:[
      {slotId:'b',questionId:'100',seq:2,nodeId:'1'}, {slotId:'a',questionId:'100',seq:1,nodeId:'1'}] }
  await page.route(route, async intercepted => {
    const request = intercepted.request()
    const {pathname,searchParams:params} = new URL(request.url())
    calls.push([request.method(),pathname,params.get('slotId'),params.get('partKey')])
    let data = paper
    if(pathname.endsWith('/question-scope')){
      versions.push(Object.fromEntries(params))
      const slotId=params.get('slotId'),partKey=params.get('partKey')
      const ok=!old && (!partKey || ['P1','P2'].includes(partKey))
      const full='<p>共用材料</p><p>问一</p><p>问二</p>'
      data={compositionId:'901227',structureVersion:1,slotId,number:slotId==='a'?1:2,questionId:'100',
        partKey,partKeys:['P1','P2'],rowVersion:'3',contentRevisionId:'9001',contentHash:'a'.repeat(64),
        scope:ok?(partKey?'CURRENT_PART':'CURRENT_QUESTION'):'POSITION_ONLY',eligible:ok,usable:ok,
        missing:ok?[]:['CONTENT_REVISION_CHANGED'],stemHtml:partKey?'<p>共用材料</p>':full,
        partHtml:partKey?(partKey==='P2'?'<p>问二</p>':'<p>问一</p>'):null}
    } else if(pathname.endsWith('/origin')){
      data={compositionId:'901227',structureVersion:1,positions:[{slotId:'b',number:2,questionId:'100',questionVersion:'3'}],
        originalAssetIds:missing?[]:['701227']}
    }
    await intercepted.fulfill({json:{code:200,data}})
  })
  const root = page.locator('.live-intake:visible')
  const click = name => root.getByRole('button',{name,exact:true}).click()
  const choose = i => root.locator('.slot').nth(i).click()
  const basket = root.locator('.picked')
  const checks = []
  try {
    await page.goto(site+'/knowledge/question')
    await page.locator('.knowledge-page:visible').filter({has:page.locator('.question-views')})
      .getByRole('button',{name:'按题位续做',exact:true}).click()
    await root.getByLabel('原卷编号').fill('901227')
    await root.getByLabel('结构版本').fill('1')
    await click('读取卷版')
    await choose(1)
    await root.getByText('第 2 问',{exact:true}).click()
    await root.locator('.paper iframe').nth(1).contentFrame().getByText('问二').waitFor()
    await root.locator('.paper iframe').first().contentFrame().getByText('共用材料').waitFor()
    assert(!await root.locator('.paper iframe').first().contentFrame().getByText('问一').count())
    checks.push('part and common stem')
    await click('加入本次题单')
    assert.equal(await basket.count(),1)
    assert.equal(await root.getByRole('button',{name:'已在本次题单'}).isDisabled(),true)
    await choose(0)
    await root.getByRole('button',{name:'加入本次题单'}).waitFor()
    assert.equal(await root.locator('.slot').first().getByText(/暂存/).count(),0)
    await basket.getByRole('button').first().click()
    await root.getByRole('button',{name:'已在本次题单'}).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('slot'),'b')
    checks.push('two positions','no duplicate','restore')
    await screen('NO227-scope-contract')
    await click('核对原件')
    await root.getByText(/原件或出处不能唯一/).waitFor()
    await click('重试本项')
    await root.getByText(/原件或出处不能唯一/).waitFor()
    missing=false
    await click('重试本项')
    await root.getByText(/原件或题图读取失败/).first().waitFor()
    assert(await root.getByRole('button',{name:'已在本次题单'}).isDisabled())
    invalidAsset=false
    await click('重试本项')
    await root.locator('.source-files img').first().waitFor()
    await root.getByText('整题',{exact:true}).first().click()
    await root.getByRole('button',{name:'加入本次题单'}).waitFor()
    await root.locator('button:enabled').filter({hasText:'加入本次题单'}).waitFor()
    await root.getByText('第 2 问',{exact:true}).click()
    await root.getByRole('button',{name:'已在本次题单'}).waitFor()
    checks.push('source asset unavailable','source image recovered')
    await click('返回本题')
    await root.getByRole('button',{name:'已在本次题单'}).waitFor()
    await page.reload()
    await root.getByRole('button',{name:'已在本次题单'}).waitFor()
    assert.deepEqual(versions.at(-1),{slotId:'b',questionId:'100',rowVersion:'3',contentRevisionId:'9001',contentHash:'a'.repeat(64),partKey:'P2'})
    assert.equal(await basket.count(),1)
    checks.push('all six fields','missing source','retry only','tab reload')
    old=true
    await basket.getByRole('button').first().click()
    await root.getByText(/题版、使用资格/).waitFor()
    assert.equal(await root.locator('.paper').count(),0)
    await click('移除')
    assert.equal(await basket.count(),0)
    const count=calls.filter(r=>r[1].endsWith('/question-scope')).length
    await page.goto(site+'/knowledge/question?intake=1&paper=901227&edition=1&slot=x')
    await root.getByText(/未找到指定题位/).waitFor()
    assert.equal(calls.filter(r=>r[1].endsWith('/question-scope')).length,count)
    for (const suffix of ['&partKey=P2','&part']) {
      await page.goto(site+'/knowledge/question?intake=1&paper=901227&edition=1&slot=b'+suffix)
      await root.getByText(/题位参数缺失/).waitFor()
    }
    assert.equal(calls.filter(r=>r[1].endsWith('/question-scope')).length,count)
    const saved = await page.context().cookies(site)
    try {
      await page.context().clearCookies({name:'Admin-Token'})
      await page.evaluate(() => globalThis.dispatchEvent(new Event('focus')))
      await root.getByText(/登录身份已变化/).waitFor()
    } finally { await page.context().addCookies(saved) }
    checks.push('invalid query blocked','session changed')
    assert(calls.every(r=>r[0]==='GET'))
    checks.push('stale version','remove','unknown slot','read only')
    return {page:'NO.227 真实组件接口桩',checks}
  } finally { await page.unroute(route); await page.unroute(assetRoute) }
}

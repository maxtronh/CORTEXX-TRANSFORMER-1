from playwright.sync_api import sync_playwright,expect
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',args=['--disable-background-networking'])
    page=browser.new_page(viewport={'width':1440,'height':900})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    # Avoid third-party tile traffic for this automated test; the real basemap was verified separately in Brave.
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:8048/') else r.abort())
    page.goto('http://127.0.0.1:8048/')
    expect(page.locator('nav button')).to_have_count(20)
    ids=page.locator('nav button').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.slug)')
    for slug in ids:
        page.locator('nav button[data-slug="'+slug+'"]').click()
        expect(page.locator('nav button.active')).to_have_attribute('data-slug',slug)
        expect(page.locator('#pipeline .step')).to_have_count(4)
        assert page.locator('#title').inner_text() and page.locator('#limit').inner_text()
        if slug=='04-coastal':
            expect(page.locator('#status')).to_have_text('QUALITY HOLD')
            expect(page.locator('#results table')).to_have_count(0)
        if slug=='08-water':
            expect(page.locator('#results tbody tr')).to_have_count(3)
        if slug=='20-urban-growth':
            expect(page.locator('#results tbody tr')).to_have_count(2)
            assert '2020' in page.locator('#results').inner_text() and '2021' in page.locator('#results').inner_text()
    print('PASS 20 mission modules, 4 explainability stages, coastal advisory and archive row counts')
    page.locator('nav button[data-slug="01-wildfire"]').click()
    page.locator('#terrainBtn').click()
    expect(page.locator('#terrainView canvas')).to_be_visible()
    expect(page.locator('#terrainView')).to_contain_text('TRUE ELEVATION')
    page.locator('#geoBtn').click()
    expect(page.locator('#map')).to_be_visible()
    expect(page.locator('#terrainView')).to_be_hidden()
    print('PASS true DEM and 2D toggle')
    page.locator('#search').fill('water')
    expect(page.locator('nav button')).to_have_count(1)
    page.locator('#search').fill('')
    expect(page.locator('nav button')).to_have_count(20)
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors,errors
    print('PASS search, 390px mobile layout, no page errors')
    browser.close()

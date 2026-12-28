import socket, sys, threading, time, http.client
import uvicorn
from gateway import app, entries, slugs, base
from playwright.sync_api import sync_playwright,expect
sock=socket.socket()
sock.bind(('127.0.0.1',0))
port=sock.getsockname()[1]
server=uvicorn.Server(uvicorn.Config(app,log_level='error'))
threading.Thread(target=server.run,kwargs={'sockets':[sock]},daemon=True).start()
while not server.started:time.sleep(.05)
def check(path,status=200):
    conn=http.client.HTTPConnection('127.0.0.1',port)
    conn.request('GET',path)
    r=conn.getresponse()
    assert r.status==status,(path,r.status)
    conn.close()
for path in ['/','/health','/api/v1/map-coverage','/platform',base]:check(path)
for path in ['/21-unknown','/foo','/../health','/01-wildfire/assets/api.py','/02-agriculture/api/extent','/session.js?x']:check(base+path,404)
check(base+'/%2e%2e/health',400)
for slug in slugs[4:]:
    check(base+'/'+slug+'/assets/handler.mjs',404)
    check(base+'/'+slug+'/api/unknown',404)
    check(base+'/'+slug+'/api/../health',404)
assert all(not r.path.startswith('/api/v1/') for r in app.routes if r.name=='shell')
print('PASS legacy + routing')
with sync_playwright() as pw:
    try:
        browser=pw.chromium.launch(channel='msedge' if sys.platform=='win32' else None,args=['--disable-background-networking'])
    except Exception:
        browser=pw.chromium.launch(args=['--disable-background-networking'])
    p=browser.new_page(service_workers='block')
    p.set_default_timeout(4500)
    origin=f'http://127.0.0.1:{port}'
    errors=[]
    seen=[]
    def intercept(r):
        u=r.request.url
        if not u.startswith(origin+'/'):
            errors.append(u)
            return r.abort()
        seen.append(u[len(origin):])
        r.continue_()
    p.route('**/*',intercept)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('response',lambda r:errors.append(r.status) if r.status>=400 and not (r.status==503 and r.url.endswith('/api/india')) else None)
    p.goto(origin+base)
    expect(p.locator('nav li')).to_have_count(20)
    expect(p.locator('nav li a')).to_have_count(20)
    for i,s in enumerate(slugs):
        seen.clear()
        link=p.locator('nav li a').nth(i)
        link.focus()
        link.press('Enter')
        p.wait_for_url(origin+base+'/'+s)
        if i==1:p.locator('#load').click()
        try:
            if i==4:
                rows=p.locator('#rows tr')
                cols=p.locator('#columns rect')
                expect(rows).to_have_count(63)
                expect(cols.first).to_be_visible()
                ids='xs=>xs.map(x=>x.dataset.cell).sort()'
                assert rows.evaluate_all(ids)==cols.evaluate_all(ids)
                expect(p.locator('#workspace')).to_contain_text('exported cells')
            elif i==5:
                marks=p.locator('#scene [data-id]')
                expect(marks).to_have_count(9)
                expect(marks.first).to_be_visible()
                expect(p.locator('#cells tr')).to_have_count(9)
                assert marks.evaluate_all('ms=>ms.map(m=>[m.dataset.id,m.dataset.value]).sort()')==p.locator('#cells tr').evaluate_all("rs=>rs.map(r=>[r.cells[0].textContent,['Missing','Screened'].includes(r.cells[2].textContent)?'missing':r.cells[2].textContent]).sort()")
            elif i==6:
                expect(p.locator('#facts tr')).to_have_count(7)
                p.locator('select').first.select_option('tilted')
                expect(p.locator('#facts td').first).to_have_text('tilted')
                expect(p.locator('#plot circle')).to_have_count(4)
                expect(p.locator('#plot circle').last).to_be_visible()
            elif i>=16:
                shape,n,m,label,value=[
                    ('#plot polygon',21,4,'#status','4/5'),
                    ('#plot circle',5,4,'#status','2025-03-09'),
                    ('#plot text',7,7,'#summary','4/7'),
                    ('polygon[data-cell]',48,48,'#detail','Synthetic all')][i-16]
                expect(p.locator(shape)).to_have_count(n)
                expect(p.locator(shape).first).to_be_visible()
                expect(p.locator('#rows tr')).to_have_count(m)
                expect(p.locator(label)).to_contain_text(value)
                if i==16:assert p.locator('#plot text').all_text_contents()==p.locator('#rows td:first-child').all_text_contents()
                if i==19:expect(p.locator('#cell option')).to_have_count(48)
            elif i>=12:
                shape,n,rows,m,label,value=[
                    ('#plot circle',9,'#rows tr',9,'#summary','4 usable'),
                    ('#plot circle',4,'#rows tr',7,'#summary','2025-07-07'),
                    ('#plot polygon[fill="#9297a2"]',3,'#rows tr',35,'#shift','22.724526 km east and 5.306605 km north'),
                    ('#plot polygon',24,'#series tr',4,'#coverage','16/24')][i-12]
                expect(p.locator(shape)).to_have_count(n)
                expect(p.locator(shape).first).to_be_visible()
                expect(p.locator(rows)).to_have_count(m)
                expect(p.locator(label)).to_contain_text(value)
                if i==12:expect(p.locator('#plot polyline[stroke-dasharray]')).to_have_count(2)
                if i==13:expect(p.locator('#plot circle[stroke="#fff"]')).to_have_count(1)
                if i==14:assert p.locator('#rows td:last-child').all_text_contents().count('Yes')==29
            elif i>=8:
                shape,n,rows,m=[
                    ('#mesh polygon',90,'#rows tr',49),
                    ('#rack ellipse',6,'#rows tr',6),
                    ('#plot polygon',159,'#groups tr',1),
                    ('#plot polygon',114,'#tile option',24)][i-8]
                expect(p.locator(shape)).to_have_count(n)
                expect(p.locator(shape).first).to_be_visible()
                expect(p.locator(rows)).to_have_count(m)
                if i==8:
                    expect(p.locator('#coverage')).to_contain_text('wet-demo')
                    cells=lambda sel:p.locator(sel).evaluate_all('xs=>xs.map(x=>x.dataset.cell)')
                    assert len(set(cells(shape)))==45 and set(cells(shape))<=set(cells(rows))
                if i==9:
                    expect(p.locator('#summary')).to_contain_text('+0.05')
                    assert p.locator('#rows td:last-child').all_text_contents()==['+0.50','-0.70','+0.60',chr(8212),chr(8212),'-0.20']
                if i==10:
                    assert p.locator('#groups td').all_text_contents()==['G1','6','57']
                    expect(p.locator('#summary')).to_contain_text('1871 ppb')
                if i==11:
                    for value in ['19/24','0.503000','23.605263']:
                        expect(p.locator('#paired')).to_contain_text(value)
            elif i==7:
                expect(p.locator('#grid polygon')).to_have_count(57)
                expect(p.locator('#grid polygon').first).to_be_visible()
                expect(p.locator('#scenes tr')).to_have_count(2)
                expect(p.locator('#scenes')).to_contain_text('51 / 56')
                for color,count in zip(['#76eac3','#ffae79','#776f91'],[2,2,5]):
                    expect(p.locator('#grid polygon[fill="'+color+'"]')).to_have_count(count)
            else:
                expect(p.locator(('#firms-rows' if not i else '#rows')+' tr')).to_have_count([2,3,1,3][i])
                expect(p.locator(['#markers circle','#flat svg','svg path,svg polygon','#marks > *'][i]).first).to_be_visible()
            if i==0:
                expect(p.locator('#markers circle')).to_have_count(2)
                p.select_option('#firms-filter','high')
                expect(p.locator('#firms-rows tr')).to_have_count(1)
                expect(p.locator('#markers circle')).to_have_count(1)
            if i==3:
                expect(p.locator('#marks > *')).to_have_count(6)
                assert p.locator('#rows tr').evaluate_all('rs=>rs.map(r=>r.cells[4].textContent)')==['+4.00','-3.00','+2.00']
            assert all(x.startswith(base+'/'+s) or x in (base+'/session.js',base+'/shell.css') for x in seen),seen
            assert not errors,errors
        except Exception:
            print(seen,errors,p.locator('body').inner_text()[-700:])
            raise
        print('PASS',s)
    for slug,selector,count in zip(slugs[4:],['#columns rect','#scene [data-id]','#facts tr','#grid polygon','#mesh polygon','#rack ellipse','#plot polygon','#plot polygon','#plot circle','#plot circle','#plot polygon[fill="#9297a2"]','#plot polygon','#plot polygon','#plot circle','#plot text','polygon[data-cell]'],[63,9,7,57,90,6,159,114,9,4,3,24,21,5,7,48]):
        p.goto(origin+base+'/'+slug)
        expect(p.locator('nav [aria-current]')).to_have_count(1)
        expect(p.locator(selector)).to_have_count(count)
        p.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
        expect(p.locator(selector)).to_have_count(0)
    print('PASS P05-20 direct routes and pagehide clearing')
    p.goto(origin+base+'/'+slugs[2])
    expect(p.locator('#rows tr')).to_have_count(1)
    p.goto(origin+base+'/'+slugs[3])
    p.reload()
    expect(p.locator('#rows tr')).to_have_count(3)
    p.go_back()
    expect(p.locator('#date')).to_be_visible()
    expect(p.locator('#rows tr')).to_have_count(1)
    assert not errors,errors
    print('PASS reload/back and local-only')
    assert p.evaluate("""async()=>{
      let cb,closed=false;
      const bus=new EventTarget(), events=[];
      bus.addEventListener('cortex:session',e=>events.push(e.detail));
      const life=bindSession({onAuthStateChange(fn){cb=fn;return {data:{subscription:{unsubscribe(){closed=true}}}}}},bus);
      const emit=(id,ms,anon=false)=>cb('SIGNED_IN',{user:{id,is_anonymous:anon},expires_at:Math.floor(Date.now()/1000)+ms});
      emit('',5);if(life.active())return false;
      emit('sample',5,true);if(life.active())return false;
      emit('one',5); const first=life.signal;
      emit('one',10);if(first.aborted||!life.active())return false;
      emit('two',5);if(!first.aborted||events.at(-1).identityVersion!==2)return false;
      const second=life.signal;
      cb('SIGNED_OUT',null);if(!second.aborted||life.active())return false;
      emit('three',1);
      const last=life.signal;
      await new Promise(r=>setTimeout(r,1100));
      if(!last.aborted||events.at(-1)!==null)return false;
      life.close();
      return closed&&last.aborted&&!life.active()&&events.at(-1)===null;
    }"""
    )
    print('PASS isolated auth lifecycle')
    held=[]
    p.route('**/03-flood/api/extent?*',lambda route:held.append(route))
    p.locator('#load').click()
    expect(p.locator('#rows tr')).to_have_count(0)
    for _ in range(30):
        if held:break
        p.wait_for_timeout(50)
    assert held
    p.locator('nav li a').nth(3).click()
    expect(p.locator('#marks > *')).to_have_count(6)
    held[0].fulfill(status=503,body='{}')
    p.wait_for_timeout(150)
    expect(p.locator('#rows tr')).to_have_count(3)
    expect(p.locator('#marks > *')).to_have_count(6)
    assert not errors,errors
    print('PASS delayed Flood failure after Coastal navigation')
    p.route('**/01-wildfire/api/india',lambda r:r.fulfill(status=503,body='{}'))
    p.goto(origin+base+'/'+slugs[0])
    expect(p.locator('#firms-status')).to_have_text('Local synthetic fixture unavailable.')
    expect(p.locator('#markers circle,#firms-rows tr')).to_have_count(0)
    assert not errors,errors
    print('PASS fixture error wording and clearing')
    browser.close()
server.should_exit=True


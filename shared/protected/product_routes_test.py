"""Offline product routes; synthetic owner and provider only."""
import os
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
os.environ['CORTEX_OWNER_EMAIL']='owner@example.invalid'
os.environ['SUPABASE_PUBLISHABLE_KEY']='sb_publishable_test_only_000000000000'
os.environ['CORTEX_SESSION_SECRET']='test-session-secret-for-product-operations-0001'
import app

PROTECTED=['/mission','/admin','/api/admin/overview','/mission-assets/app.js','/mission-assets/style.css','/mission-assets/maplibre-gl.mjs','/mission-assets/maplibre-gl-worker.mjs','/admin-assets/admin.js','/admin-assets/admin.css','/api/archive','/api/terrain-grid']

class ProductRoutesTest(unittest.TestCase):
    def setUp(self):
        import operations_status
        with operations_status._PROVIDER_LOCK:operations_status._PROVIDER_RESULTS.clear()
        self.c=TestClient(app.app,base_url=app.ORIGIN,follow_redirects=False)
        self.token=app.mint_session_cookie('fixture-owner',{'Authorization':'Bearer synthetic-only'},180)
    def tearDown(self): self.c.close()
    def login(self): self.c.cookies.set('cx_sid',self.token)
    def test_anonymous_and_bad_paths(self):
        for path in PROTECTED:
            self.assertEqual(self.c.get(path).status_code,401,path)
        self.assertEqual(self.c.get('/mission',headers={'sec-fetch-mode':'navigate'}).status_code,303)
        self.assertEqual(self.c.get('/mission',headers={'host':'evil.example'}).status_code,400)
        self.assertIn(self.c.post('/mission',headers={'origin':app.ORIGIN}).status_code,(403,405))
    def test_product_routes_and_narrow_csp(self):
        self.login()
        for path in PROTECTED:
            if path=='/api/admin/overview': continue
            r=self.c.get(path)
            self.assertEqual(r.status_code,200,path)
            self.assertEqual(r.headers['cache-control'],'no-store')
        mission=self.c.get('/mission')
        self.assertIn('data-protected="true"',mission.text)
        self.assertIn('/guard.js',mission.text)
        self.assertIn('https://tiles.openfreemap.org',mission.headers['content-security-policy'])
        self.assertIn('https://tiles.mapterhorn.com',mission.headers['content-security-policy'])
        admin=self.c.get('/admin')
        self.assertIn('/guard.js',admin.text)
        self.assertNotIn('mapterhorn',admin.headers['content-security-policy'])
        asset=self.c.get('/mission-assets/app.js')
        self.assertIn("frame-ancestors 'none'",asset.headers['content-security-policy'])
        with patch.object(app,'TERRAIN_FILE',None):
            terrain=self.c.get('/terrain')
            self.assertEqual(terrain.status_code,200)
            self.assertIn('/workspace',terrain.text)
        self.assertEqual(self.c.get('/terrain').status_code,200)
        for path in ('/mission-assets/other.js','/admin-assets/other.js','/mission-assets/app.js?x=1'):
            self.assertIn(self.c.get(path).status_code,(400,404))
    def test_operations_owner_and_verified_read(self):
        self.login()
        with patch.object(app,'identity',return_value='other'):
            self.assertEqual(self.c.get('/api/admin/overview').status_code,403)
        with patch.object(app,'identity',side_effect=ValueError('unauthorized_identity')):
            self.assertEqual(self.c.get('/api/admin/overview').status_code,401)
        with patch.object(app,'identity',side_effect=OSError('network_timeout')):
            self.assertEqual(self.c.get('/api/admin/overview').status_code,503)
        with patch.object(app,'identity',return_value='fixture-owner'),patch.object(app,'health',return_value={'status':200,'total':20,'complete':True}):
            resp=self.c.get('/api/admin/overview')
            self.assertEqual(resp.status_code,200)
            d=resp.json()
            self.assertEqual(d['counts'],{'total':20,'archive':11,'unknown':8,'quality_hold':1})
            self.assertEqual(d['checks']['db'],'verified_read')
            self.assertEqual(d['checks']['provider'],'not_checked')
            self.assertNotIn('synthetic-only',resp.text)
            self.assertNotIn('owner@example.invalid',resp.text)
        with patch.object(app,'identity',return_value='fixture-owner'),patch.object(app,'health',return_value={'status':200,'total':20,'complete':False}):
            self.assertEqual(self.c.get('/api/admin/overview').json()['checks']['db'],'unavailable')
    def test_coastal_quality_and_revocation(self):
        self.login()
        a=self.c.get('/api/archive/04-coastal').json()
        self.assertEqual(a['mode'],'quality_hold')
        self.assertEqual(a['rows'],[])
        self.assertEqual(a['record_count'],3)
        all_data=self.c.get('/api/archive').json()
        self.assertEqual(all_data['items']['04-coastal']['rows'],[])
        self.assertEqual(len(all_data['catalog']),20)
        with patch.object(app,'live_module',return_value=app.archive(slug='04-coastal')):
            self.assertEqual(self.c.get('/api/live/04-coastal').json()['mode'],'quality_hold')
        with patch.object(app,'weather',return_value={'mode':'live','observed_at':'2026-12-27','retrieved':'2026-12-27T00:00:00+00:00','rows':[]}):
            self.assertEqual(self.c.get('/api/power').status_code,200)
        with patch.object(app,'identity',return_value='fixture-owner'),patch.object(app,'fires',return_value={'rows':[],'retrieved':'2026-12-27T00:00:00+00:00'}):
            self.assertEqual(self.c.post('/api/firms',headers={'origin':app.ORIGIN}).status_code,200)
        with patch.object(app,'identity',return_value='fixture-owner'),patch.object(app,'health',return_value={'status':404}):
            overview=self.c.get('/api/admin/overview').json()
            self.assertEqual(overview['modules'][0]['provider_state'],'response_received')
            self.assertEqual(overview['modules'][1]['provider_state'],'response_received')
            self.assertEqual(overview['modules'][3]['provider_state'],'quality_hold')
            self.assertEqual(overview['runtime']['provider_checked_in_current_process'],3)
        self.assertEqual(self.c.post('/logout',headers={'origin':'https://evil.example'}).status_code,403)
        self.assertEqual(self.c.post('/logout',headers={'origin':app.ORIGIN}).status_code,303)
        # Replaying the former session on same process is denied.
        self.c.cookies.set('cx_sid',self.token)
        self.assertEqual(self.c.get('/admin').status_code,401)
        self.assertEqual(self.c.get('/mission').status_code,401)
    def test_fires_origin_validation_and_flood_t2m_isolation(self):
        import sources
        with patch.dict(os.environ,{'SUPABASE_URL':'http://insecure.invalid'}):
            with self.assertRaises(ValueError):
                sources.fires({'Authorization':'Bearer synthetic-only'})
        with patch.object(sources,'_power_series',side_effect=OSError('offline')):
            w=sources.weather()
        self.assertEqual(w['mode'],'archive_fallback')
        self.assertTrue(all(row[1] is None for row in w['rows']))
        self.assertEqual(w['temperature_context']['observed_at'],'2024-08-07 12:00')

if __name__=='__main__': unittest.main()


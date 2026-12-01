"""Woodland (DFM) acceptance against a running self-hosted build with VERGE_WOODLAND_DFM=1.

Synthetic accounts only. Exercises the woodland page, spine layers with independent review,
woodlot consent, a planned join year, all four spine analyses in the server's analysis worker,
a plan preview and a submitted plan checked there too, member privacy, a recreation use,
corridor facts (right-of-way, blowdown), an agroforestry edge band, and cleanup (archive and
account closure). Local targets by default; a
specifically authorized production check needs VERGE_ALLOW_PRODUCTION_FIXTURES=1.
"""
import json, os, re, uuid, urllib.request, urllib.error, http.cookiejar, pathlib, time
base = os.environ.get('VERGE_TEST_ORIGIN', 'http://127.0.0.1:3100')
assert base.startswith(('http://127.0.0.1:', 'http://localhost:')) or (base == 'https://vergecommon.com' and os.environ.get('VERGE_ALLOW_PRODUCTION_FIXTURES') == '1'), 'Use local staging, or explicitly opt in to private synthetic production fixtures.'
fixture = json.loads((pathlib.Path(__file__).parent / 'woodland-acceptance-fixture.json').read_text())
prefix = 'wood_' + uuid.uuid4().hex[:10]
class Client:
    def __init__(self): self.open = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def call(self, path, data=None, form=False, method=None):
        h = {'Origin': base}
        if data is not None:
            h['Content-Type'] = 'application/x-www-form-urlencoded' if form else 'application/json'
            data = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
        try:
            with self.open.open(urllib.request.Request(base + path, data=data, headers=h, method=method), timeout=60) as r:
                raw = r.read(); return r.status, json.loads(raw) if r.headers.get_content_type() == 'application/json' else raw.decode()
        except urllib.error.HTTPError as e:
            raw = e.read()
            try: return e.code, json.loads(raw)
            except Exception: return e.code, raw.decode()
    def register(self, n):
        self.name = prefix + n; self.password = uuid.uuid4().hex + '!'
        code, body = self.call('/auth/register', {'acceptTerms': 'yes', 'username': self.name, 'displayName': 'Synthetic ' + n, 'password': self.password}, form=True)
        assert code == 201, (code, body)
import urllib.parse
checks = []
code, page = Client().call('/woodland/')
assert code == 200 and 'data-woodland-open="yes"' in page, (code, page[:200])
checks.append('woodland page reports projects open')
a, b, c, d = Client(), Client(), Client(), Client()
for client, n in [(a, 'a'), (b, 'b'), (c, 'c'), (d, 'd')]: client.register(n)
coop = str(uuid.uuid4())
code, _ = a.call('/api/workspaces', {'op': 'create', 'requestId': coop, 'payload': {'name': 'Synthetic woodland acceptance', 'region': 'Synthetic', 'summary': 'Private acceptance records', 'displayName': 'Synthetic A'}}); assert code == 201, code
def state(client):
    code, s = client.call('/api/workspaces?id=' + coop); assert code == 200, (code, s); return s
def command(client, op, payload):
    return client.call('/api/workspaces', {'id': coop, 'version': state(client)['version'], 'op': op, 'payload': payload, 'requestId': str(uuid.uuid4())})
def ok(client, op, payload):
    code, s = command(client, op, payload); assert code == 200, (op, code, s); return s
ok(a, 'update_coop', {'name': 'Synthetic woodland acceptance', 'region': 'Synthetic', 'summary': 'Private acceptance records', 'visibility': 'public'})
for client, name in [(b, 'Synthetic B'), (c, 'Synthetic C')]:
    code, _ = client.call('/api/workspaces', {'id': coop, 'op': 'request_membership', 'requestId': str(uuid.uuid4()), 'payload': {'name': name}}); assert code == 200, code
    m = next(m for m in state(a)['state']['members'] if m['name'] == name)
    ok(a, 'member_status', {'id': m['id'], 'status': 'active'})
    if client is b: ok(a, 'member_role', {'id': m['id'], 'role': 'steward'})
s = ok(a, 'create_project', {'name': 'Synthetic woodlot spine', 'summary': 'Acceptance', 'region': 'Synthetic', 'kind': 'woodland'})
project = s['state']['projects'][0]['id']
assert s['features']['woodland'] is True
# Spine layers: one steward saves, another reviews.
s = ok(a, 'save_woodland_layers', {'projectId': project, 'layers': fixture['layers'], 'params': fixture['params'], 'notes': 'Synthetic acceptance layers'})
version = s['state']['woodlandLayers'][-1]
assert version['layers']['streams'] and version['layers']['connectors'], 'spine layers stored'
assert command(a, 'review_woodland_layers', {'id': version['id'], 'decision': 'approve', 'note': 'Self review'})[0] == 403
ok(b, 'review_woodland_layers', {'id': version['id'], 'decision': 'approve', 'note': 'Independent synthetic review'})
checks.append('spine lines and drafted corridors saved and independently reviewed')
# Woodlots: A (steward, consent), B and C (member, no consent; B plans to join).
parcels = {}
for owner, name in [(a, 'Woodlot A'), (c, 'Woodlot B'), (c, 'Woodlot C')]:
    s = ok(owner, 'record_parcel', {'projectId': project, 'name': name, 'landReference': 'Synthetic ' + name, 'areaSquareMetres': 1, 'consentReference': 'Synthetic holder statement'})
    pid = next(p['id'] for p in s['state']['parcels'] if p['name'] == name); parcels[name] = pid
    ok(b, 'review_parcel', {'id': pid, 'decision': 'approve'})
    s = ok(owner, 'save_boundary', {'parcelId': pid, 'geometry': fixture['parcels'][name], 'consentReference': 'Synthetic boundary statement'})
    boundary = next(p for p in s['state']['parcels'] if p['id'] == pid)['boundaries'][-1]['id']
    ok(b, 'review_boundary', {'parcelId': pid, 'id': boundary, 'decision': 'approve'})
s = ok(a, 'record_parcel_consent', {'parcelId': parcels['Woodlot A'], 'holder': 'Synthetic holder', 'authority': 'Synthetic authority', 'reference': 'Synthetic consent', 'scope': 'Pooling this woodlot', 'attested': True})
consent = next(p for p in s['state']['parcels'] if p['id'] == parcels['Woodlot A'])['consents'][-1]['id']
ok(b, 'review_parcel_consent', {'parcelId': parcels['Woodlot A'], 'id': consent, 'decision': 'approve', 'note': 'Synthetic consent review'})
year = time.gmtime().tm_year
ok(c, 'plan_parcel_join', {'parcelId': parcels['Woodlot B'], 'year': year + 4})
assert command(c, 'plan_parcel_join', {'parcelId': parcels['Woodlot A'], 'year': year + 4})[0] == 403
checks.append('woodlot consent and a member-set planned join year')
def analyze(client, kind, expect=200):
    code, body = client.call('/api/woodland-analysis', {'id': coop, 'projectId': project, 'kind': kind})
    assert code == expect, (kind, code, body)
    return body.get('analysis') if code == 200 else body
results = {kind: analyze(a, kind) for kind in ['network', 'outlook', 'climate', 'frontier']}
for kind, r in results.items():
    assert r['result']['status'] == 'ok', (kind, r['result'].get('reasons'))
    assert r['layersVersionId'] == version['id'] and r['analysisYear'] == year
net = results['network']['result']['summary']
assert net['linkedPairs'] == 3 and net['robustPairs'] is not None, net
frontier = results['frontier']['result']
assert [e['parcel'] for e in frontier['frontier']] == [parcels['Woodlot B']], frontier['frontier']
assert frontier['frontier'][0]['completesLinks'], 'Woodlot B completes a link'
assert frontier['committed']['parcels'] == [parcels['Woodlot A']]
outlook = results['outlook']['result']
assert any(parcels['Woodlot B'] in m['committedParcels'] for m in outlook['milestones']), 'the planned year counts'
assert [c_['status'] for c_ in results['climate']['result']['cores']]
checks.append('network, outlook, climate and frontier analyses in the analysis worker')
# Plan checks run in the analysis worker too: a member's preview (with the co-op's private
# consents, without parcel geometry) and their submitted plan agree on the result and checksum.
def unit(dfm_id, x0, y0, x1, y1, intensity):
    ring = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
    return {'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [ring]}, 'properties': {'dfm_id': dfm_id, 'intensity': intensity, 'name': 'Synthetic ' + dfm_id}}
cut = unit('cut-main-brook', 0.0075, 0.0039, 0.0080, 0.0051, 'clearcut')
away = unit('thin-northeast', 0.0095, 0.0070, 0.0105, 0.0080, 'shelterwood')
def preview(client, units):
    code, body = client.call('/api/woodland-preview', {'id': coop, 'projectId': project, 'treatments': units})
    assert code == 200, (code, body)
    return body['check']
blocked_preview, quiet_preview = preview(c, [cut]), preview(c, [away])
assert blocked_preview['status'] == 'fail' and blocked_preview['lostLinks'], blocked_preview
assert quiet_preview['status'] == 'pass', quiet_preview
for check in (blocked_preview, quiet_preview):
    text = json.dumps(check)
    assert 'coordinates' not in text and 'Woodlot' not in text and parcels['Woodlot A'] not in text, text[:300]
s = ok(c, 'submit_treatment_plan', {'projectId': project, 'name': 'Synthetic cut plan', 'period': str(year + 1), 'treatments': [cut]})
plan = next(p for p in s['state']['treatmentPlans'] if p['name'] == 'Synthetic cut plan')
assert plan['status'] == 'blocked', plan['status']
assert plan['check']['inputChecksum'] == blocked_preview['inputChecksum'], (plan['check']['inputChecksum'], blocked_preview['inputChecksum'])
assert plan['check']['inputForm'] == 'landscape-package-1.0', plan['check'].get('inputForm')
s = ok(c, 'submit_treatment_plan', {'projectId': project, 'name': 'Synthetic thinning plan', 'period': str(year + 1), 'treatments': [away]})
plan = next(p for p in s['state']['treatmentPlans'] if p['name'] == 'Synthetic thinning plan')
assert plan['status'] == 'submitted' and plan['check']['inputChecksum'] == quiet_preview['inputChecksum'], plan['check']
code, body = command(c, 'submit_treatment_plan', {'projectId': project, 'name': '', 'period': str(year + 1), 'treatments': [cut]})
assert code == 400 and 'plan name' in body.get('error', '').lower(), (code, body)
checks.append('plan previews and submitted plans checked in the analysis worker, with matching checksums; refused submissions answered before any check')
# The corridor's crown trees are never cut (NC1-NC4 in lib/woodland-no-cut.mjs): the blocked plan
# cannot be overridden or reviewed, single-tree selection cannot be corridor permitted, and
# light thinning beneath the canopy with a reason passes.
blocked = next(p for p in state(a)['state']['treatmentPlans'] if p['name'] == 'Synthetic cut plan')
code, body = command(a, 'propose_plan_override', {'id': blocked['id'], 'reason': 'Synthetic exception', 'days': 14})
assert code == 409 and 'no longer be put to an override vote' in body.get('error', ''), (code, body)
code, body = command(b, 'review_treatment_plan', {'id': blocked['id'], 'decision': 'approve', 'note': 'Synthetic'})
assert code == 409 and 'Crown trees in the corridor are never cut' in body.get('error', ''), (code, body)
def permitted(dfm_id, intensity):
    f = unit(dfm_id, 0.0075, 0.0039, 0.0080, 0.0051, intensity)
    f['properties'].update({'corridor_permitted': True, 'reason': 'Synthetic work beneath the canopy; crown trees stay'})
    return f
code, body = command(c, 'submit_treatment_plan', {'projectId': project, 'name': 'Synthetic selection', 'period': str(year + 1), 'treatments': [permitted('selection-brook', 'single-tree-selection')]})
assert code == 400 and 'Crown trees in the corridor are never cut' in body.get('error', ''), (code, body)
code, body = c.call('/api/woodland-preview', {'id': coop, 'projectId': project, 'treatments': [permitted('selection-brook', 'single-tree-selection')]})
assert code == 400 and 'Crown trees in the corridor are never cut' in json.dumps(body), (code, body)
assert preview(c, [permitted('thin-brook', 'light-thinning')])['status'] == 'pass'
s = ok(c, 'submit_treatment_plan', {'projectId': project, 'name': 'Synthetic light thinning', 'period': str(year + 1), 'treatments': [permitted('thin-brook', 'light-thinning')]})
assert next(p for p in s['state']['treatmentPlans'] if p['name'] == 'Synthetic light thinning')['status'] == 'submitted'
checks.append('no override and no review for a blocked plan; single-tree selection refused in the corridor; light thinning beneath the canopy passes')
# Old-growth care on a woodlot (OG1-OG6 in lib/woodland-care.mjs): the member agrees the care for
# their own woodlot, a steward who is not its recorder records the forester's confirmation, the
# member records a field check and what protects the land; nobody else sees any of it.
answers = {'canopy': 'closed', 'origin': 'natural', 'invasives': 'some', 'bigwood': 'present', 'blowdown': 'light', 'access': 'clear', 'seedlings': 'present'}
today = time.strftime('%Y-%m-%d', time.gmtime())
wb, wa = parcels['Woodlot B'], parcels['Woodlot A']
assert command(c, 'record_woodlot_care', {'parcelId': wa, 'answers': answers})[0] == 403
assert command(c, 'record_woodlot_care', {'parcelId': wb, 'answers': {**answers, 'canopy': 'thick'}})[0] == 400
s = ok(c, 'record_woodlot_care', {'parcelId': wb, 'answers': answers, 'note': 'Synthetic care note'})
mine_b = next(p for p in s['state']['parcels'] if p['id'] == wb)
assert mine_b['care']['path'] == 'light-work' and mine_b['care']['treeVersion'] == 'draft-1' and mine_b['mine'] is True, mine_b
forester = {'parcelId': wb, 'name': 'Synthetic Forester', 'visitDate': today, 'decision': 'confirmed', 'source': 'Synthetic visit letter'}
assert command(c, 'confirm_woodlot_care', forester)[0] == 403
ok(a, 'record_woodlot_care', {'parcelId': wa, 'answers': answers})
assert command(a, 'confirm_woodlot_care', {**forester, 'parcelId': wa})[0] == 403, 'a steward never confirms their own woodlot'
ok(b, 'confirm_woodlot_care', forester)
ok(c, 'record_woodlot_check', {'parcelId': wb, 'date': today, 'crownTreesStanding': True, 'note': 'Synthetic check'})
assert command(c, 'record_woodlot_check', {'parcelId': wb, 'date': '2999-01-01', 'crownTreesStanding': True})[0] == 400
s = ok(c, 'set_woodlot_protection', {'parcelId': wb, 'kind': 'easement', 'holder': 'Synthetic Land Trust', 'source': 'Synthetic easement'})
mine_b = next(p for p in s['state']['parcels'] if p['id'] == wb)
assert mine_b['care']['forester']['decision'] == 'confirmed' and len(mine_b['care']['checks']) == 1 and mine_b['protection']['kind'] == 'easement', mine_b
assert next(p for p in state(b)['state']['parcels'] if p['id'] == wb)['care']['forester']['name'] == 'Synthetic Forester', 'stewards see it'
seen_by_c = json.dumps(state(c)['state'])
assert wa not in [p['id'] for p in state(c)['state']['parcels']] and 'Synthetic care note' in seen_by_c
assert results['network']['result']['inputChecksum'] == analyze(b, 'network')['result']['inputChecksum'], 'care records change no analysis'
checks.append('old-growth care: agreed, forester confirmed by another steward, field checked and protected; private to the woodlot')
# Member privacy: C sees only C's woodlots and the build-out total; outsiders and unknown kinds
# are refused.
mine = analyze(c, 'frontier')
assert mine['viewer'] == 'member'
assert mine['result']['frontier'] == [] and mine['result']['laterParcels'] == [], mine['result']
assert mine['result']['frontierForStewards'] is True
assert mine['result']['committed']['parcels'] == [] and mine['result']['committed']['parcelCount'] == 1
assert parcels['Woodlot A'] not in json.dumps(analyze(c, 'outlook'))
# Only stewards apply a plan to consent-based results; any member may apply one to the network.
code, body = c.call('/api/woodland-analysis', {'id': coop, 'projectId': project, 'kind': 'outlook', 'planId': plan['id']})
assert code == 403, (code, body)
code, body = c.call('/api/woodland-analysis', {'id': coop, 'projectId': project, 'kind': 'network', 'planId': plan['id']})
assert code == 200 and body['analysis']['planId'] == plan['id'], (code, body)
assert analyze(a, 'outlook')['planId'] is None
assert analyze(d, 'frontier', 403)
assert analyze(a, 'everything', 400)
checks.append('member sees only their woodlots and the build-out total, applies plans only to the network; outsiders and unknown analyses refused')
# Analyses are limited per account (12 in ten minutes), so the second steward runs the ones below.
# Uses and facts along the corridor (RC1-RC9, CF1-CF6 in lib/woodland-recreation.mjs). The main
# brook's corridor is 80 m wide and the minimum is 50 m; Woodlot A (steward A) lies across its
# west end, where the north brook and the saddle give a second route; east of the north brook's
# mouth (Woodlots B and C) it is the only route to the east core.
def trail(y, width, x0=0.0020, x1=0.0038):
    return [{'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': [[x0, y], [x1, y]]}, 'properties': {'cleared_width_m': width}}]
def uses(client): return state(client)['state'].get('corridorUses', [])
def use(client, name): return next(u for u in uses(client) if u['name'] == name)
before_area = analyze(a, 'outlook')['result']['milestones'][0]['committedM2']
ok(c, 'propose_corridor_use', {'projectId': project, 'name': 'Synthetic middle trail', 'kind': 'bike-trail', 'audience': 'members', 'features': trail(0.0044966, 4, 0.0058, 0.0086)})
middle = use(c, 'Synthetic middle trail')
assert middle['status'] == 'blocked' and middle['holds'] is False and middle['check']['lostLinks'], middle
ok(c, 'propose_corridor_use', {'projectId': project, 'name': 'Synthetic edge trail', 'kind': 'walking-trail', 'audience': 'members', 'features': trail(0.0048000, 4)})
edge = use(c, 'Synthetic edge trail')
assert edge['status'] == 'awaiting_agreement' and edge['holds'] is True and edge['mine'] is True, edge
assert edge['woodlots'] == [] and edge['woodlotCount'] == 1 and edge['canAgree'] is False, edge
assert parcels['Woodlot A'] not in json.dumps(uses(c)) and 'createdBy' not in json.dumps(uses(c))
agree = {'id': edge['id'], 'parcelId': parcels['Woodlot A'], 'decision': 'agree', 'attested': True}
assert command(c, 'agree_corridor_use', agree)[0] in (403, 404)
assert command(b, 'open_corridor_use_vote', {'id': edge['id']})[0] == 409
assert use(a, 'Synthetic edge trail')['canAgree'] is True
ok(a, 'agree_corridor_use', agree)
assert command(c, 'open_corridor_use_vote', {'id': edge['id']})[0] == 403
ok(b, 'open_corridor_use_vote', {'id': edge['id']})
for client in (a, b, c): ok(client, 'vote_corridor_use', {'id': edge['id'], 'choice': 'approve'})
ok(b, 'close_corridor_use_vote', {'id': edge['id']})
assert use(c, 'Synthetic edge trail')['status'] == 'adopted'
after_area = analyze(a, 'outlook')['result']['milestones'][0]['committedM2']
assert 0 < before_area - after_area < 2000, (before_area, after_area)
checks.append('recreation use: blocked when it splits the corridor; adopted after the holder agrees and the co-op votes; cleared ground leaves the committed forest; crossed woodlots hidden from other members')
row = {'projectId': project, 'kind': 'right-of-way', 'name': 'Synthetic power line', 'source': 'Synthetic easement record',
       'features': [{'type': 'Feature', 'geometry': {'type': 'LineString', 'coordinates': [[0.0075, 0.0038], [0.0075, 0.0052]]}, 'properties': {'cleared_width_m': 12}}]}
assert command(c, 'record_corridor_fact', row)[0] == 403
ok(a, 'record_corridor_fact', row)
line = use(a, 'Synthetic power line')
assert line['status'] == 'submitted' and line['basis'] == 'fact' and line['holds'] is False and line['check']['lostLinks'], line
assert command(a, 'review_corridor_fact', {'id': line['id'], 'decision': 'approve', 'note': 'Self review'})[0] == 403
assert analyze(b, 'network')['result']['summary']['linkedPairs'] == 3, 'an unreviewed fact changes nothing'
ok(b, 'review_corridor_fact', {'id': line['id'], 'decision': 'approve', 'note': 'Synthetic independent review'})
assert analyze(b, 'network')['result']['summary']['linkedPairs'] < 3, 'the corridor is shown as it is'
ok(a, 'record_corridor_fact', {'projectId': project, 'kind': 'blowdown', 'name': 'Synthetic windstorm', 'source': 'Synthetic field visit', 'eventYear': year, 'severity': 'gaps',
   'features': [{'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [[[0.0022, 0.0043], [0.0026, 0.0043], [0.0026, 0.0047], [0.0022, 0.0047], [0.0022, 0.0043]]]}, 'properties': {}}]})
storm = use(a, 'Synthetic windstorm')
assert storm['check'] is None and storm['clearedM2'] == 0, storm
ok(b, 'review_corridor_fact', {'id': storm['id'], 'decision': 'approve', 'note': 'Synthetic independent review'})
assert command(c, 'end_corridor_use', {'id': line['id']})[0] == 403
ok(b, 'end_corridor_use', {'id': line['id']})
assert analyze(b, 'network')['result']['summary']['linkedPairs'] == 3
checks.append('corridor facts: a right-of-way is recorded though it breaks a link, takes effect only after another steward reviews it and stops when ended; a blowdown stays corridor')
# Edge bands (AG1-AG7): agroforestry beside the corridor, on the holder's own woodlot.
def area(x0, y0, x1, y1):
    return [{'type': 'Feature', 'geometry': {'type': 'Polygon', 'coordinates': [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]}, 'properties': {}}]
band = {'projectId': project, 'kind': 'tree-crop-edge', 'name': 'Synthetic nut row', 'species': [{'name': 'Carya ovata', 'native': True}], 'nativeStatusSource': 'Synthetic flora', 'features': area(0.0060, 0.0070, 0.0066, 0.0076)}
code, body = command(c, 'propose_edge_band', {**band, 'features': area(0.0060, 0.0042, 0.0066, 0.0048)})
assert code == 409 and 'overlaps' in body.get('error', ''), (code, body)
assert command(c, 'propose_edge_band', {**band, 'species': [{'name': 'Castanea mollissima', 'native': False}]})[0] == 400
assert command(a, 'propose_edge_band', band)[0] == 403, 'only on the proposer\'s own woodlots'
before_input = analyze(b, 'outlook')['result']['inputChecksum']
ok(c, 'propose_edge_band', band)
nuts = use(c, 'Synthetic nut row')
assert nuts['status'] == 'submitted' and nuts['basis'] == 'band' and 4000 < nuts['areaM2'] < 5000, nuts
ok(b, 'review_corridor_fact', {'id': nuts['id'], 'decision': 'approve', 'note': 'Synthetic review'})
assert analyze(b, 'outlook')['result']['inputChecksum'] == before_input, 'a band changes no analysis'
ok(c, 'end_corridor_use', {'id': nuts['id']})
assert use(c, 'Synthetic nut row')['status'] == 'ended'
checks.append('edge band: refused on retained forest, with an introduced species, and on another holder\'s woodlot; reviewed by a steward; changes no analysis; ended by its holder')
# Cleanup: archive the fixture, then close every synthetic account.
assert command(a, 'archive', {})[0] == 200
for client in [a, b, c, d]:
    assert client.call('/auth/close', {'password': client.password, 'confirmation': 'DELETE'}, form=True)[0] == 200
checks.append('archive and account deletion')
print(json.dumps({'status': 'passed', 'workspace': coop, 'checks': checks}))

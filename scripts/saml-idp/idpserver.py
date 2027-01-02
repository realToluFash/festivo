import http.server, urllib.parse, base64, zlib, re, json, subprocess, html, os
J=os.environ.get('IDP_STATE', os.path.dirname(os.path.abspath(__file__)))
IDP_PORT=int(os.environ.get('IDP_PORT','38099')); POST_PORT=int(os.environ.get('IDP_POST_PORT','38098'))
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == '/mode':
            open(J+'/mode.json','w').write(q.get('m',['{}'])[0]); self.send_response(200); self.end_headers(); self.wfile.write(b'ok'); print('mode', q.get('m'), flush=True); return
        req = zlib.decompress(base64.b64decode(q['SAMLRequest'][0]), -15).decode()
        rid = re.search(r' ID="([^"]+)"', req).group(1); relay = q.get('RelayState',[''])[0]
        acs = re.search(r'AssertionConsumerServiceURL="([^"]+)"', req).group(1); iss = re.search(r'<saml:Issuer>([^<]+)<', req).group(1)
        try: over = json.load(open(J+'/mode.json'))
        except Exception: over = {}
        if over.pop('_refusal', None):
            a = ['refusal', json.dumps({'reply': acs, 'audience': iss, 'id': rid, 'message': 'User is not assigned to this application.'})]
        else:
            over.setdefault('inResponseTo', rid); a = ['response', json.dumps({'reply': acs, 'audience': iss, 'over': over})]
        resp = subprocess.check_output(['docker','compose','exec','-T','api','php','/tmp/idp.php','okta',*a], cwd=os.environ.get('QA_WORKTREE', os.getcwd())).decode()
        body = f'<!doctype html><meta name=viewport content="width=device-width"><title>Stand-in IdP</title><p>Stand-in IdP</p><form method="post" action="{html.escape(acs)}"><input type="hidden" name="SAMLResponse" value="{resp}"><input type="hidden" name="RelayState" value="{html.escape(relay)}"><button id=go>Continue</button></form><script>setTimeout(()=>document.forms[0].submit(),800)</script>'.encode()
        global LAST; LAST = body
        self.send_response(302); self.send_header('Location',f'http://127.0.0.1:{POST_PORT}/post'); self.send_header('Content-Length','0'); self.end_headers()
        print('answered', rid, over, flush=True)
import ssl, threading
LAST=b''
class P(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header('Content-Type','text/html'); self.send_header('Content-Length',str(len(LAST))); self.end_headers(); self.wfile.write(LAST)
threading.Thread(target=http.server.HTTPServer(('127.0.0.1',POST_PORT),P).serve_forever,daemon=True).start()
srv=http.server.HTTPServer(('127.0.0.1',IDP_PORT),H)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(J+'/idp.crt',J+'/idp.key')
srv.socket=ctx.wrap_socket(srv.socket,server_side=True)
srv.serve_forever()

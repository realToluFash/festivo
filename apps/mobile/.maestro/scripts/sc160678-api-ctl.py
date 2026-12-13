# For checks/sc160678-*: a local server on 127.0.0.1:38199 that stops and starts the API container.
# Run it as `python3 scripts/sc160678-api-ctl.py <the stack's directory>` before the cut-off checks.
import http.server, subprocess, sys
ROOT = sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        cmd = {'/stop': ['docker','compose','stop','-t','0','api'], '/start': ['docker','compose','start','api']}.get(self.path)
        if cmd is None:
            self.send_response(404); self.end_headers(); return
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        self.send_response(200); self.end_headers(); self.wfile.write((r.stdout + r.stderr).encode())
    def log_message(self, *a): sys.stderr.write(' '.join(map(str,a))+'\n')
http.server.HTTPServer(('127.0.0.1', 38199), H).serve_forever()

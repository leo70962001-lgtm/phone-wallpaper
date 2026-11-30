r"""Hand local reference pictures to a Gemini tab in the browser pane (it cannot pick local files, and Gemini's CSP
blocks fetching 127.0.0.1).
  py D:\ai\gemini\handoff.py <file> [<file> ...]      → open http://127.0.0.1:8767/ in the pane, click the link
The link opens Gemini with rel=opener. In the Gemini tab, window.opener.postMessage('handoff?', 'http://127.0.0.1:8767')
is answered with {handoff: [{name, type, blob}]}; the Gemini tab then pastes them into the composer (ClipboardEvent).
Serves only the files named on the command line, only to 127.0.0.1."""
import http.server, json, mimetypes, os, sys

args = sys.argv[1:]
TO = "https://gemini.google.com/app"                     # --to <Gemini 對話網址>：帶進既有的對話（保留之前上傳的圖）
if "--to" in args:
    i = args.index("--to")
    TO = args[i + 1]
    del args[i:i + 2]
FILES = [os.path.abspath(p) for p in args]
NAMES = [os.path.basename(p) for p in FILES]
PAGE = """<!doctype html><meta charset=utf-8><title>handoff</title>
<p>handoff: %s</p><p><a id=go href="https://gemini.google.com/app" target=_blank rel=opener>open Gemini</a></p>
<p><button id=same>carry to Gemini (same tab)</button> <span id=st></span></p>
<script>
const names = %s;
// Same-tab route (the pane blocks new tabs from Claude's clicks): pack the files as data URLs into window.name and
// the URL fragment, then navigate this tab to Gemini; the Gemini page reads them back and pastes them.
const packed = (async () => {
  const out = [];
  for (let i = 0; i < names.length; i++) {
    const b = await (await fetch('/f/' + i)).blob();
    out.push({name: names[i], url: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); })});
  }
  document.getElementById('st').textContent = 'packed ' + out.map(o => o.url.length).join(' + ') + ' chars';
  return JSON.stringify(out);
})();
document.getElementById('same').onclick = async () => {
  const s = await packed;
  window.name = 'handoff:' + s;
  location.href = TO + '#handoff=' + encodeURIComponent(s);
};
const TO = %s;
addEventListener('message', async e => {
  if (e.origin !== 'https://gemini.google.com' || e.data !== 'handoff?') return;
  const files = [];
  for (let i = 0; i < names.length; i++) {
    const b = await (await fetch('/f/' + i)).blob();
    files.push({name: names[i], type: b.type, blob: b});
  }
  e.source.postMessage({handoff: files}, 'https://gemini.google.com');
  document.body.append(' sent ' + files.length);
});
</script>"""


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/':
            body = (PAGE % (', '.join(NAMES), json.dumps(NAMES), json.dumps(TO))).encode('utf-8')
            ctype = 'text/html; charset=utf-8'
        elif self.path.startswith('/f/') and self.path[3:].isdigit() and int(self.path[3:]) < len(FILES):
            p = FILES[int(self.path[3:])]
            body = open(p, 'rb').read()
            ctype = mimetypes.guess_type(p)[0] or 'application/octet-stream'
        else:
            self.send_response(404); self.end_headers(); return
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *a):
        print(fmt % a, flush=True)


print('handoff on http://127.0.0.1:8767/ :', NAMES, flush=True)
http.server.HTTPServer(('127.0.0.1', 8767), H).serve_forever()

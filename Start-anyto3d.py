"""Start anyto3d on this computer using the Python 3 standard library."""
from argparse import ArgumentParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import copyfileobj
from urllib.parse import urlsplit
import webbrowser


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--lite', action='store_true', help='Open the smaller edition')
    parser.add_argument('--no-browser', action='store_true', help='Only print the address')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    page = root / 'dist' / ('lite.html' if args.lite else 'index.html')
    if not page.is_file():
        page = root / ('anyto3d-Lite.html' if args.lite else 'anyto3d.html')
    if not page.is_file():
        parser.error('Extract the project first, or put ' + page.name + ' beside this file.')

    class Studio(BaseHTTPRequestHandler):
        def do_GET(self):
            if urlsplit(self.path).path not in ('/', '/index.html'):
                self.send_error(404)
                return
            with page.open('rb') as src:
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Content-Length', str(page.stat().st_size))
                self.end_headers()
                try:
                    copyfileobj(src, self.wfile, 256 * 1024)
                except (ConnectionResetError, BrokenPipeError):
                    pass

    with ThreadingHTTPServer(('127.0.0.1', 0), Studio) as server:
        url = 'http://127.0.0.1:{}/'.format(server.server_port)
        print(url, flush=True)
        print('Leave this window open while using anyto3d. Press Ctrl+C to stop.')
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()

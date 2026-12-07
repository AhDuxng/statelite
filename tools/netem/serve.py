"""Serves the harness page and the current job inside the client namespace; writes the browser's done message to a file."""
import argparse
import functools
import http.server
import pathlib


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, job: pathlib.Path, done: pathlib.Path, **kwargs):
        self.job = job
        self.done = done
        super().__init__(*args, **kwargs)

    def do_GET(self):
        if self.path.startswith('/job.json'):
            body = self.job.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        if self.path != '/done':
            self.send_error(404)
            return
        body = self.rfile.read(int(self.headers.get('Content-Length', '0')))
        tmp = self.done.with_suffix('.tmp')
        tmp.write_bytes(body)
        tmp.replace(self.done)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--page', required=True)
    parser.add_argument('--job', required=True)
    parser.add_argument('--done', required=True)
    parser.add_argument('--port', type=int, default=8090)
    args = parser.parse_args()
    handler = functools.partial(Handler, directory=args.page, job=pathlib.Path(args.job), done=pathlib.Path(args.done))
    http.server.ThreadingHTTPServer(('127.0.0.1', args.port), handler).serve_forever()


if __name__ == '__main__':
    main()

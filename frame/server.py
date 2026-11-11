"""The frame solver's HTTP service (Python standard library only).

  GET  /health   { ok, solver: { name, version }, workers }
  POST /solve    a frame and its load cases (solver.py says what), back as { solver, cases: [...] }
                 400 { error } for a request that can't be read, 422 { error } for a frame that can't be solved

Load cases are solved in parallel, one OpenSees model per worker process (OpenSees keeps one model per process, so
processes, not threads). FRAME_WORKERS sets how many (default: the CPUs this container may use); PORT the port (8080).
"""
import json
import os
from concurrent.futures import ProcessPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import solver

MAX_BODY = 32 * 1024 * 1024
WORKERS = int(os.environ.get('FRAME_WORKERS') or len(os.sched_getaffinity(0)) or 1)
pool = ProcessPoolExecutor(max_workers=WORKERS)


def _solve(model, case):
    try:
        return {'ok': solver.solve_case(model, case)}
    except solver.FrameError as e:
        return {'error': str(e)}


class Handler(BaseHTTPRequestHandler):
    server_version = 'baja-frame'

    def _send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == '/health':
            return self._send(200, {'ok': True, 'solver': solver.version(), 'workers': WORKERS})
        self._send(404, {'error': 'Not found.'})

    def do_POST(self):
        if self.path != '/solve':
            return self._send(404, {'error': 'Not found.'})
        size = int(self.headers.get('Content-Length') or 0)
        if size > MAX_BODY:
            return self._send(413, {'error': 'The request is too large.'})
        try:
            req = json.loads(self.rfile.read(size) or b'null')
        except ValueError:
            return self._send(400, {'error': 'The request isn\'t JSON.'})
        try:
            model = solver.read(req)
        except solver.FrameError as e:
            return self._send(422, {'error': str(e)})
        results = list(pool.map(_solve, [model] * len(model['cases']), model['cases']))
        failed = next((r['error'] for r in results if 'error' in r), None)
        if failed:
            return self._send(422, {'error': failed})
        self._send(200, {'solver': solver.version(), 'cases': [r['ok'] for r in results]})

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    port = int(os.environ.get('PORT') or 8080)
    print(f'frame solver: OpenSees {solver.version()["version"]}, {WORKERS} workers, port {port}', flush=True)
    ThreadingHTTPServer(('0.0.0.0', port), Handler).serve_forever()

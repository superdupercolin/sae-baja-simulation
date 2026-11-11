# syntax=docker/dockerfile:1
# The frame solver: OpenSees behind a small HTTP service (server.py, solver.py). docker-compose.yml runs it beside the
# app as `frame`; the app reaches it at FRAME_URL. OpenSeesPy 3.8 is built for Python 3.12 on x86-64 Linux only.
FROM --platform=linux/amd64 python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8080
WORKDIR /frame
COPY requirements.txt ./
RUN pip install --no-cache-dir --require-hashes -r requirements.txt
COPY solver.py server.py ./
USER nobody
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/health',timeout=2)"
CMD ["python", "server.py"]

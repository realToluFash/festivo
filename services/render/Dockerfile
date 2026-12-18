FROM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz0b libharfbuzz-subset0 \
      fonts-noto-core fonts-noto-cjk fonts-noto-extra fonts-noto-color-emoji fontconfig \
 && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir weasyprint==70.0 pydyf==0.13.0

COPY fonts/instrument-sans /usr/share/fonts/soirely/instrument-sans
RUN fc-cache -f && fc-list | grep -q 'Instrument Sans'

RUN useradd --system --uid 10001 render
WORKDIR /app
COPY server.py document.css ./
USER render

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 --start-period=5s \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status == 200 else 1)"]
CMD ["python", "server.py"]

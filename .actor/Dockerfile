FROM apify/actor-python-playwright:3.12

# Install non-Playwright dependencies so the base image's pre-installed
# Playwright library and browser binaries stay in exact version sync.
COPY --chown=myuser:myuser crawler/requirements.txt ./crawler/requirements.txt
RUN grep -vE '^\s*(#|playwright==|$)' crawler/requirements.txt > /tmp/apify-reqs.txt \
    && pip install --no-cache-dir -r /tmp/apify-reqs.txt \
    && rm -f /tmp/apify-reqs.txt

COPY --chown=myuser:myuser paused-shops.json ./paused-shops.json
COPY --chown=myuser:myuser crawler ./crawler

ENV PYTHONUNBUFFERED=1

CMD ["sh", "-c", "if command -v xvfb-run >/dev/null 2>&1; then exec xvfb-run -a python3 crawler/apify_runner.py; else exec python3 crawler/apify_runner.py; fi"]

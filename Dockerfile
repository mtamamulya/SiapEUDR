# Demo daring SiapEUDR. Satu proses melayani web statis dan API sintetis.
FROM node:24-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_ONLINE_LAB=true NEXT_PUBLIC_AGENT_LAB=true \
    NEXT_PUBLIC_API_URL= NEXT_PUBLIC_TEAM_API=false NEXT_PUBLIC_DEMO_MODE=false NEXT_PUBLIC_SYNTHETIC_LAB=false
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUTF8=1 PYTHONUNBUFFERED=1 PROJ_NETWORK=OFF LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false
# Pustaka sistem untuk wheel rasterio
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
COPY --from=web /web/dist ./web/dist
RUN python -m compileall -q api agent domain export geo planner && useradd --create-home demo
USER demo
EXPOSE 8080
CMD ["python", "-m", "api.online"]

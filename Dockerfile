# Stage 1: Build Frontend SPA
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY backend/tests/fixtures/scale_parity_snapshot.json /app/backend/tests/fixtures/scale_parity_snapshot.json
RUN npm run build

# Stage 2: Python Production Server (API + Built Static Frontend)
FROM python:3.14-slim
WORKDIR /app
COPY backend/ ./backend/
COPY --from=frontend-builder /app/frontend/dist ./backend/static
WORKDIR /app/backend
ENV PORT=8000
EXPOSE 8000
CMD ["python", "server.py"]

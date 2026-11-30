FROM python:3.12-slim

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend /app
COPY ml/models /opt/models
COPY ml/data/norm_stats.json /opt/norm_stats.json
COPY ml/data/splits.json /opt/splits.json

ENV MODEL_PATH=/opt/models/flood_unet.onnx \
    LSTM_PATH=/opt/models/extent_lstm.onnx \
    NORM_STATS_PATH=/opt/norm_stats.json \
    SPLITS_PATH=/opt/splits.json \
    PREVIEW_DIR=/app/data/previews \
    ENABLE_SCHEDULER=true

EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

#!/bin/bash
echo "Starting Video AI Studio Backend..."
echo "Configuration:"
echo "  - Region: ${AWS_REGION:-us-east-1}"
echo "  - Node Environment: ${NODE_ENV:-development}"
echo "  - Port: ${PORT:-3001}"
echo ""
echo "Verifying environment variables..."
required_vars=("AWS_ACCESS_KEY_ID" "AWS_SECRET_ACCESS_KEY" "UPLOAD_BUCKET" "VIRAL_CLIPS_BUCKET" "OUTPUT_BUCKET")
for var in "${required_vars[@]}"; do
    if [ -z "${!var}" ]; then
        echo "ERROR: $var is not set"
        exit 1
    fi
done
echo "All required environment variables are set."
echo ""
node server.js
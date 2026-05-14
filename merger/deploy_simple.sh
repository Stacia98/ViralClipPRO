#!/bin/bash

set -e

echo "Starting simple deployment of video processing pipeline..."

# Variables
LAMBDA_FUNCTION_NAME="video-segment-processor"
ROLE_NAME="video-processor-lambda-role"
OUTPUT_BUCKET="YOUR_OUTPUT_BUCKET"
SOURCE_BUCKET="YOUR_CLIPS_BUCKET"

# Get AWS account ID and region
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=$(aws configure get region)

echo "Account ID: $ACCOUNT_ID"
echo "Region: $REGION"

# Create deployment package with basic function
echo "Creating deployment package..."
zip -r lambda-deployment.zip lambda_function.py

# Create Lambda function without layers
echo "Creating Lambda function..."
aws lambda create-function \
  --function-name $LAMBDA_FUNCTION_NAME \
  --runtime python3.9 \
  --role arn:aws:iam::$ACCOUNT_ID:role/$ROLE_NAME \
  --handler lambda_function.lambda_handler \
  --zip-file fileb://lambda-deployment.zip \
  --timeout 900 \
  --memory-size 1024 || \
aws lambda update-function-code \
  --function-name $LAMBDA_FUNCTION_NAME \
  --zip-file fileb://lambda-deployment.zip

echo "Lambda function created/updated successfully!"
echo "Note: This function will log video processing requests."
echo "For actual video processing, you'll need to set up FFmpeg layer or use MediaConvert."

# Cleanup
rm -f lambda-deployment.zip
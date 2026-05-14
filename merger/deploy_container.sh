#!/bin/bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=$(aws configure get region)
REPO_NAME="video-processor-container"

# Create ECR repository
aws ecr create-repository --repository-name $REPO_NAME || true

# Build and push image
docker build -t $REPO_NAME .
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com
docker tag $REPO_NAME:latest $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$REPO_NAME:latest
docker push $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$REPO_NAME:latest

# Create new Lambda function with container image
aws lambda create-function \
  --function-name video-processor-container \
  --role arn:aws:iam::$ACCOUNT_ID:role/video-processor-lambda-role \
  --code ImageUri=$ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$REPO_NAME:latest \
  --package-type Image \
  --timeout 900 \
  --memory-size 3008 || \
aws lambda update-function-code \
  --function-name video-processor-container \
  --image-uri $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$REPO_NAME:latest
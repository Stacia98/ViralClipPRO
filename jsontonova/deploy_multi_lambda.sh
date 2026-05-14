#!/bin/bash

echo "Deploying Multi-Lambda Nova Viral Moments Pipeline..."

# AWS Account ID - Update this with your account ID
AWS_ACCOUNT_ID=${AWS_ACCOUNT_ID:-"YOUR_AWS_ACCOUNT_ID"}
AWS_REGION=${AWS_REGION:-"us-east-1"}
IAM_ROLE_NAME="nova-processor-lambda-role"

# Create Lambda packages
echo "Creating Lambda deployment packages..."
zip -q nova-orchestrator.zip nova_orchestrator.py
zip -q anchor-resolver.zip anchor_resolver.py
zip -q moment-validator.zip moment_validator.py
zip -q confidence-scorer.zip confidence_scorer.py

# Deploy Lambda functions
echo "Deploying Lambda functions..."

# Nova Orchestrator
aws lambda create-function \
  --function-name nova-orchestrator \
  --runtime python3.11 \
  --role arn:aws:iam::${AWS_ACCOUNT_ID}:role/${IAM_ROLE_NAME} \
  --handler nova_orchestrator.lambda_handler \
  --zip-file fileb://nova-orchestrator.zip \
  --timeout 60 \
  --memory-size 256 \
  --description "Nova AI semantic moment identification" \
  --region ${AWS_REGION} || \
aws lambda update-function-code \
  --function-name nova-orchestrator \
  --zip-file fileb://nova-orchestrator.zip \
  --region ${AWS_REGION}

# Anchor Resolver
aws lambda create-function \
  --function-name anchor-resolver \
  --runtime python3.11 \
  --role arn:aws:iam::${AWS_ACCOUNT_ID}:role/${IAM_ROLE_NAME} \
  --handler anchor_resolver.lambda_handler \
  --zip-file fileb://anchor-resolver.zip \
  --timeout 30 \
  --memory-size 128 \
  --description "Timestamp resolution and sentence boundary expansion" \
  --region ${AWS_REGION} || \
aws lambda update-function-code \
  --function-name anchor-resolver \
  --zip-file fileb://anchor-resolver.zip \
  --region ${AWS_REGION}

# Moment Validator
aws lambda create-function \
  --function-name moment-validator \
  --runtime python3.11 \
  --role arn:aws:iam::${AWS_ACCOUNT_ID}:role/${IAM_ROLE_NAME} \
  --handler moment_validator.lambda_handler \
  --zip-file fileb://moment-validator.zip \
  --timeout 30 \
  --memory-size 128 \
  --description "Duration and overlap validation" || \
aws lambda update-function-code \
  --function-name moment-validator \
  --zip-file fileb://moment-validator.zip

# Confidence Scorer
aws lambda create-function \
  --function-name confidence-scorer \
  --runtime python3.11 \
  --role arn:aws:iam::${AWS_ACCOUNT_ID}:role/${IAM_ROLE_NAME} \
  --handler confidence_scorer.lambda_handler \
  --zip-file fileb://confidence-scorer.zip \
  --timeout 30 \
  --memory-size 128 \
  --description "Final ranking and output formatting" \
  --region ${AWS_REGION} || \
aws lambda update-function-code \
  --function-name confidence-scorer \
  --zip-file fileb://confidence-scorer.zip \
  --region ${AWS_REGION}

# Create Step Functions IAM role
echo "Creating Step Functions IAM role..."
aws iam create-role \
  --role-name nova-step-functions-role \
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [
      {
        "Effect": "Allow",
        "Principal": {
          "Service": "states.amazonaws.com"
        },
        "Action": "sts:AssumeRole"
      }
    ]
  }' 2>/dev/null || echo "Role already exists"

# Attach policy to Step Functions role
aws iam attach-role-policy \
  --role-name nova-step-functions-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaRole

# Create Step Functions state machine
echo "Creating Step Functions state machine..."
aws stepfunctions create-state-machine \
  --name nova-viral-moments-pipeline \
  --definition file://step_functions_definition.json \
  --role-arn arn:aws:iam::${AWS_ACCOUNT_ID}:role/nova-step-functions-role \
  --region ${AWS_REGION} || \
aws stepfunctions update-state-machine \
  --state-machine-arn arn:aws:states:${AWS_REGION}:${AWS_ACCOUNT_ID}:stateMachine:nova-viral-moments-pipeline \
  --definition file://step_functions_definition.json \
  --region ${AWS_REGION}

# Update S3 trigger to use Step Functions
# Note: Configure S3 event notifications in AWS Console
echo "Step Functions deployment complete!"
echo "Configure S3 bucket event notifications to trigger the state machine"
echo "State machine ARN: arn:aws:states:${AWS_REGION}:${AWS_ACCOUNT_ID}:stateMachine:nova-viral-moments-pipeline"


# Clean up
rm -f *.zip
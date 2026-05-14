#!/bin/bash
set -e

# Configuration - Update these with your values
OUTPUT_BUCKET="${OUTPUT_BUCKET:-your-output-bucket}"
INPUT_BUCKET="${INPUT_BUCKET:-your-srt-bucket}"
PROMPTS_BUCKET="${PROMPTS_BUCKET:-your-prompts-bucket}"
ROLE_NAME="nova-processor-lambda-role"
FUNCTION_NAME="nova-viral-moments-processor"
AWS_REGION="${AWS_REGION:-us-east-1}"

echo "Deploying Nova Viral Moments Processor..."
echo "Output Bucket: $OUTPUT_BUCKET"
echo "Input Bucket: $INPUT_BUCKET"
echo "Prompts Bucket: $PROMPTS_BUCKET"

echo "Creating S3 buckets (if they don't exist)..."
aws s3api head-bucket --bucket "$OUTPUT_BUCKET" 2>/dev/null || \
  aws s3 mb "s3://$OUTPUT_BUCKET" --region "$AWS_REGION"

echo "Creating Lambda deployment package..."
zip lambda_function.zip lambda_function.py

echo "Creating IAM role..."
aws iam create-role \
  --role-name "$ROLE_NAME" \
  --assume-role-policy-document file://trust-policy.json \
  --region "$AWS_REGION" 2>/dev/null || echo "Role already exists"

echo "Attaching policy to role..."
# Update lambda-policy.json with your bucket names before running
sed "s|YOUR_SRT_BUCKET|$INPUT_BUCKET|g; s|YOUR_OUTPUT_BUCKET|$OUTPUT_BUCKET|g; s|YOUR_PROMPTS_BUCKET|$PROMPTS_BUCKET|g" \
  lambda-policy.json > lambda-policy-final.json

aws iam put-role-policy \
  --role-name "$ROLE_NAME" \
  --policy-name nova-processor-lambda-policy \
  --policy-document file://lambda-policy-final.json

echo "Waiting for role to propagate..."
sleep 10

echo "Creating Lambda function..."
LAMBDA_ARN=$(aws lambda create-function \
  --function-name "$FUNCTION_NAME" \
  --runtime python3.11 \
  --role "arn:aws:iam::$(aws sts get-caller-identity --query Account --output text):role/$ROLE_NAME" \
  --handler lambda_function.lambda_handler \
  --zip-file fileb://lambda_function.zip \
  --timeout 300 \
  --region "$AWS_REGION" \
  --query FunctionArn --output text 2>/dev/null) || \
  LAMBDA_ARN=$(aws lambda get-function --function-name "$FUNCTION_NAME" --region "$AWS_REGION" --query Configuration.FunctionArn --output text)

echo "Lambda ARN: $LAMBDA_ARN"

# Set environment variables for Lambda
aws lambda update-function-configuration \
  --function-name "$FUNCTION_NAME" \
  --environment "Variables={OUTPUT_BUCKET=$OUTPUT_BUCKET,PROMPTS_BUCKET=$PROMPTS_BUCKET,AWS_REGION=$AWS_REGION}" \
  --region "$AWS_REGION"

echo "Adding Lambda permission for S3..."
aws lambda add-permission \
  --function-name "$FUNCTION_NAME" \
  --principal s3.amazonaws.com \
  --action lambda:InvokeFunction \
  --statement-id s3-trigger \
  --source-arn "arn:aws:s3:::$INPUT_BUCKET" \
  --region "$AWS_REGION" 2>/dev/null || echo "Permission already exists"

echo "Configure S3 bucket notification in AWS Console:"
echo "1. Go to S3 → $INPUT_BUCKET → Properties → Event notifications"
echo "2. Create event notification with Lambda: $LAMBDA_ARN"
echo "3. Event type: s3:ObjectCreated:*"
echo "4. Suffix: .srt"

echo "Deployment complete!"
echo "Next steps:"
echo "1. Verify Lambda function in AWS Console"
echo "2. Configure S3 bucket notifications"
echo "3. Upload .srt files to test"
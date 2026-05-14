#!/bin/bash

set -e

echo "Starting deployment of video processing pipeline..."

# Configuration - Update these with your values
LAMBDA_FUNCTION_NAME="video-segment-processor"
ROLE_NAME="video-processor-lambda-role"
POLICY_NAME="video-processor-lambda-policy"
OUTPUT_BUCKET="${OUTPUT_BUCKET:-your-output-bucket}"
SOURCE_BUCKET="${SOURCE_BUCKET:-your-source-bucket}"
DELAY_QUEUE_URL="${DELAY_QUEUE_URL:-https://sqs.REGION.amazonaws.com/ACCOUNT_ID/video-processing-delay-queue}"

# Get AWS account ID and region
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGION=$(aws configure get region)

echo "Account ID: $ACCOUNT_ID"
echo "Region: $REGION"
echo "Output Bucket: $OUTPUT_BUCKET"
echo "Source Bucket: $SOURCE_BUCKET"

# Create output bucket
echo "Creating output bucket..."
aws s3api head-bucket --bucket "$OUTPUT_BUCKET" 2>/dev/null || \
  aws s3 mb "s3://$OUTPUT_BUCKET" --region "$REGION" || echo "Bucket already exists"

# Create IAM role
echo "Creating IAM role..."
aws iam create-role \
  --role-name "$ROLE_NAME" \
  --assume-role-policy-document file://trust-policy.json || echo "Role already exists"

# Create and attach policy
echo "Creating IAM policy..."
aws iam create-policy \
  --policy-name $POLICY_NAME \
  --policy-document file://lambda-policy.json || echo "Policy already exists"

echo "Attaching policy to role..."
aws iam attach-role-policy \
  --role-name $ROLE_NAME \
  --policy-arn arn:aws:iam::$ACCOUNT_ID:policy/$POLICY_NAME

# Wait for role to be ready
echo "Waiting for IAM role to be ready..."
sleep 10

# Create deployment package
echo "Creating deployment package..."
zip -r lambda-deployment.zip lambda_function.py

# Create or update Lambda function
echo "Creating Lambda function..."
aws lambda create-function \
  --function-name $LAMBDA_FUNCTION_NAME \
  --runtime python3.9 \
  --role arn:aws:iam::$ACCOUNT_ID:role/$ROLE_NAME \
  --handler lambda_function.lambda_handler \
  --zip-file fileb://lambda-deployment.zip \
  --timeout 900 \
  --memory-size 3008 || \
aws lambda update-function-code \
  --function-name $LAMBDA_FUNCTION_NAME \
  --zip-file fileb://lambda-deployment.zip

# Add S3 trigger permission
echo "Adding S3 trigger permission..."
aws lambda add-permission \
  --function-name $LAMBDA_FUNCTION_NAME \
  --principal s3.amazonaws.com \
  --action lambda:InvokeFunction \
  --source-arn arn:aws:s3:::$SOURCE_BUCKET \
  --statement-id s3-trigger-permission || echo "Permission already exists"

# Create S3 event notification
echo "Creating S3 event notification..."
cat > notification-config.json << EOF
{
  "LambdaConfigurations": [
    {
      "Id": "video-processor-trigger",
      "LambdaFunctionArn": "arn:aws:lambda:$REGION:$ACCOUNT_ID:function:$LAMBDA_FUNCTION_NAME",
      "Events": ["s3:ObjectCreated:*"],
      "Filter": {
        "Key": {
          "FilterRules": [
            {
              "Name": "suffix",
              "Value": ".mp4"
            }
          ]
        }
      }
    }
  ]
}
EOF

aws s3api put-bucket-notification-configuration \
  --bucket $SOURCE_BUCKET \
  --notification-configuration file://notification-config.json

echo "Deployment completed successfully!"
echo "Lambda function: $LAMBDA_FUNCTION_NAME"
echo "Output bucket: $OUTPUT_BUCKET"
echo "The pipeline will now process video segments when new files are uploaded to $SOURCE_BUCKET"

# Cleanup
rm -f lambda-deployment.zip notification-config.json
#!/bin/bash

REGION="us-east-1"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
BUCKET_NAME="${UPLOAD_BUCKET:-YOUR_UPLOAD_BUCKET}"

# Update EventBridge rule for correct bucket name
aws events put-rule \
  --name VideoUploadRule \
  --event-pattern '{
    "source": ["aws.s3"],
    "detail-type": ["Object Created"],
    "detail": {
      "bucket": {
        "name": ["'$BUCKET_NAME'"]
      },
      "object": {
        "key": [{
          "suffix": ".mp4"
        }, {
          "suffix": ".mov"
        }, {
          "suffix": ".avi"
        }, {
          "suffix": ".mkv"
        }, {
          "suffix": ".webm"
        }]
      }
    }
  }' \
  --region $REGION

# Create targets file for proper JSON formatting
cat > targets.json << EOF
[
  {
    "Id": "1",
    "Arn": "arn:aws:states:$REGION:$ACCOUNT_ID:stateMachine:VideoProcessorStateMachine",
    "RoleArn": "arn:aws:iam::$ACCOUNT_ID:role/s3-stepfunction-role",
    "InputTransformer": {
      "InputPathsMap": {
        "bucket": "$.detail.bucket.name",
        "key": "$.detail.object.key"
      },
      "InputTemplate": "{\"videoKey\": \"<key>\", \"bucketName\": \"<bucket>\"}"
    }
  }
]
EOF

# Add Step Function as target
aws events put-targets \
  --rule VideoUploadRule \
  --targets file://targets.json \
  --region $REGION

# Enable EventBridge notifications on correct S3 bucket
aws s3api put-bucket-notification-configuration \
  --bucket $BUCKET_NAME \
  --notification-configuration '{
    "EventBridgeConfiguration": {}
  }'

echo "S3 trigger setup complete for bucket: $BUCKET_NAME"
echo "Upload a .mp4 file to s3://$BUCKET_NAME to test the pipeline"
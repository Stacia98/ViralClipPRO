#!/bin/bash

echo "Deploying Video to Audio Conversion Pipeline..."

# Create deployment package
echo "Creating deployment package..."
zip -r lambda-deployment.zip lambda_function.py

# Update Lambda function code
echo "Updating Lambda function..."
aws lambda update-function-code \
    --function-name video-to-audio-converter \
    --zip-file fileb://lambda-deployment.zip

# Configure S3 event trigger
echo "Configuring S3 event trigger..."
aws s3api put-bucket-notification-configuration \
    --bucket ${UPLOAD_BUCKET:-YOUR_UPLOAD_BUCKET} \
    --notification-configuration '{
        "LambdaConfigurations": [
            {
                "Id": "video-upload-trigger",
                "LambdaFunctionArn": "'$(aws lambda get-function --function-name video-to-audio-converter --query 'Configuration.FunctionArn' --output text)'",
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
    }'

echo "Deployment complete!"
echo "Upload a video file to s3://${UPLOAD_BUCKET:-YOUR_UPLOAD_BUCKET} to test the pipeline"
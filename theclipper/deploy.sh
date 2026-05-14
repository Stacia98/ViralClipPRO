#!/bin/bash

# Set variables
REGION="us-east-1"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REPO="video-processor"

echo "Deploying video processing pipeline..."

# Create S3 bucket for output videos
echo "Creating S3 bucket..."
aws s3 mb s3://${UPLOAD_BUCKET:-YOUR_UPLOAD_BUCKET} --region $REGION

# Create ECR repository
echo "Creating ECR repository..."
aws ecr create-repository --repository-name $ECR_REPO --region $REGION || true

# Get ECR login
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com

# Build and push Docker image
echo "Building Docker image..."
docker build -t $ECR_REPO .
docker tag $ECR_REPO:latest $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$ECR_REPO:latest
docker push $ACCOUNT_ID.dkr.ecr.$REGION.amazonaws.com/$ECR_REPO:latest

# Create CloudWatch log group
echo "Creating CloudWatch log group..."
aws logs create-log-group --log-group-name /ecs/video-processor --region $REGION || true

# Create ECS cluster
echo "Creating ECS cluster..."
aws ecs create-cluster --cluster-name video-processing-cluster --region $REGION

# Create IAM roles
echo "Creating IAM roles..."

# Step Function execution role
aws iam create-role --role-name stepFunctionVideoProcessorRole --assume-role-policy-document '{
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
}' || true

aws iam put-role-policy --role-name stepFunctionVideoProcessorRole --policy-name StepFunctionPolicy --policy-document file://iam-policies.json --query stepFunctionRole

# ECS task role
aws iam create-role --role-name videoProcessorTaskRole --assume-role-policy-document '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "ecs-tasks.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}' || true

aws iam put-role-policy --role-name videoProcessorTaskRole --policy-name VideoProcessorPolicy --policy-document file://iam-policies.json --query videoProcessorTaskRole

# Attach ECS execution role policy
aws iam attach-role-policy --role-name videoProcessorTaskRole --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy

# Update task definition with account ID
sed "s/ACCOUNT_ID/$ACCOUNT_ID/g; s/REGION/$REGION/g" ecs-task-definition.json > ecs-task-definition-updated.json

# Register ECS task definition
echo "Registering ECS task definition..."
aws ecs register-task-definition --cli-input-json file://ecs-task-definition-updated.json --region $REGION

# Create Step Function
echo "Creating Step Function..."
aws stepfunctions create-state-machine \
  --name VideoProcessorStateMachine \
  --definition file://step-function.json \
  --role-arn arn:aws:iam::$ACCOUNT_ID:role/stepFunctionVideoProcessorRole \
  --region $REGION

# Get default VPC and subnets for Step Function input
VPC_ID=$(aws ec2 describe-vpcs --filters "Name=is-default,Values=true" --query 'Vpcs[0].VpcId' --output text --region $REGION)
SUBNET_IDS=$(aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VPC_ID" --query 'Subnets[*].SubnetId' --output text --region $REGION)
SECURITY_GROUP=$(aws ec2 describe-security-groups --filters "Name=vpc-id,Values=$VPC_ID" "Name=group-name,Values=default" --query 'SecurityGroups[0].GroupId' --output text --region $REGION)

echo "Setup complete!"
echo "VPC ID: $VPC_ID"
echo "Subnets: $SUBNET_IDS"
echo "Security Group: $SECURITY_GROUP"
echo ""
echo "Next steps:"
echo "1. Configure S3 event notification on your upload bucket to trigger the Step Function"
echo "2. Test by uploading a video file"
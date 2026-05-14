import json
import boto3
import urllib.parse
import os
from datetime import datetime


def lambda_handler(event, context):
    stepfunctions = boto3.client('stepfunctions')

    # Environment variables - required for deployment
    AWS_ACCOUNT_ID = os.getenv('AWS_ACCOUNT_ID', 'YOUR_AWS_ACCOUNT_ID')
    AWS_REGION = os.getenv('AWS_REGION', 'us-east-1')
    STATE_MACHINE_NAME = 'AudioToSRTStateMachine'

    for record in event['Records']:
        bucket = record['s3']['bucket']['name']
        key = urllib.parse.unquote_plus(record['s3']['object']['key'])

        # Generate unique job name
        timestamp = datetime.now().strftime('%Y%m%d%H%M%S')
        job_name = f"transcribe-job-{timestamp}-{key.replace('/', '-').replace('.', '-')}"

        # Start Step Function execution
        response = stepfunctions.start_execution(
            stateMachineArn=f'arn:aws:states:{AWS_REGION}:{AWS_ACCOUNT_ID}:stateMachine:{STATE_MACHINE_NAME}',
            name=f"execution-{timestamp}",
            input=json.dumps({
                'jobName': job_name,
                'audioUri': f's3://{bucket}/{key}'
            })
        )

    return {
        'statusCode': 200,
        'body': json.dumps('Step Function triggered successfully')
    }

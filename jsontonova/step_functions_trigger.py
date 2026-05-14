import json
import boto3
import urllib.parse
import hashlib
import os

stepfunctions = boto3.client('stepfunctions')
sts = boto3.client('sts')


def lambda_handler(event, context):
    # Get AWS account ID
    aws_account_id = os.getenv('AWS_ACCOUNT_ID')
    if not aws_account_id:
        aws_account_id = sts.get_caller_identity()['Account']

    bucket = event['Records'][0]['s3']['bucket']['name']
    key = urllib.parse.unquote_plus(event['Records'][0]['s3']['object']['key'])

    # Create short execution name using hash
    key_hash = hashlib.md5(key.encode()).hexdigest()[:8]
    execution_name = f"exec-{key_hash}-{context.aws_request_id[:8]}"

    # Start Step Functions execution
    response = stepfunctions.start_execution(
        stateMachineArn=f'arn:aws:states:us-east-1:{aws_account_id}:stateMachine:nova-viral-moments-pipeline',
        name=execution_name,
        input=json.dumps({
            'bucket': bucket,
            'key': key
        })
    )

    return {'statusCode': 200, 'executionArn': response['executionArn']}

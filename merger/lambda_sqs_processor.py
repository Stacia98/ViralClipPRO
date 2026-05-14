import json
import boto3

lambda_client = boto3.client('lambda')

def lambda_handler(event, context):
    """Process SQS messages and trigger video processing"""
    
    for record in event['Records']:
        message = json.loads(record['body'])
        bucket = message['bucket']
        folder = message['folder']
        
        print(f"Processing delayed trigger for folder: {folder}")
        
        # Trigger the container function
        payload = {
            "Records": [{
                "s3": {
                    "bucket": {"name": bucket},
                    "object": {"key": f"{folder}/trigger"}
                }
            }]
        }
        
        lambda_client.invoke(
            FunctionName='video-processor-container',
            InvocationType='Event',
            Payload=json.dumps(payload)
        )
    
    return {'statusCode': 200, 'body': 'SQS messages processed'}
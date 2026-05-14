import json
import boto3
import os
from datetime import datetime, timezone, timedelta

s3 = boto3.client('s3')
lambda_client = boto3.client('lambda')


def lambda_handler(event, context):
    """Check all folders and trigger processing if 2+ minutes since last upload"""

    bucket = os.getenv('VIRAL_CLIPS_BUCKET', 'your-clips-bucket')

    # List all folders
    response = s3.list_objects_v2(Bucket=bucket, Delimiter='/')

    for prefix in response.get('CommonPrefixes', []):
        folder_name = prefix['Prefix'].rstrip('/')

        # List files in folder
        folder_response = s3.list_objects_v2(
            Bucket=bucket, Prefix=f"{folder_name}/")

        if 'Contents' not in folder_response:
            continue

        # Find video files and latest upload time
        video_files = [obj for obj in folder_response['Contents']
                       if obj['Key'].lower().endswith(('.mp4', '.mov', '.avi', '.mkv'))]

        if len(video_files) < 2:  # Need at least 2 files to merge
            continue

        latest_time = max(obj['LastModified'] for obj in video_files)
        time_since_last = datetime.now(timezone.utc) - latest_time

        # If 1+ minute since last upload, trigger processing
        if time_since_last.total_seconds() >= 60:
            print(
                f"Triggering processing for {folder_name} (last upload {time_since_last.total_seconds():.0f}s ago)")

            # Trigger container function
            payload = {
                "Records": [{
                    "s3": {
                        "bucket": {"name": bucket},
                        "object": {"key": f"{folder_name}/{video_files[0]['Key'].split('/')[-1]}"}
                    }
                }]
            }

            lambda_client.invoke(
                FunctionName='video-processor-container',
                InvocationType='Event',
                Payload=json.dumps(payload)
            )

    return {'statusCode': 200, 'body': 'Scheduler completed'}

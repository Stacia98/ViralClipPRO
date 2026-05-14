import json
import boto3
from urllib.parse import unquote_plus

s3 = boto3.client('s3')


def lambda_handler(event, context):
    try:
        # Parse S3 event
        bucket = event['Records'][0]['s3']['bucket']['name']
        key = unquote_plus(event['Records'][0]['s3']['object']['key'])

        print(f"Processing file: {key} from bucket: {bucket}")

        # Extract folder name from key
        folder_name = key.split(
            '/')[0] if '/' in key else key.replace('.mp4', '')

        # List all video segments in the folder
        response = s3.list_objects_v2(
            Bucket=bucket,
            Prefix=f"{folder_name}/",
            Delimiter='/'
        )

        if 'Contents' not in response:
            print("No files found in folder")
            return {'statusCode': 200, 'body': 'No files found'}

        # Filter video files and sort them
        video_files = [obj['Key'] for obj in response['Contents']
                       if obj['Key'].lower().endswith(('.mp4', '.mov', '.avi', '.mkv'))]
        video_files.sort()

        print(f"Found {len(video_files)} video files: {video_files}")

        if not video_files:
            print("No video files found")
            return {'statusCode': 200, 'body': 'No video files found'}

        # Simulate processing
        print(
            f"Would process {len(video_files)} video segments from folder: {folder_name}")
        print("Processing steps would be:")
        print("1. Download video segments")
        print("2. Merge videos using FFmpeg")
        print("3. Create YouTube format (16:9)")
        print("4. Create TikTok format (9:16)")
        print("5. Upload to output bucket")

        # Create a simple text file as output to show the pipeline works
        output_bucket = os.getenv('OUTPUT_BUCKET', 'your-output-bucket')

        # Create processing log
        log_content = f"""Video Processing Log
Folder: {folder_name}
Input Files: {len(video_files)}
Files: {', '.join(video_files)}
Status: Simulated Processing Complete
Timestamp: {context.aws_request_id}

Note: This is a test run. FFmpeg processing would happen here.
"""

        # Upload log to output bucket
        s3.put_object(
            Bucket=output_bucket,
            Key=f"{folder_name}/processing_log.txt",
            Body=log_content,
            ContentType='text/plain'
        )

        print(
            f"Processing log uploaded to s3://{output_bucket}/{folder_name}/processing_log.txt")

        return {
            'statusCode': 200,
            'body': json.dumps({
                'message': f'Successfully simulated processing of {len(video_files)} segments from {folder_name}',
                'files_processed': video_files,
                'output_location': f"s3://{output_bucket}/{folder_name}/processing_log.txt"
            })
        }

    except Exception as e:
        print(f"Error: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps(f'Error: {str(e)}')
        }

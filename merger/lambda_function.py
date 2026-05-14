import json
import boto3
import os
import tempfile
import subprocess
from urllib.parse import unquote_plus
from datetime import datetime

s3 = boto3.client('s3')


def run_ffmpeg_command(cmd):
    """Run FFmpeg command"""
    result = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if result.returncode != 0:
        raise Exception(f"FFmpeg failed: {result.stderr}")
    return result.returncode


def lambda_handler(event, context):
    try:
        # Parse S3 event
        bucket = event['Records'][0]['s3']['bucket']['name']
        key = unquote_plus(event['Records'][0]['s3']['object']['key'])

        # Extract folder name from key
        folder_name = key.split('/')[0] if '/' in key else key

        # List all video segments in the folder
        response = s3.list_objects_v2(
            Bucket=bucket,
            Prefix=f"{folder_name}/",
            Delimiter='/'
        )

        if 'Contents' not in response:
            return {'statusCode': 200, 'body': 'No files found'}

        # Filter video files and sort them
        video_files = [obj['Key'] for obj in response['Contents']
                       if obj['Key'].lower().endswith(('.mp4', '.mov', '.avi', '.mkv'))]
        video_files.sort()

        if not video_files:
            return {'statusCode': 200, 'body': 'No video files found'}

        # Check if we should wait (last upload was less than 2 minutes ago)
        import datetime
        latest_time = max(obj['LastModified'] for obj in response['Contents']
                          if obj['Key'].lower().endswith(('.mp4', '.mov', '.avi', '.mkv')))
        time_since_last = datetime.datetime.now(
            datetime.timezone.utc) - latest_time

        # Calculate intelligent delay based on upload pattern
        num_files = len(video_files)
        oldest_time = min(obj['LastModified'] for obj in response['Contents']
                          if obj['Key'].lower().endswith(('.mp4', '.mov', '.avi', '.mkv')))
        upload_duration = (latest_time - oldest_time).total_seconds()

        # If files are still being uploaded (last upload < 30s), wait proportionally
        if time_since_last.total_seconds() < 30:
            # Calculate delay: if uploads took 2 minutes, wait 2 minutes; minimum 30s, max 3 minutes
            delay_seconds = max(30, min(180, int(upload_duration) + 30))

            sqs = boto3.client('sqs')
            queue_url = os.getenv(
                'DELAY_QUEUE_URL', 'https://sqs.us-east-1.amazonaws.com/YOUR_ACCOUNT_ID/video-processing-delay-queue')
            sqs.send_message(
                QueueUrl=queue_url,
                MessageBody=json.dumps(
                    {'bucket': bucket, 'folder': folder_name}),
                DelaySeconds=delay_seconds
            )
            print(
                f"Queued for processing in {delay_seconds}s. {num_files} files, upload duration: {upload_duration:.0f}s, last upload: {time_since_last.total_seconds():.0f}s ago")
            return {'statusCode': 200, 'body': f'Queued for delayed processing ({delay_seconds}s)'}

        # Download video segments to temp directory
        temp_dir = tempfile.mkdtemp()
        local_files = []

        for i, video_file in enumerate(video_files):
            local_path = f"{temp_dir}/segment_{i:03d}.mp4"
            s3.download_file(bucket, video_file, local_path)
            local_files.append(local_path)

        # Create file list for FFmpeg
        file_list_path = f"{temp_dir}/file_list.txt"
        with open(file_list_path, 'w') as f:
            for file_path in local_files:
                f.write(f"file '{file_path}'\n")

        # Merge videos and create both formats
        merged_video = f"{temp_dir}/merged.mp4"
        youtube_video = f"{temp_dir}/youtube_{folder_name}.mp4"
        tiktok_video = f"{temp_dir}/tiktok_{folder_name}.mp4"

        # Set PATH for FFmpeg
        os.environ['PATH'] = '/opt/bin:/usr/bin:' + os.environ.get('PATH', '')

        # Merge all segments
        merge_cmd = f"ffmpeg -f concat -safe 0 -i {file_list_path} -c copy {merged_video}"
        run_ffmpeg_command(merge_cmd)

        # Create 16:9 format (YouTube)
        youtube_cmd = f"ffmpeg -i {merged_video} -vf 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2' -c:a copy {youtube_video}"
        run_ffmpeg_command(youtube_cmd)

        # Create 9:16 format (TikTok) - crop and zoom to fill
        tiktok_cmd = f"ffmpeg -i {merged_video} -vf 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920' -c:a copy {tiktok_video}"
        run_ffmpeg_command(tiktok_cmd)

        # Upload to output bucket
        output_bucket = os.getenv('OUTPUT_BUCKET', 'your-output-bucket')
        s3.upload_file(youtube_video, output_bucket,
                       f"{folder_name}/youtube_{folder_name}.mp4")
        s3.upload_file(tiktok_video, output_bucket,
                       f"{folder_name}/tiktok_{folder_name}.mp4")

        # Cleanup
        for file_path in local_files + [merged_video, youtube_video, tiktok_video, file_list_path]:
            if os.path.exists(file_path):
                os.remove(file_path)
        os.rmdir(temp_dir)

        return {
            'statusCode': 200,
            'body': json.dumps(f'Successfully processed {len(video_files)} segments from {folder_name}')
        }

    except Exception as e:
        print(f"Error: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps(f'Error: {str(e)}')
        }

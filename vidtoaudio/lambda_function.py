import json
import boto3
import subprocess
import os
import tempfile
from urllib.parse import unquote_plus

s3 = boto3.client('s3')

def lambda_handler(event, context):
    print(f"Lambda triggered with event: {json.dumps(event)}")
    
    # Get bucket and object key from S3 event
    bucket = event['Records'][0]['s3']['bucket']['name']
    key = unquote_plus(event['Records'][0]['s3']['object']['key'])
    
    print(f"Processing file: {key} from bucket: {bucket}")
    
    # Skip if not a video file
    video_extensions = ['.mp4', '.avi', '.mov', '.mkv', '.wmv', '.flv', '.webm']
    if not any(key.lower().endswith(ext) for ext in video_extensions):
        print(f"File {key} is not a video file, skipping")
        return {'statusCode': 200, 'body': 'Not a video file, skipping'}
    
    try:
        # Create temporary directories
        with tempfile.TemporaryDirectory() as temp_dir:
            input_path = os.path.join(temp_dir, 'input_video')
            output_path = os.path.join(temp_dir, 'output_audio.mp3')
            
            # Download video from S3
            print(f"Downloading {key} from S3...")
            s3.download_file(bucket, key, input_path)
            print(f"Download completed. File size: {os.path.getsize(input_path)} bytes")
            
            # Convert video to audio using FFmpeg
            print("Starting FFmpeg conversion...")
            cmd = [
                '/opt/bin/ffmpeg',
                '-i', input_path,
                '-vn',  # No video
                '-acodec', 'mp3',
                '-ab', '192k',  # Audio bitrate
                '-ar', '44100',  # Sample rate
                '-y',  # Overwrite output file
                output_path
            ]
            
            print(f"FFmpeg command: {' '.join(cmd)}")
            result = subprocess.run(cmd, capture_output=True, text=True)
            
            print(f"FFmpeg return code: {result.returncode}")
            print(f"FFmpeg stdout: {result.stdout}")
            print(f"FFmpeg stderr: {result.stderr}")
            
            if result.returncode != 0:
                raise Exception(f"FFmpeg failed: {result.stderr}")
            
            # Generate output key (replace extension with .mp3)
            output_key = os.path.splitext(key)[0] + '.mp3'
            print(f"Output key: {output_key}")
            
            # Upload audio to destination bucket
            print(f"Uploading {output_key} to audio bucket...")
            s3.upload_file(output_path, os.environ.get('AUDIO_BUCKET', 'YOUR_AUDIO_BUCKET'), output_key)
            print(f"Upload completed successfully")
            
            return {
                'statusCode': 200,
                'body': json.dumps(f'Successfully converted {key} to {output_key}')
            }
            
    except Exception as e:
        print(f"Error processing {key}: {str(e)}")
        import traceback
        print(f"Full traceback: {traceback.format_exc()}")
        return {
            'statusCode': 500,
            'body': json.dumps(f'Error processing {key}: {str(e)}')
        }
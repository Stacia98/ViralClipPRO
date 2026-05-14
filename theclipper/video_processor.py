import os
import json
import boto3
import ffmpeg
import time
from pathlib import Path

def main():
    s3 = boto3.client('s3')
    
    video_key = os.environ['VIDEO_KEY']
    upload_bucket = os.environ.get('UPLOAD_BUCKET', 'YOUR_UPLOAD_BUCKET')
    transcript_bucket = os.environ['TRANSCRIPT_BUCKET']
    output_bucket = os.environ['OUTPUT_BUCKET']
    
    # Download video
    video_name = Path(video_key).stem
    local_video = f"/tmp/{Path(video_key).name}"
    s3.download_file(upload_bucket, video_key, local_video)
    
    # Poll for transcript with 15-minute timeout
    max_wait_time = 15 * 60  # 15 minutes
    poll_interval = 30  # 30 seconds
    start_time = time.time()
    
    transcript = None
    transcript_key = None
    
    print(f"Polling for transcript for {video_name}...")
    
    while time.time() - start_time < max_wait_time:
        # List all files containing video name in transcript bucket (.srt files only)
        try:
            response = s3.list_objects_v2(Bucket=transcript_bucket)
            if 'Contents' in response:
                for obj in response['Contents']:
                    if video_name in obj['Key'] and obj['Key'].endswith('.srt'):
                        try:
                            transcript_obj = s3.get_object(Bucket=transcript_bucket, Key=obj['Key'])
                            transcript = json.loads(transcript_obj['Body'].read())
                            transcript_key = obj['Key']
                            print(f"Found transcript: {transcript_key}")
                            break
                        except Exception as e:
                            print(f"Error reading transcript {obj['Key']}: {e}")
                            continue
            
            if transcript:
                break
                
        except Exception as e:
            print(f"Error listing transcript bucket: {e}")
        
        print(f"Transcript not found yet, waiting {poll_interval} seconds...")
        time.sleep(poll_interval)
    
    if not transcript:
        elapsed_time = time.time() - start_time
        print(f"No transcript found for {video_name} after {elapsed_time:.1f} seconds")
        return
    
    # Process clips - handle different transcript formats
    output_folder = f"{video_name}/"
    
    # Handle different transcript formats
    segments = []
    if 'segments' in transcript:
        segments = transcript['segments']
    elif 'moments' in transcript:
        # Convert moments format to segments format
        for moment in transcript['moments']:
            start_str = moment.get('start', '00:00:00.000')
            end_str = moment.get('end', '00:00:10.000')
            
            # Convert time format "00:00:02.000" to seconds
            def time_to_seconds(time_str):
                parts = time_str.split(':')
                hours = int(parts[0])
                minutes = int(parts[1])
                seconds = float(parts[2])
                return hours * 3600 + minutes * 60 + seconds
            
            start_time = time_to_seconds(start_str)
            end_time = time_to_seconds(end_str)
            
            segments.append({
                'start': start_time,
                'end': end_time
            })
    
    if not segments:
        print(f"No segments found in transcript {transcript_key}")
        return
    
    print(f"Processing {len(segments)} segments...")
    
    for i, segment in enumerate(segments):
        start_time = segment.get('start', 0)
        end_time = segment.get('end', start_time + 10)
        
        clip_name = f"clip_{i+1:03d}.mp4"
        local_clip = f"/tmp/{clip_name}"
        
        try:
            # Cut video segment
            (
                ffmpeg
                .input(local_video, ss=start_time, t=end_time-start_time)
                .output(local_clip, vcodec='libx264', acodec='aac')
                .overwrite_output()
                .run(quiet=True)
            )
            
            # Upload clip
            s3.upload_file(local_clip, output_bucket, f"{output_folder}{clip_name}")
            os.remove(local_clip)
            print(f"Created clip {i+1}/{len(segments)}: {clip_name}")
            
        except Exception as e:
            print(f"Error processing clip {i+1}: {e}")
            continue
    
    # Cleanup
    os.remove(local_video)
    print(f"Successfully processed {len(segments)} clips for {video_name}")

if __name__ == "__main__":
    main()
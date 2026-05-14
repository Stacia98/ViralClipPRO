import json
import boto3
import urllib.parse
from datetime import timedelta

def lambda_handler(event, context):
    s3 = boto3.client('s3')
    transcribe = boto3.client('transcribe')
    
    # Get transcription job name from event
    job_name = event['TranscriptionJobName']
    
    # Get transcription job details
    response = transcribe.get_transcription_job(TranscriptionJobName=job_name)
    transcript_uri = response['TranscriptionJob']['Transcript']['TranscriptFileUri']
    
    # Parse S3 URI
    parsed_uri = urllib.parse.urlparse(transcript_uri)
    bucket = parsed_uri.netloc
    key = parsed_uri.path.lstrip('/')
    
    # Get transcript JSON
    transcript_obj = s3.get_object(Bucket=bucket, Key=key)
    transcript_data = json.loads(transcript_obj['Body'].read())
    
    # Convert to SRT
    srt_content = convert_to_srt(transcript_data)
    
    # Save to SRT bucket
    srt_key = f"{job_name}.srt"
    s3.put_object(
        Bucket=os.environ.get('SRT_BUCKET', 'YOUR_SRT_BUCKET'),
        Key=srt_key,
        Body=srt_content,
        ContentType='text/plain'
    )
    
    return {
        'statusCode': 200,
        'body': json.dumps(f'SRT file saved: {srt_key}')
    }

def convert_to_srt(transcript_data):
    items = transcript_data['results']['items']
    srt_entries = []
    entry_num = 1
    
    current_start = None
    current_end = None
    current_text = []
    
    for item in items:
        if item['type'] == 'pronunciation':
            start_time = float(item['start_time'])
            end_time = float(item['end_time'])
            word = item['alternatives'][0]['content']
            
            if current_start is None:
                current_start = start_time
            
            current_text.append(word)
            current_end = end_time
            
            # Create subtitle every 5 seconds or 10 words
            if (end_time - current_start >= 5.0) or (len(current_text) >= 10):
                srt_entries.append(format_srt_entry(entry_num, current_start, current_end, ' '.join(current_text)))
                entry_num += 1
                current_start = None
                current_text = []
    
    # Add remaining text
    if current_text:
        srt_entries.append(format_srt_entry(entry_num, current_start, current_end, ' '.join(current_text)))
    
    return '\n\n'.join(srt_entries)

def format_srt_entry(entry_num, start_time, end_time, text):
    start_td = timedelta(seconds=start_time)
    end_td = timedelta(seconds=end_time)
    
    start_str = str(start_td).split('.')[0] + ',000'
    end_str = str(end_td).split('.')[0] + ',000'
    
    return f"{entry_num}\n{start_str} --> {end_str}\n{text}"
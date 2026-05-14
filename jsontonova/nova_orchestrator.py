import json
import boto3
import urllib.parse
import re
import os

s3 = boto3.client('s3')
bedrock = boto3.client('bedrock-runtime', region_name='us-east-1')

# Environment variables - required for deployment
PROMPTS_BUCKET = os.getenv('PROMPTS_BUCKET', 'your-prompts-bucket')


def extract_user_id(filename):
    try:
        # Handle transcribe job format: transcribe-job-TIMESTAMP-uploads-USERID-FOLDER-mp3.json
        if filename.startswith('transcribe-job-'):
            match = re.search(
                r'transcribe-job-\d+-uploads-(\d{13})-', filename)
            return match.group(1) if match else None
        # Handle direct uploads format: uploads-USERID-FOLDER
        else:
            match = re.search(r'uploads-(\d{13})-', filename)
            return match.group(1) if match else None
    except:
        return None


def get_user_preferences(user_id):
    if not user_id:
        return None
    try:
        response = s3.list_objects_v2(
            Bucket=PROMPTS_BUCKET,
            Prefix=f'{user_id}-',
            Delimiter='/'
        )
        if 'CommonPrefixes' not in response:
            return None
        folder_path = response['CommonPrefixes'][0]['Prefix']
        prefs_response = s3.get_object(
            Bucket=PROMPTS_BUCKET,
            Key=f'{folder_path}prompts.json'
        )
        prefs = json.loads(prefs_response['Body'].read())
        prompts = prefs.get('prompts', [])[:3]
        return [p.strip()[:200] for p in prompts if isinstance(p, str) and p.strip()]
    except:
        return None


def get_semantic_moments(transcript_text, criteria):
    if isinstance(criteria, str) and " AND " in criteria:
        criteria_list = criteria.split(" AND ")
    else:
        criteria_list = [criteria] if isinstance(criteria, str) else criteria

    # Extract first 200 words for Nova to work with
    words = transcript_text.split()[:200]
    sample_text = ' '.join(words)

    prompt = f"""Find 3-5 COMPLETE THOUGHTS or IDEAS in this transcript that would make compelling viral moments. Each should:

1. Express a complete, self-contained idea that doesn't need additional context
2. Match ONE of these criteria:

{chr(10).join([f"{i+1}. {crit.strip()}" for i, crit in enumerate(criteria_list)])}

TRANSCRIPT: {sample_text}

IMPORTANT: Identify the COMPLETE THOUGHT/STORY, not just a short phrase. Copy the full idea as it appears in the transcript.

Format:
- "complete thought or story from transcript" - matches criterion X: why it's viral-worthy

Focus on complete ideas that tell a full story or express a complete concept."""

    try:
        response = bedrock.invoke_model(
            modelId='amazon.nova-pro-v1:0',
            body=json.dumps({
                "messages": [{"role": "user", "content": [{"text": prompt}]}],
                "inferenceConfig": {"maxTokens": 800, "temperature": 0.2}
            })
        )
        result = json.loads(response['body'].read())
        output = result['output']['message']['content'][0]['text']

        moments = []
        for line in output.split('\n'):
            if line.strip().startswith('-'):
                parts = line.strip()[1:].split(' - ', 1)
                if len(parts) == 2:
                    anchor = parts[0].strip().strip('"')
                    reason = parts[1].strip()
                    moments.append({"anchor": anchor, "reason": reason})

        return moments[:5]
    except Exception as e:
        print(f"Error getting semantic moments: {e}")
        return []


def lambda_handler(event, context):
    # Handle both S3 trigger and Step Function input
    if 'Records' in event:
        bucket = event['Records'][0]['s3']['bucket']['name']
        key = urllib.parse.unquote_plus(
            event['Records'][0]['s3']['object']['key'])
    else:
        bucket = event['bucket']
        key = event['key']

    user_id = extract_user_id(key)
    user_prompts = get_user_preferences(user_id)

    criteria = " AND ".join(
        user_prompts) if user_prompts else "Emotionally engaging, relatable, surprising, or motivational content"

    # Load content (SRT or JSON)
    response = s3.get_object(Bucket=bucket, Key=key)

    if key.lower().endswith('.srt'):
        # Handle SRT files
        srt_content = response['Body'].read().decode('utf-8')
        # Extract text from SRT for Nova analysis
        import re
        text_blocks = re.findall(
            r'\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}\s*\n(.+?)(?=\n\n|\n\d+\n|$)', srt_content, re.DOTALL)
        transcript_text = ' '.join(
            [block.strip().replace('\n', ' ') for block in text_blocks])
    else:
        # Handle JSON files (legacy)
        content = json.loads(response['Body'].read())
        if 'results' in content and 'transcripts' in content['results']:
            transcript_text = content['results']['transcripts'][0]['transcript']
        else:
            transcript_text = json.dumps(content)[:5000]  # Fallback

    moments = get_semantic_moments(transcript_text, criteria)
    print(
        f"Nova found {len(moments)} semantic moments: {[m.get('anchor', 'N/A') for m in moments]}")

    return {
        'statusCode': 200,
        'bucket': bucket,
        'key': key,
        'user_id': user_id,
        'criteria': criteria,
        'semantic_moments': moments
    }

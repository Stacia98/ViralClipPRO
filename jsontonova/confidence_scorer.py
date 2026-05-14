import json
import boto3
import os

s3 = boto3.client('s3')

# Environment variables - required for deployment
OUTPUT_BUCKET = os.getenv('OUTPUT_BUCKET', 'your-output-bucket')


def format_timestamp(seconds_str):
    """Convert seconds to HH:MM:SS.mmm format"""
    try:
        seconds = float(seconds_str)
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = seconds % 60
        return f"{hours:02d}:{minutes:02d}:{secs:06.3f}"
    except:
        return "00:00:00.000"


def calculate_confidence_score(moment, criteria):
    """Calculate confidence score based on multiple factors"""
    score = 5.0  # Base score

    # Duration scoring (optimal 10-20 seconds)
    duration = moment.get('duration', 0)
    if 10 <= duration <= 20:
        score += 1.5
    elif 7 <= duration <= 30:
        score += 0.5

    # Text quality scoring
    text = moment.get('text', '')
    if len(text) > 20:  # Substantial content
        score += 0.5
    if any(word in text.lower() for word in ['!', '?', 'amazing', 'incredible', 'never', 'always']):
        score += 0.5  # Emotional indicators

    # Reason quality (from semantic analysis)
    reason = moment.get('reason', '')
    if len(reason) > 10:
        score += 0.5

    # Criteria alignment - Nova AI already handles this in reasoning
    # The 'reason' field contains Nova's analysis of how the moment matches user criteria
    # No additional keyword matching needed since Nova is semantically aware

    return min(score, 10.0)


def rank_and_select_moments(moments, criteria, max_moments=3):
    """Rank moments by confidence and select top ones"""
    scored_moments = []

    for moment in moments:
        confidence = calculate_confidence_score(moment, criteria)
        scored_moments.append({
            **moment,
            'confidence_score': confidence
        })

    # Sort by confidence score and limit to max 3
    ranked = sorted(
        scored_moments, key=lambda x: x['confidence_score'], reverse=True)

    # Select top 3 moments above threshold
    selected = []
    for moment in ranked[:3]:  # Hard limit to 3
        if moment['confidence_score'] >= 5.0:  # Lower threshold
            selected.append(moment)

    return selected


def format_final_output(moments, video_id):
    """Format final JSON output"""
    output = {
        "video_id": video_id,
        "moments": []
    }

    for moment in moments:
        # Create title from first 50 chars
        title = moment['text'][:50]
        if len(moment['text']) > 50:
            title += "..."

        output["moments"].append({
            "start": format_timestamp(moment['start']),
            "end": format_timestamp(moment['end']),
            "title": title,
            "reason": moment['reason']
        })

    return output


def lambda_handler(event, context):
    validated_moments = event.get('validated_moments', [])
    criteria = event.get('criteria', '')
    key = event.get('key', '')

    print(f"Scoring {len(validated_moments)} validated moments")

    # Rank and select top moments
    final_moments = rank_and_select_moments(validated_moments, criteria)
    print(f"Selected {len(final_moments)} final moments")

    # Format output
    video_id = key.replace('.json', '')
    output_data = format_final_output(final_moments, video_id)

    # Save to S3
    output_key = key.replace('.json', '_viral_moments.json')
    s3.put_object(
        Bucket=OUTPUT_BUCKET,
        Key=output_key,
        Body=json.dumps(output_data, indent=2),
        ContentType='application/json'
    )

    print(f"Saved output to s3://{OUTPUT_BUCKET}/{output_key}")

    return {
        'statusCode': 200,
        'output_location': f's3://{OUTPUT_BUCKET}/{output_key}',
        'moments_count': len(final_moments)
    }

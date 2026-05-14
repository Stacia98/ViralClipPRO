import json
import re
import boto3
from difflib import SequenceMatcher

def similarity(a, b):
    return SequenceMatcher(None, a.lower(), b.lower()).ratio()

def parse_srt_content(srt_text):
    """Parse SRT content into structured subtitles"""
    subtitles = []
    blocks = re.split(r'\n\s*\n', srt_text.strip())
    
    for block in blocks:
        lines = block.strip().split('\n')
        if len(lines) >= 3:
            try:
                # Parse timestamp line (format: 00:00:01,279 --> 00:00:03,140)
                time_match = re.match(r'(\d{2}:\d{2}:\d{2},\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2},\d{3})', lines[1])
                if time_match:
                    start_time = time_match.group(1).replace(',', '.')
                    end_time = time_match.group(2).replace(',', '.')
                    text = ' '.join(lines[2:])
                    
                    subtitles.append({
                        'index': int(lines[0]),
                        'start': start_time,
                        'end': end_time,
                        'text': text.strip()
                    })
            except:
                continue
    
    return subtitles

def find_anchor_in_srt(subtitles, anchor_phrase, threshold=0.4):
    """Find subtitle containing anchor phrase"""
    best_match = None
    best_score = 0
    
    for i, subtitle in enumerate(subtitles):
        score = similarity(anchor_phrase, subtitle['text'])
        if score > best_score and score >= threshold:
            best_score = score
            best_match = {
                'index': i,
                'subtitle': subtitle,
                'score': score
            }
    
    return best_match

def find_complete_thought_boundaries(subtitles, anchor_index, min_duration=8):
    """Find complete sentence containing the anchor with minimum duration"""
    # Find the sentence that contains the anchor
    sentence_start = anchor_index
    sentence_end = anchor_index
    
    # Find sentence start (go back to capital letter after punctuation)
    while sentence_start > 0:
        current_text = subtitles[sentence_start]['text'].strip()
        prev_text = subtitles[sentence_start - 1]['text'].strip()
        
        if (current_text and current_text[0].isupper() and 
            prev_text and prev_text[-1] in '.!?'):
            break
        sentence_start -= 1
    
    # Find sentence end (go forward to punctuation)
    while sentence_end < len(subtitles) - 1:
        current_text = subtitles[sentence_end]['text'].strip()
        if current_text and current_text[-1] in '.!?':
            break
        sentence_end += 1
    
    # Check if this complete sentence meets minimum duration
    start_time = time_to_seconds(subtitles[sentence_start]['start'])
    end_time = time_to_seconds(subtitles[sentence_end]['end'])
    duration = end_time - start_time
    
    # If sentence is too short, include adjacent sentences
    if duration < min_duration:
        # Try to include previous sentence
        if sentence_start > 0:
            prev_sentence_start = sentence_start - 1
            while prev_sentence_start > 0:
                prev_text = subtitles[prev_sentence_start - 1]['text'].strip()
                if prev_text and prev_text[-1] in '.!?':
                    break
                prev_sentence_start -= 1
            sentence_start = prev_sentence_start
        
        # If still too short, include next sentence
        start_time = time_to_seconds(subtitles[sentence_start]['start'])
        duration = end_time - start_time
        
        if duration < min_duration and sentence_end < len(subtitles) - 1:
            next_sentence_end = sentence_end + 1
            while next_sentence_end < len(subtitles) - 1:
                current_text = subtitles[next_sentence_end]['text'].strip()
                if current_text and current_text[-1] in '.!?':
                    break
                next_sentence_end += 1
            sentence_end = next_sentence_end
    
    return sentence_start, sentence_end

def time_to_seconds(time_str):
    """Convert HH:MM:SS.mmm to seconds"""
    try:
        parts = time_str.split(':')
        hours = int(parts[0])
        minutes = int(parts[1])
        seconds = float(parts[2])
        return hours * 3600 + minutes * 60 + seconds
    except:
        return 0

def lambda_handler(event, context):
    semantic_moments = event["semantic_moments"]
    bucket = event["bucket"]
    key = event["key"]

    s3 = boto3.client("s3")
    
    # Load SRT content
    srt_obj = s3.get_object(Bucket=bucket, Key=key)
    srt_content = srt_obj["Body"].read().decode('utf-8')
    
    # Parse SRT into subtitles
    subtitles = parse_srt_content(srt_content)
    print(f"Parsed {len(subtitles)} subtitles from SRT")

    resolved = []

    for moment in semantic_moments:
        anchor = moment["anchor"]
        reason = moment.get("reason", "")
        
        print(f"Looking for anchor: '{anchor}'")

        # Find anchor in subtitles
        anchor_match = find_anchor_in_srt(subtitles, anchor)
        if not anchor_match:
            print(f"No match found for: '{anchor}'")
            continue
        
        print(f"Found match with score {anchor_match['score']:.2f} in subtitle {anchor_match['index']}")

        # Find complete thought boundaries
        start_idx, end_idx = find_complete_thought_boundaries(subtitles, anchor_match['index'])
        
        # Calculate timing and text
        start_time = time_to_seconds(subtitles[start_idx]['start'])
        end_time = time_to_seconds(subtitles[end_idx]['end'])
        duration = end_time - start_time
        
        # Combine text from all subtitles in range
        combined_text = ' '.join([subtitles[i]['text'] for i in range(start_idx, end_idx + 1)])

        resolved.append({
            "anchor": anchor,
            "reason": reason,
            "start": str(start_time),
            "end": str(end_time),
            "duration": duration,
            "text": combined_text,
        })
        print(f"Resolved moment: {duration:.1f}s, subtitles {start_idx}-{end_idx}")

    print(f"Successfully resolved {len(resolved)} moments")
    return {
        **event,
        "resolved_moments": resolved,
    }
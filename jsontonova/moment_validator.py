import json

def validate_duration(moments, min_duration=5, max_duration=35):
    """Filter moments by duration with more lenient limits"""
    valid_moments = []
    
    for moment in moments:
        try:
            duration = moment.get('duration', 0)
            
            if min_duration <= duration <= max_duration:
                valid_moments.append(moment)
            else:
                print(f"Rejected moment '{moment.get('anchor', 'N/A')}': duration {duration:.1f}s")
                
        except Exception as e:
            print(f"Error validating duration: {e}")
    
    return valid_moments

def remove_overlaps(moments):
    """Remove overlapping moments, keeping earlier ones"""
    if not moments:
        return moments
    
    # Sort by start time
    sorted_moments = sorted(moments, key=lambda x: float(x['start']))
    non_overlapping = [sorted_moments[0]]
    
    for moment in sorted_moments[1:]:
        current_start = float(moment['start'])
        current_end = float(moment['end'])
        
        has_overlap = False
        for existing in non_overlapping:
            existing_start = float(existing['start'])
            existing_end = float(existing['end'])
            
            # Check for actual overlap (not just proximity)
            if (current_start < existing_end and current_end > existing_start):
                overlap_duration = min(current_end, existing_end) - max(current_start, existing_start)
                if overlap_duration > 1.0:  # Only reject if overlap > 1 second
                    print(f"Rejected overlapping moment: '{moment.get('anchor', 'N/A')}' (overlap: {overlap_duration:.1f}s)")
                    has_overlap = True
                    break
        
        if not has_overlap:
            non_overlapping.append(moment)
    
    return non_overlapping

def validate_context_completeness(moments):
    """Check if moments contain complete thoughts"""
    valid_moments = []
    
    for moment in moments:
        text = moment.get('text', '').strip()
        
        # Basic completeness checks
        if not text:
            continue
            
        # Check if starts/ends mid-word (basic check)
        if text[0].islower() and not text.startswith(('and', 'but', 'or', 'so', 'the', 'a', 'an')):
            print(f"Warning: Moment may start mid-sentence: '{text[:30]}...'")
        
        # Check if ends abruptly (no punctuation and doesn't end with complete word)
        if not text.endswith(('.', '!', '?', ',')) and len(text) > 10:
            print(f"Warning: Moment may end abruptly: '...{text[-30:]}'")
        
        valid_moments.append(moment)
    
    return valid_moments

def lambda_handler(event, context):
    resolved_moments = event.get('resolved_moments', [])
    
    print(f"Validating {len(resolved_moments)} resolved moments")
    
    # Only filter by minimum duration (5 seconds)
    valid_moments = []
    for moment in resolved_moments:
        duration = moment.get('duration', 0)
        if duration >= 5:
            valid_moments.append(moment)
        else:
            print(f"Rejected moment '{moment.get('anchor', 'N/A')}': too short ({duration:.1f}s)")
    
    print(f"After validation: {len(valid_moments)} moments")
    
    return {
        **event,
        'validated_moments': valid_moments
    }
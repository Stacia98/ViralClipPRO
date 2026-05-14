// Secure API service for Video AI Studio
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

// Upload video to backend (which handles S3)
export const uploadVideo = async (file, onProgress) => {
  const formData = new FormData();
  formData.append('video', file);
  
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onProgress) {
        const progress = (e.loaded / e.total) * 100;
        onProgress(progress);
      }
    });
    
    xhr.addEventListener('load', () => {
      if (xhr.status === 200) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        reject(new Error('Upload failed'));
      }
    });
    
    xhr.addEventListener('error', () => reject(new Error('Upload failed')));
    
    xhr.open('POST', `${API_BASE_URL}/upload-video`);
    xhr.send(formData);
  });
};

// Get viral clips for a folder
export const getViralClips = async (folder) => {
  if (!folder) {
    return { clips: [] };
  }
  const url = `${API_BASE_URL}/viral-clips/${folder}`;

  const response = await fetch(url);
  if (!response.ok) {
    return { clips: [] };
  }
  return response.json();
};

// Get merged videos for a folder
export const getMergedVideos = async (folder) => {
  if (!folder) {
    return { videos: [] };
  }
  const url = `${API_BASE_URL}/merged-videos/${folder}`;

  const response = await fetch(url);
  if (!response.ok) {
    return { videos: [] };
  }
  return response.json();
};

// Get download URL
export const getDownloadUrl = async (bucket, key) => {
  if (!key) return '#';
  const response = await fetch(`${API_BASE_URL}/download/${bucket}/${key}`);
  if (!response.ok) return '#';
  const data = await response.json();
  return data.downloadUrl;
};

// Submit custom prompts for AI processing
export const submitPrompts = async (folder, prompts, mode = 'auto') => {
  const response = await fetch(`${API_BASE_URL}/submit-prompts/${folder}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prompts, mode })
  });
  
  if (!response.ok) {
    throw new Error('Failed to submit prompts');
  }
  
  return response.json();
};

// Submit user review
export const submitReview = async (rating, comment) => {
  const response = await fetch(`${API_BASE_URL}/submit-review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ rating, comment, timestamp: new Date().toISOString() })
  });
  
  if (!response.ok) {
    throw new Error('Failed to submit review');
  }
  
  return response.json();
};
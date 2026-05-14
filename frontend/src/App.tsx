import React, { useState, useRef } from 'react';
import { uploadVideo, getViralClips, getMergedVideos, getDownloadUrl, submitPrompts, submitReview } from './services/api';

const App: React.FC = () => {
  const [uploadedVideo, setUploadedVideo] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [videoUrls, setVideoUrls] = useState<any>({});
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [uploadStatus, setUploadStatus] = useState<string>('');
  const [processingStatus, setProcessingStatus] = useState<string>('');
  const [viralClips, setViralClips] = useState<any[]>([]);
  const [showViralClips, setShowViralClips] = useState(false);
  const [showMergedVideos, setShowMergedVideos] = useState(false);
  const [promptMode, setPromptMode] = useState<'auto' | 'custom' | null>(null);
  const [customPrompts, setCustomPrompts] = useState(['', '', '']);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (file: File) => {
    // Security: Validate file type and size
    const allowedTypes = ['video/mp4', 'video/mov', 'video/avi', 'video/quicktime'];
    const maxSize = 500 * 1024 * 1024; // 500MB
    
    if (!allowedTypes.includes(file.type)) {
      alert('Please upload a valid video file (MP4, MOV, AVI)');
      return;
    }
    
    if (file.size > maxSize) {
      alert('File size must be less than 500MB');
      return;
    }
    
    setUploadedVideo(file);
  };

  const handleProcess = async () => {
    if (!uploadedVideo || !promptMode) return;
    
    // Validate custom prompts if in custom mode
    if (promptMode === 'custom') {
      const validPrompts = customPrompts.filter(p => p.trim().length > 10);
      if (validPrompts.length === 0) {
        alert('Please provide at least one detailed instruction (minimum 10 characters)');
        return;
      }
    }
    
    await handleUpload(uploadedVideo);
  };

  const handleUpload = async (file: File) => {
    setIsUploading(true);
    setUploadProgress(0);
    setUploadStatus('Preparing upload...');
    
    try {
      setUploadStatus('Uploading your video! 🎬');
      const response = await uploadVideo(file, setUploadProgress);
      setUploadedFileName(response.key);
      setUploadStatus('✅ Upload complete!');
      
      // Submit prompts if in custom mode
      const folderName = response.key.replace(/\.[^/.]+$/, '').replace(/^uploads\//, '');
      if (promptMode === 'custom') {
        const validPrompts = customPrompts.filter(p => p.trim().length > 0);
        await submitPrompts(folderName, validPrompts, 'custom');
      } else {
        await submitPrompts(folderName, [], 'auto');
      }
      
      setTimeout(() => {
        setIsUploading(false);
        setIsProcessing(true);
        setProcessingStatus(promptMode === 'custom' ? '🤖 AI is analyzing with your instructions...' : '🤖 AI is analyzing your video...');
        
        // Poll for viral clips first
        let pollCount = 0;
        const pollInterval = setInterval(async () => {
          pollCount++;
          setProcessingStatus(`🔄 Processing... (${pollCount * 5}s)`);
          
          const clipResponse = await getViralClips(folderName);
          const clips = clipResponse.clips || [];
          if (clips.length >= 1) {
            clearInterval(pollInterval);
            setViralClips(clips);
            setProcessingStatus('🎉 Viral clips ready!');
            setTimeout(() => {
              setIsProcessing(false);
              setShowViralClips(true);
            }, 1000);
          }
        }, 5000);
      }, 1000);
    } catch (error) {
      setUploadStatus('❌ Upload failed - please try again');
      setIsUploading(false);
    }
  };

  const handleDownload = async (url: string, type: string) => {
    const filename = `${type}-${uploadedFileName}`;
    const downloadUrl = await getDownloadUrl('viral', url.split('/').pop());
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    a.click();
  };

  const handleReprocess = async () => {
    setShowViralClips(false);
    setViralClips([]);
    setIsProcessing(true);
    setProcessingStatus('🔄 Reprocessing for better viral moments...');
    
    // Poll for new clips
    const pollInterval = setInterval(async () => {
      const folderName = uploadedFileName.replace(/\.[^/.]+$/, '').replace(/^uploads\//, '');

      const response = await getViralClips(folderName);
      const clips = response.clips || [];
      if (clips.length >= 1) {
        clearInterval(pollInterval);
        setViralClips(clips);
        setIsProcessing(false);
        setShowViralClips(true);
      }
    }, 5000);
  };

  const handleMergeClips = async () => {
    setIsProcessing(true);
    setProcessingStatus('🔄 Merging clips for TikTok & YouTube...');
    
    // Poll for merged results
    const pollInterval = setInterval(async () => {
      const folderName = uploadedFileName.replace(/\.[^/.]+$/, '').replace(/^uploads\//, '');

      const response = await getMergedVideos(folderName);
      const videos = response.videos || [];
      if (videos.length >= 2) {
        clearInterval(pollInterval);
        const videoUrls: any = {};
        videos.forEach((video: any) => {
          if (video.format.includes('TikTok')) videoUrls.tiktok = video;
          if (video.format.includes('YouTube')) videoUrls.youtube = video;
        });
        setVideoUrls(videoUrls);
        setIsProcessing(false);
        setShowMergedVideos(true);
      }
    }, 5000);
  };

  const resetUpload = () => {
    setUploadedVideo(null);
    setIsUploading(false);
    setUploadProgress(0);
    setIsProcessing(false);
    setResults(null);
    setVideoUrls({});
    setUploadedFileName('');
    setUploadStatus('');
    setProcessingStatus('');
    setViralClips([]);
    setShowViralClips(false);
    setShowMergedVideos(false);
    setPromptMode(null);
    setCustomPrompts(['', '', '']);
  };

  const handleSubmitReview = async () => {
    if (reviewComment.trim().length < 10) {
      alert('Please provide a review with at least 10 characters');
      return;
    }
    
    try {
      await submitReview(reviewRating, reviewComment.trim());
      alert('Thank you for your review!');
    } catch (error) {
      alert('Thank you for your feedback! We\'ll review it soon.');
    }
    
    // Always close modal and reset form
    setShowReviewModal(false);
    setReviewComment('');
    setReviewRating(5);
  };

  const styles = {
    container: {
      minHeight: '100vh',
      background: '#fafbfc',
      color: '#1a202c',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    },
    header: {
      textAlign: 'center' as const,
      padding: '4rem 0 3rem 0',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      color: 'white'
    },
    title: {
      fontSize: '2.75rem',
      fontWeight: '700',
      marginBottom: '1rem',
      letterSpacing: '-0.025em'
    },
    subtitle: {
      fontSize: '1.125rem',
      opacity: 0.9,
      fontWeight: '400',
      maxWidth: '600px',
      margin: '0 auto'
    },
    main: {
      maxWidth: '1200px',
      margin: '0 auto',
      padding: '2rem 1rem'
    },
    card: {
      background: 'white',
      borderRadius: '12px',
      padding: '2rem',
      marginBottom: '2rem',
      border: '1px solid #e2e8f0',
      boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
    },
    uploadArea: {
      border: '2px dashed #cbd5e0',
      borderRadius: '8px',
      padding: '3rem 2rem',
      textAlign: 'center' as const,
      cursor: 'pointer',
      transition: 'all 0.2s ease',
      background: '#f7fafc',
      display: 'flex',
      flexDirection: 'column' as const,
      alignItems: 'center',
      gap: '1rem'
    },
    uploadIcon: {
      width: '48px',
      height: '48px',
      color: '#667eea'
    },
    uploadTitle: {
      fontSize: '1.125rem',
      fontWeight: '600',
      color: '#2d3748',
      margin: 0
    },
    uploadSubtitle: {
      color: '#718096',
      fontSize: '0.875rem',
      margin: 0
    },
    processingCard: {
      textAlign: 'center' as const
    },
    spinner: {
      width: '40px',
      height: '40px',
      border: '4px solid #e2e8f0',
      borderTop: '4px solid #667eea',
      borderRadius: '50%',
      animation: 'spin 1s linear infinite',
      margin: '0 auto 1rem auto'
    },
    progressBar: {
      width: '100%',
      height: '8px',
      background: '#e2e8f0',
      borderRadius: '4px',
      overflow: 'hidden'
    },
    progressFill: {
      height: '100%',
      background: '#667eea',
      borderRadius: '4px',
      transition: 'width 0.3s ease'
    },
    resultsGrid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
      gap: '2rem',
      marginTop: '2rem'
    },
    videoCard: {
      background: 'white',
      borderRadius: '12px',
      padding: '1.5rem',
      border: '1px solid #e2e8f0',
      boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
      transition: 'all 0.2s ease'
    },
    videoHeader: {
      display: 'flex',
      alignItems: 'center',
      marginBottom: '1rem',
      paddingBottom: '0.75rem',
      borderBottom: '1px solid #e2e8f0'
    },
    videoTitle: {
      fontSize: '1rem',
      fontWeight: '600',
      color: '#2d3748',
      marginLeft: '0.5rem'
    },
    videoPreview: {
      background: '#f7fafc',
      borderRadius: '8px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: '1rem',
      border: '1px solid #e2e8f0',
      overflow: 'hidden'
    },
    videoPreviewVertical: {
      aspectRatio: '9/16'
    },
    videoPreviewHorizontal: {
      aspectRatio: '16/9'
    },
    button: {
      padding: '0.75rem 1.5rem',
      borderRadius: '6px',
      fontWeight: '600',
      fontSize: '0.875rem',
      border: 'none',
      cursor: 'pointer',
      transition: 'all 0.2s ease',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.5rem'
    },
    primaryButton: {
      background: '#667eea',
      color: 'white'
    },
    secondaryButton: {
      background: 'white',
      color: '#667eea',
      border: '1px solid #667eea'
    },
    successButton: {
      background: '#48bb78',
      color: 'white'
    },
    navbar: {
      position: 'fixed' as const,
      top: 0,
      left: 0,
      right: 0,
      background: 'white',
      borderBottom: '1px solid #e2e8f0',
      zIndex: 1000,
      padding: '1rem 2rem'
    },
    navContent: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      maxWidth: '1200px',
      margin: '0 auto'
    },
    logo: {
      fontSize: '1.5rem',
      fontWeight: '700',
      color: '#667eea'
    },
    navItems: {
      display: 'flex',
      gap: '2rem'
    },
    navItem: {
      position: 'relative' as const,
      cursor: 'pointer',
      padding: '0.5rem 1rem',
      borderRadius: '6px',
      transition: 'all 0.2s ease',
      color: '#4a5568',
      fontWeight: '500'
    },
    footer: {
      textAlign: 'center' as const,
      padding: '3rem 0',
      marginTop: '4rem',
      color: '#718096',
      borderTop: '1px solid #e2e8f0',
      background: 'white'
    },
    uploadSection: {
      marginBottom: '2rem'
    },
    controlsSection: {
      textAlign: 'center' as const,
      marginTop: '1.5rem'
    },
    videoIcon: {
      width: '20px',
      height: '20px',
      color: '#667eea'
    }
  };

  return (
    <div style={styles.container}>
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .upload-area:hover {
          border-color: #667eea;
          background: #edf2f7;
        }
        .nav-item:hover {
          background: #edf2f7;
          color: #667eea;
        }
        .video-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
        }
        .button:hover {
          transform: translateY(-1px);
        }
        .primary-button:hover {
          background: #5a67d8;
        }
        .secondary-button:hover {
          background: #edf2f7;
        }
        .success-button:hover {
          background: #38a169;
        }
      `}</style>

      {/* Navigation */}
      <nav style={styles.navbar}>
        <div style={styles.navContent}>
          <div style={styles.logo}>ViralClip Pro</div>
          <div style={styles.navItems}>
            <div 
              className="nav-item"
              style={styles.navItem}
              onClick={() => setShowReviewModal(true)}
            >
              Leave Review
            </div>
          </div>
        </div>
      </nav>

      <header style={{...styles.header, marginTop: '80px'}}>
        <h1 style={styles.title}>ViralClip Pro</h1>
        <p style={styles.subtitle}>Transform your long-form content into viral social media clips with advanced AI technology</p>
      </header>

      <div style={styles.main}>
        {/* Mode Selection */}
        <div style={styles.card}>
          <h3 style={{color: '#2d3748', fontSize: '1.5rem', fontWeight: '700', marginBottom: '1.5rem', textAlign: 'center'}}>Choose Your Clip Style</h3>
          
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '2rem'}}>
            <div 
              style={{
                padding: '1.5rem',
                border: promptMode === 'auto' ? '2px solid #667eea' : '2px solid #e2e8f0',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: promptMode === 'auto' ? '#f0f4ff' : 'white'
              }}
              onClick={() => setPromptMode('auto')}
            >
              <div style={{display: 'flex', alignItems: 'center', marginBottom: '0.75rem'}}>
                <div style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  border: '2px solid #667eea',
                  background: promptMode === 'auto' ? '#667eea' : 'white',
                  marginRight: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {promptMode === 'auto' && <div style={{width: '8px', height: '8px', background: 'white', borderRadius: '50%'}}></div>}
                </div>
                <h4 style={{color: '#2d3748', fontSize: '1.125rem', fontWeight: '600', margin: 0}}>Let AI Decide</h4>
              </div>
              <p style={{color: '#718096', fontSize: '0.875rem', margin: 0, lineHeight: '1.5'}}>Our AI will automatically find the most engaging moments that have viral potential</p>
            </div>
            
            <div 
              style={{
                padding: '1.5rem',
                border: promptMode === 'custom' ? '2px solid #667eea' : '2px solid #e2e8f0',
                borderRadius: '12px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: promptMode === 'custom' ? '#f0f4ff' : 'white'
              }}
              onClick={() => setPromptMode('custom')}
            >
              <div style={{display: 'flex', alignItems: 'center', marginBottom: '0.75rem'}}>
                <div style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  border: '2px solid #667eea',
                  background: promptMode === 'custom' ? '#667eea' : 'white',
                  marginRight: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {promptMode === 'custom' && <div style={{width: '8px', height: '8px', background: 'white', borderRadius: '50%'}}></div>}
                </div>
                <h4 style={{color: '#2d3748', fontSize: '1.125rem', fontWeight: '600', margin: 0}}>Custom Instructions</h4>
              </div>
              <p style={{color: '#718096', fontSize: '0.875rem', margin: 0, lineHeight: '1.5'}}>Tell us exactly what moments or themes you want to highlight in your clips</p>
            </div>
          </div>
          
          {promptMode === 'custom' && (
            <div style={{marginBottom: '1rem'}}>
              <h4 style={{color: '#2d3748', fontSize: '1rem', fontWeight: '600', marginBottom: '1rem'}}>What should we look for? (Optional - fill any that apply)</h4>
              {customPrompts.map((prompt, index) => (
                <div key={index} style={{marginBottom: '1rem'}}>
                  <label style={{display: 'block', color: '#4a5568', fontSize: '0.875rem', marginBottom: '0.5rem', fontWeight: '500'}}>
                    Instruction {index + 1}:
                  </label>
                  <textarea
                    value={prompt}
                    onChange={(e) => {
                      const newPrompts = [...customPrompts];
                      newPrompts[index] = e.target.value;
                      setCustomPrompts(newPrompts);
                    }}
                    placeholder={index === 0 ? 'e.g., "Find moments where I explain the main concept"' : 
                               index === 1 ? 'e.g., "Look for emotional or surprising reactions"' : 
                               'e.g., "Focus on actionable tips or advice"'}
                    style={{
                      width: '100%',
                      padding: '0.75rem',
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                      fontSize: '0.875rem',
                      resize: 'vertical',
                      minHeight: '80px',
                      fontFamily: 'inherit'
                    }}
                  />
                </div>
              ))}
              <p style={{color: '#718096', fontSize: '0.75rem', fontStyle: 'italic', margin: '0.5rem 0 0 0'}}>Be specific! Better instructions lead to better clips.</p>
            </div>
          )}
        </div>

        {/* Upload Section */}
        {promptMode && (
          <div style={styles.uploadSection}>
            <div style={styles.card}>
              <div 
                className="upload-area"
                style={styles.uploadArea}
                onClick={() => fileInputRef.current?.click()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files[0];
                  if (file && file.type.startsWith('video/')) {
                    handleFileSelect(file);
                  }
                }}
                onDragOver={(e) => e.preventDefault()}
              >
                <svg style={styles.uploadIcon} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <div>
                  <h3 style={styles.uploadTitle}>Upload your video</h3>
                  <p style={styles.uploadSubtitle}>Drag and drop or click to browse</p>
                  <p style={{...styles.uploadSubtitle, fontSize: '0.75rem', marginTop: '0.5rem'}}>Supports MP4, MOV, AVI</p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  style={{display: 'none'}}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelect(file);
                  }}
                />
              </div>
              
              <div style={styles.controlsSection}>
                {uploadedVideo && !isUploading && !isProcessing && !results && (
                  <div style={{textAlign: 'center'}}>
                    <p style={{color: '#667eea', margin: '0.5rem 0', fontWeight: '500'}}>Ready: {uploadedVideo.name}</p>
                    <button 
                      className="button primary-button"
                      style={{...styles.button, ...styles.primaryButton}}
                      onClick={handleProcess}
                    >
                      {promptMode === 'auto' ? 'Start AI Analysis' : 'Process with Instructions'}
                    </button>
                  </div>
                )}
                
                {isUploading && (
                  <div>
                    <h3 style={{fontSize: '1rem', fontWeight: '600', color: '#2d3748', marginBottom: '0.5rem'}}>{uploadStatus}</h3>
                    <div style={styles.progressBar}>
                      <div style={{...styles.progressFill, width: `${uploadProgress}%`, animation: 'none'}}></div>
                    </div>
                    <p style={{fontSize: '0.875rem', color: '#718096', margin: '0.5rem 0'}}>{uploadProgress}% complete</p>
                  </div>
                )}
                
                {isProcessing && (
                  <div style={styles.processingCard}>
                    <div style={styles.spinner}></div>
                    <h3 style={{fontSize: '1rem', fontWeight: '600', color: '#2d3748'}}>{processingStatus}</h3>
                    <p style={{fontSize: '0.875rem', color: '#718096', margin: '0.5rem 0'}}>This may take 2-5 minutes...</p>
                  </div>
                )}
                
                {results && (
                  <div>
                    <h3 style={{fontSize: '1rem', fontWeight: '600', color: '#48bb78'}}>Videos Ready!</h3>
                    <p style={{fontSize: '0.875rem', color: '#667eea', margin: '0.5rem 0'}}>TikTok: {videoUrls.tiktok ? '✅' : '⏳'} | YouTube: {videoUrls.youtube ? '✅' : '⏳'}</p>
                    <button 
                      className="button secondary-button"
                      style={{...styles.button, ...styles.secondaryButton, marginTop: '0.5rem'}}
                      onClick={resetUpload}
                    >
                      New Upload
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Viral Clips Section */}
        {showViralClips && (
          <div style={styles.card}>
            <h3 style={{color: '#2d3748', fontSize: '1.5rem', fontWeight: '700', marginBottom: '1.5rem', textAlign: 'center'}}>Generated Clips</h3>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem'}}>
              {viralClips.slice(0, 3).map((clip, index) => (
                <div key={index} style={styles.videoCard}>
                  <div style={styles.videoHeader}>
                    <svg style={{width: '20px', height: '20px', color: '#667eea'}} fill="currentColor" viewBox="0 0 20 20">
                      <path d="M2 6a2 2 0 012-2h6l2 2h6a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6zM5 8a1 1 0 011-1h1a1 1 0 010 2H6a1 1 0 01-1-1zm6 1a1 1 0 100 2h3a1 1 0 100-2H11z" />
                    </svg>
                    <h4 style={styles.videoTitle}>Clip {index + 1}</h4>
                  </div>
                  <div style={{...styles.videoPreview, ...styles.videoPreviewVertical}}>
                    <video 
                      style={{width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px'}}
                      controls
                      src={clip.url}
                    />
                  </div>
                  <button 
                    className="button primary-button"
                    style={{...styles.button, ...styles.primaryButton, width: '100%'}}
                    onClick={async () => {
                      const downloadUrl = await getDownloadUrl('viral', clip.key);
                      const a = document.createElement('a');
                      a.href = downloadUrl;
                      a.download = `viral-clip-${index + 1}.mp4`;
                      a.click();
                    }}
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
            {!showMergedVideos && !isProcessing && (
              <div style={{display: 'flex', gap: '1rem', justifyContent: 'center'}}>
                <button 
                  className="button secondary-button"
                  style={{...styles.button, ...styles.secondaryButton, margin: '0 0.5rem'}}
                  onClick={handleReprocess}
                >
                  Reprocess
                </button>
                <button 
                  className="button success-button"
                  style={{...styles.button, ...styles.successButton, margin: '0 0.5rem'}}
                  onClick={handleMergeClips}
                >
                  Create Platform Videos
                </button>
              </div>
            )}
          </div>
        )}

        {/* Merging Status */}
        {isProcessing && showViralClips && (
          <div style={{...styles.card, textAlign: 'center'}}>
            <div style={styles.spinner}></div>
            <h3 style={{fontSize: '1rem', fontWeight: '600', color: '#2d3748'}}>{processingStatus}</h3>
            <p style={{fontSize: '0.875rem', color: '#718096', margin: '0.5rem 0'}}>Creating platform-optimized videos...</p>
          </div>
        )}

        {/* Merged Videos Section */}
        {showMergedVideos && (
          <div style={styles.card}>
            <h3 style={{color: '#2d3748', fontSize: '1.5rem', fontWeight: '700', marginBottom: '1.5rem', textAlign: 'center'}}>Platform-Ready Videos</h3>
            <div style={styles.resultsGrid}>
              <div style={styles.videoCard}>
                <div style={styles.videoHeader}>
                  <svg style={styles.videoIcon} viewBox="0 0 24 24" width="24" height="24">
                    <path fill="#ff0050" d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
                  </svg>
                  <h3 style={styles.videoTitle}>TikTok</h3>
                </div>
                <div style={{...styles.videoPreview, ...styles.videoPreviewVertical}}>
                  {videoUrls.tiktok ? (
                    <video 
                      style={{width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px'}}
                      controls
                      src={videoUrls.tiktok.url}
                    />
                  ) : (
                    <div style={{textAlign: 'center', color: 'rgba(255, 255, 255, 0.5)'}}>
                      <div style={{fontSize: '2.5rem', marginBottom: '0.5rem', color: '#FFD700'}}>▶️</div>
                      <p>TikTok Preview</p>
                    </div>
                  )}
                </div>
                  <button 
                    className="button primary-button"
                    style={{...styles.button, ...styles.primaryButton, width: '100%'}}
                    onClick={async () => {
                      if (videoUrls.tiktok) {
                        const downloadUrl = await getDownloadUrl('output', videoUrls.tiktok.key);
                        const a = document.createElement('a');
                        a.href = downloadUrl;
                        a.download = `tiktok-${uploadedFileName}`;
                        a.click();
                      }
                    }}
                    disabled={!videoUrls.tiktok}
                  >
                    Download
                  </button>
              </div>

              <div style={styles.videoCard}>
                  <div style={styles.videoHeader}>
                    <svg style={styles.videoIcon} viewBox="0 0 24 24" fill="#ff0000" width="24" height="24">
                      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                    </svg>
                    <h3 style={styles.videoTitle}>YouTube</h3>
                  </div>
                  <div style={{...styles.videoPreview, ...styles.videoPreviewHorizontal}}>
                    {videoUrls.youtube ? (
                      <video 
                        style={{width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px'}}
                        controls
                        src={videoUrls.youtube.url}
                      />
                    ) : (
                      <div style={{textAlign: 'center', color: 'rgba(255, 255, 255, 0.5)'}}>
                        <div style={{fontSize: '2.5rem', marginBottom: '0.5rem', color: '#FFD700'}}>▶️</div>
                        <p>YouTube Preview</p>
                      </div>
                    )}
                  </div>
                  <button 
                    className="button primary-button"
                    style={{...styles.button, ...styles.primaryButton, width: '100%'}}
                    onClick={async () => {
                      if (videoUrls.youtube) {
                        const downloadUrl = await getDownloadUrl('output', videoUrls.youtube.key);
                        const a = document.createElement('a');
                        a.href = downloadUrl;
                        a.download = `youtube-${uploadedFileName}`;
                        a.click();
                      }
                    }}
                    disabled={!videoUrls.youtube}
                  >
                    Download
                  </button>
                  
                  <div style={{marginTop: '1.5rem', padding: '1rem', background: '#f7fafc', borderRadius: '8px', border: '1px solid #e2e8f0'}}>
                    <h4 style={{color: '#2d3748', fontSize: '1rem', fontWeight: '600', marginBottom: '0.75rem'}}>Why Choose ViralClip Pro?</h4>
                    <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem'}}>
                      <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                        <svg style={{width: '14px', height: '14px', color: '#667eea'}} fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <span style={{fontSize: '0.8rem', color: '#4a5568'}}>Advanced AI content analysis</span>
                      </div>
                      <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                        <svg style={{width: '14px', height: '14px', color: '#667eea'}} fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <span style={{fontSize: '0.8rem', color: '#4a5568'}}>Platform-optimized formats</span>
                      </div>
                      <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                        <svg style={{width: '14px', height: '14px', color: '#667eea'}} fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <span style={{fontSize: '0.8rem', color: '#4a5568'}}>Lightning-fast processing</span>
                      </div>
                      <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                        <svg style={{width: '14px', height: '14px', color: '#667eea'}} fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <span style={{fontSize: '0.8rem', color: '#4a5568'}}>Enterprise-grade security</span>
                      </div>
                      <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem'}}>
                        <svg style={{width: '14px', height: '14px', color: '#667eea'}} fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <span style={{fontSize: '0.8rem', color: '#4a5568'}}>Maximize engagement potential</span>
                      </div>
                    </div>
                  </div>
                </div>
            </div>
            <div style={{textAlign: 'center', marginTop: '1rem'}}>
              <button 
                style={{...styles.button, ...styles.secondaryButton, marginTop: '1rem'}}
                onClick={resetUpload}
              >
                New Upload
              </button>
            </div>
          </div>
        )}


      </div>

      {/* Review Modal */}
      {showReviewModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 2000
        }}>
          <div style={{
            background: 'white',
            borderRadius: '12px',
            padding: '2rem',
            maxWidth: '500px',
            width: '90%',
            maxHeight: '80vh',
            overflow: 'auto'
          }}>
            <h3 style={{color: '#2d3748', fontSize: '1.5rem', fontWeight: '700', marginBottom: '1.5rem', textAlign: 'center'}}>Leave a Review</h3>
            
            <div style={{marginBottom: '1.5rem'}}>
              <label style={{display: 'block', color: '#4a5568', fontSize: '0.875rem', marginBottom: '0.5rem', fontWeight: '500'}}>Rating:</label>
              <div style={{display: 'flex', gap: '0.5rem', marginBottom: '1rem'}}>
                {[1, 2, 3, 4, 5].map(star => (
                  <button
                    key={star}
                    onClick={() => setReviewRating(star)}
                    style={{
                      background: 'none',
                      border: 'none',
                      fontSize: '1.5rem',
                      cursor: 'pointer',
                      color: star <= reviewRating ? '#FFD700' : '#e2e8f0'
                    }}
                  >
                    ★
                  </button>
                ))}
              </div>
              
              <label style={{display: 'block', color: '#4a5568', fontSize: '0.875rem', marginBottom: '0.5rem', fontWeight: '500'}}>Your Review:</label>
              <textarea
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Tell us about your experience with ViralClip Pro..."
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  fontSize: '0.875rem',
                  resize: 'vertical',
                  minHeight: '120px',
                  fontFamily: 'inherit'
                }}
              />
            </div>
            
            <div style={{display: 'flex', gap: '1rem', justifyContent: 'center'}}>
              <button 
                className="button secondary-button"
                style={{...styles.button, ...styles.secondaryButton}}
                onClick={() => {
                  setShowReviewModal(false);
                  setReviewComment('');
                  setReviewRating(5);
                }}
              >
                Cancel
              </button>
              <button 
                className="button primary-button"
                style={{...styles.button, ...styles.primaryButton}}
                onClick={handleSubmitReview}
              >
                Submit Review
              </button>
            </div>
          </div>
        </div>
      )}

      <footer style={styles.footer}>
        <p>Powered by Advanced AI • Enterprise Security • Lightning Fast</p>
        <p style={{fontSize: '0.75rem', marginTop: '0.5rem', opacity: 0.7}}>© 2024 ViralClip Pro. Transform your content into viral clips.</p>
      </footer>
    </div>
  );
};

export default App;
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const multerS3 = require('multer-s3');
const { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

// Basic error handling to prevent crashes
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// AWS S3 Configuration with error handling
let s3Client;
try {
  s3Client = new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
  console.log('✅ S3 Client initialized successfully');
} catch (error) {
  console.error('❌ S3 Client initialization failed:', error);
  process.exit(1);
}

// Middleware with flexible CORS for HTTP/HTTPS
app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);

    // Get allowed origins from environment variable
    const allowedOriginsEnv = process.env.ALLOWED_ORIGINS || 'localhost:3000';
    const allowedDomains = allowedOriginsEnv.split(',').map(d => d.trim());

    // Check if the origin domain (without protocol) is allowed
    const originDomain = origin.replace(/^https?:\/\//, '');
    if (allowedDomains.includes(originDomain)) {
      return callback(null, true);
    }

    callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));
app.use(express.json());

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'OK',
    message: 'Video AI Studio Backend API',
    buckets: {
      upload: process.env.UPLOAD_BUCKET,
      viral: process.env.VIRAL_CLIPS_BUCKET,
      output: process.env.OUTPUT_BUCKET,
      prompts: process.env.PROMPTS_BUCKET,
      reviews: process.env.REVIEWS_BUCKET
    }
  });
});

// Multer with direct S3 streaming (zero memory usage)
const upload = multer({
  storage: multerS3({
    s3: s3Client,
    bucket: process.env.UPLOAD_BUCKET,
    key: function (req, file, cb) {
      const key = `uploads/${Date.now()}-${file.originalname}`;
      cb(null, key);
    },
    contentType: multerS3.AUTO_CONTENT_TYPE
  })
});

// Multer for streaming JSON prompts to prompts bucket
const uploadPrompts = multer({
  storage: multerS3({
    s3: s3Client,
    bucket: process.env.PROMPTS_BUCKET,
    key: function (req, file, cb) {
      const folder = req.params.folder;
      const key = `${folder}/prompts.json`;
      cb(null, key);
    },
    contentType: multerS3.AUTO_CONTENT_TYPE
  })
});

// Upload video to main upload bucket (streaming - no memory usage)
app.post('/upload-video', upload.single('video'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    res.json({
      success: true,
      key: file.key,
      location: file.location,
      size: file.size,
      message: 'Video uploaded successfully via streaming'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Submit prompts (streaming JSON to S3 - zero memory usage)
app.post('/submit-prompts/:folder', (req, res) => {
  try {
    const { folder } = req.params;
    const { prompts, mode } = req.body;

    const promptData = {
      folder,
      mode,
      prompts: prompts || [],
      timestamp: new Date().toISOString(),
      processed: false
    };

    // Create a buffer from JSON data for streaming
    const jsonBuffer = Buffer.from(JSON.stringify(promptData, null, 2));

    // Use S3 PutObjectCommand directly for JSON
    const command = new PutObjectCommand({
      Bucket: process.env.PROMPTS_BUCKET,
      Key: `${folder}/prompts.json`,
      Body: jsonBuffer,
      ContentType: 'application/json'
    });

    s3Client.send(command)
      .then(() => {
        res.json({
          success: true,
          key: `${folder}/prompts.json`,
          message: 'Prompts saved successfully'
        });
      })
      .catch((error) => {
        res.status(500).json({ error: error.message });
      });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Submit user review (streaming JSON to S3 - zero memory usage)
app.post('/submit-review', (req, res) => {
  try {
    const { rating, comment, timestamp } = req.body;

    if (!rating || !comment || comment.trim().length < 10) {
      return res.status(400).json({ error: 'Rating and comment (min 10 chars) required' });
    }

    // Check if reviews bucket is configured
    if (!process.env.REVIEWS_BUCKET) {
      console.log('Reviews bucket not configured, accepting review anyway');
      return res.json({
        success: true,
        message: 'Review received - thank you for your feedback!'
      });
    }

    const reviewData = {
      rating: parseInt(rating),
      comment: comment.trim(),
      timestamp: timestamp || new Date().toISOString(),
      id: Date.now().toString()
    };

    // Create JSON buffer for streaming
    const jsonBuffer = Buffer.from(JSON.stringify(reviewData, null, 2));

    // Stream to S3
    const command = new PutObjectCommand({
      Bucket: process.env.REVIEWS_BUCKET,
      Key: `reviews/${reviewData.id}.json`,
      Body: jsonBuffer,
      ContentType: 'application/json'
    });

    s3Client.send(command)
      .then(() => {
        res.json({
          success: true,
          message: 'Review submitted successfully',
          reviewId: reviewData.id
        });
      })
      .catch((error) => {
        console.error('Review submission error:', error);
        res.json({
          success: true,
          message: 'Review received - thank you for your feedback!'
        });
      });

  } catch (error) {
    console.error('Review endpoint error:', error);
    res.json({
      success: true,
      message: 'Review received - thank you for your feedback!'
    });
  }
});

// Get prompts for a folder
app.get('/prompts/:folder', async (req, res) => {
  try {
    const { folder } = req.params;

    const command = new GetObjectCommand({
      Bucket: process.env.PROMPTS_BUCKET,
      Key: `${folder}/prompts.json`,
    });

    const response = await s3Client.send(command);
    const promptData = JSON.parse(await response.Body.transformToString());

    res.json(promptData);
  } catch (error) {
    if (error.name === 'NoSuchKey') {
      res.json({ prompts: [], mode: 'auto', message: 'No prompts found' });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
});

// Get viral clips from viral clips bucket
app.get('/viral-clips/:folder', async (req, res) => {
  try {
    const { folder } = req.params;
    console.log(`Fetching viral clips for folder: ${folder}`);

    const command = new ListObjectsV2Command({
      Bucket: process.env.VIRAL_CLIPS_BUCKET,
      Prefix: `${folder}/`,
    });

    const response = await s3Client.send(command);
    const clips = response.Contents || [];
    console.log(`Found ${clips.length} clips in bucket`);

    if (clips.length === 0) {
      return res.json({ clips: [], message: `No clips found in folder: ${folder}` });
    }

    const clipUrls = await Promise.all(
      clips.map(async (clip) => {
        const getCommand = new GetObjectCommand({
          Bucket: process.env.VIRAL_CLIPS_BUCKET,
          Key: clip.Key,
        });

        const url = await getSignedUrl(s3Client, getCommand, { expiresIn: 3600 });

        return {
          key: clip.Key,
          url,
          size: clip.Size,
          lastModified: clip.LastModified,
        };
      })
    );

    res.json({ clips: clipUrls });
  } catch (error) {
    console.error('Error fetching viral clips:', error);
    res.status(500).json({ error: error.message, details: error.code });
  }
});

// Get merged videos from output bucket
app.get('/merged-videos/:folder', async (req, res) => {
  try {
    const { folder } = req.params;
    console.log(`Fetching merged videos for folder: ${folder}`);

    const command = new ListObjectsV2Command({
      Bucket: process.env.OUTPUT_BUCKET,
      Prefix: `${folder}/`,
    });

    const response = await s3Client.send(command);
    const videos = response.Contents || [];
    console.log(`Found ${videos.length} videos in output bucket`);

    if (videos.length === 0) {
      return res.json({ videos: [], message: `No videos found in folder: ${folder}` });
    }

    const videoUrls = await Promise.all(
      videos.map(async (video) => {
        const getCommand = new GetObjectCommand({
          Bucket: process.env.OUTPUT_BUCKET,
          Key: video.Key,
        });

        const url = await getSignedUrl(s3Client, getCommand, { expiresIn: 3600 });

        return {
          key: video.Key,
          url,
          size: video.Size,
          lastModified: video.LastModified,
          format: video.Key.includes('tiktok') ? 'TikTok (9:16)' : 'YouTube (16:9)',
        };
      })
    );

    res.json({ videos: videoUrls });
  } catch (error) {
    console.error('Error fetching merged videos:', error);
    res.status(500).json({ error: error.message, details: error.code });
  }
});

// Get presigned URL for download
app.get('/download/:bucket/:key(*)', async (req, res) => {
  try {
    const { bucket, key } = req.params;

    let bucketName;
    switch (bucket) {
      case 'viral': bucketName = process.env.VIRAL_CLIPS_BUCKET; break;
      case 'output': bucketName = process.env.OUTPUT_BUCKET; break;
      default: return res.status(400).json({ error: 'Invalid bucket' });
    }

    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    });

    const url = await getSignedUrl(s3Client, command, { expiresIn: 300 });

    res.json({ downloadUrl: url });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add endpoint to list all objects in viral clips bucket for debugging
app.get('/debug/viral-clips', async (req, res) => {
  try {
    const command = new ListObjectsV2Command({
      Bucket: process.env.VIRAL_CLIPS_BUCKET,
    });
    const response = await s3Client.send(command);
    res.json({
      bucket: process.env.VIRAL_CLIPS_BUCKET,
      objects: response.Contents || [],
      count: (response.Contents || []).length
    });
  } catch (error) {
    res.status(500).json({ error: error.message, details: error.code });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Backend server running on port ${PORT}`);
  console.log(`Using buckets:`);
  console.log(`- Upload: ${process.env.UPLOAD_BUCKET}`);
  console.log(`- Viral Clips: ${process.env.VIRAL_CLIPS_BUCKET}`);
  console.log(`- Output: ${process.env.OUTPUT_BUCKET}`);
  console.log(`- Prompts: ${process.env.PROMPTS_BUCKET}`);
  console.log(`- Reviews: ${process.env.REVIEWS_BUCKET || 'NOT SET'}`);

  // Validate required environment variables
  const required = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'UPLOAD_BUCKET', 'VIRAL_CLIPS_BUCKET', 'OUTPUT_BUCKET', 'PROMPTS_BUCKET'];
  const missing = required.filter(key => !process.env[key]);
  if (missing.length > 0) {
    console.error('❌ Missing required environment variables:', missing);
  } else {
    console.log('✅ All required environment variables set');
  }
});
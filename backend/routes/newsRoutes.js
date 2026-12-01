const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const News = require('../models/news');
const { verifyToken, authorizeRoles } = require('../middleware/auth');
const {
  uploadBufferToCloudinary,
  deleteFromCloudinary
} = require('../config/cloudinary');

const router = express.Router();
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => {
    if (!file.mimetype.startsWith('image/') || file.mimetype === 'image/svg+xml') {
      return callback(new Error('Only supported image files can be uploaded.'));
    }
    callback(null, true);
  }
});

function parseArticlePhotos(req, res, next) {
  photoUpload.array('photos', 5)(req, res, (error) => {
    if (!error) return next();
    return res.status(400).json({
      message: error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
        ? 'Each photo must be 8 MB or smaller.'
        : error instanceof multer.MulterError && error.code === 'LIMIT_FILE_COUNT'
          ? 'You can upload up to 5 photos at a time.'
          : error.message || 'Could not process selected photos.'
    });
  });
}

function formatDisplayDate() {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function estimateReadTime(content = '') {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} min read`;
}

function normalizeImages(images) {
  if (!Array.isArray(images)) return [];
  return images
    .filter((photo) => typeof photo === 'string')
    .map((photo) => photo.trim())
    .filter(Boolean)
    .slice(0, 5);
}

// GET /api/news - Public feed (returns ONLY published articles; treats legacy docs without status as published)
router.get('/', async (req, res) => {
  try {
    const filter = {
      $or: [{ status: 'published' }, { status: { $exists: false } }, { status: null }]
    };

    if (req.query.category && req.query.category !== 'All') {
      filter.category = req.query.category;
    }

    const articles = await News.find(filter).sort({ createdAt: -1 });
    res.status(200).json(articles);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load published news.', error: err.message });
  }
});

// GET /api/news/manage - Staff & Admin feed (returns BOTH drafts and published articles)
router.get(
  '/manage',
  verifyToken,
  authorizeRoles('journalist', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const articles = await News.find({}).sort({ updatedAt: -1, createdAt: -1 });
      const normalized = articles.map((doc) => {
        const obj = doc.toObject();
        if (!obj.status) obj.status = 'published';
        return obj;
      });
      res.status(200).json(normalized);
    } catch (err) {
      res.status(500).json({ message: 'Failed to load newsroom articles.', error: err.message });
    }
  }
);

router.post(
  '/upload',
  verifyToken,
  authorizeRoles('journalist', 'admin', 'super_admin'),
  parseArticlePhotos,
  async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ message: 'Select at least one photo to upload.' });
    }

    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      return res.status(503).json({ message: 'Photo uploads are not configured on the server.' });
    }

    const uploaded = [];
    try {
      for (const file of files) {
        const result = await uploadBufferToCloudinary(file.buffer);
        uploaded.push({ url: result.secure_url, publicId: result.public_id });
      }

      return res.status(201).json({ images: uploaded.map(({ url }) => url) });
    } catch (error) {
      await Promise.all(uploaded.map(({ publicId }) => deleteFromCloudinary(publicId)));
      console.error('Article photo upload failed:', error.message);
      return res.status(502).json({ message: 'Could not upload photos. Please try again.' });
    }
  }
);

// GET /api/news/:id - Single article view (blocks public users from viewing unpublished drafts)
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid article ID.' });
    }

    const article = await News.findById(id);
    if (!article) {
      return res.status(404).json({ message: 'Article not found.' });
    }

    res.status(200).json(article);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch article.', error: err.message });
  }
});

// POST /api/news - Create a new Draft OR Publish immediately
router.post(
  '/',
  verifyToken,
  authorizeRoles('journalist', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { title, category, content, author, readTime, image, imageUrl, images, status } = req.body;
      const targetStatus = status === 'draft' ? 'draft' : 'published';

      if (!title || !title.trim()) {
        return res.status(400).json({ message: 'Please provide an article headline.' });
      }

      if (targetStatus === 'published' && (!content || !content.trim())) {
        return res.status(400).json({
          message: 'Article body cannot be empty when publishing. Save as a draft instead.'
        });
      }

      const resolvedContent = (content || '').trim();
      const created = await News.create({
        title: title.trim(),
        category: (category || 'Market Report').trim(),
        content: resolvedContent,
        author: (author || req.user.name || 'Kilimo Coffee Editorial').trim(),
        authorId: req.user.id || null,
        date: formatDisplayDate(),
        readTime: (readTime || '').trim() || estimateReadTime(resolvedContent),
        image: (image || imageUrl || '').trim(),
        images: normalizeImages(images),
        status: targetStatus
      });

      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ message: err.message || 'Failed to save article.' });
    }
  }
);

// PUT /api/news/:id - Edit an existing draft or published article (and optionally change its status)
router.put(
  '/:id',
  verifyToken,
  authorizeRoles('journalist', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ message: 'Invalid article ID.' });
      }

      const article = await News.findById(id);
      if (!article) {
        return res.status(404).json({ message: 'Article not found.' });
      }

      const { title, category, content, author, readTime, image, imageUrl, images, status } = req.body;

      if (title !== undefined) article.title = title.trim();
      if (category !== undefined) article.category = category.trim();
      if (content !== undefined) article.content = content.trim();
      if (author !== undefined && author.trim()) article.author = author.trim();
      if (image !== undefined || imageUrl !== undefined) {
        article.image = (image ?? imageUrl ?? '').trim();
      }
      if (Array.isArray(images)) {
        article.images = normalizeImages(images);
      }
      if (readTime !== undefined && readTime.trim()) {
        article.readTime = readTime.trim();
      } else if (content !== undefined) {
        article.readTime = estimateReadTime(article.content);
      }

      if (status === 'draft' || status === 'published') {
        if (status === 'published' && (!article.title || !article.content)) {
          return res.status(400).json({
            message: 'Both headline and article body are required before publishing.'
          });
        }
        // Refresh publish date when transitioning from draft -> published
        if (article.status === 'draft' && status === 'published') {
          article.date = formatDisplayDate();
        }
        article.status = status;
      }

      const updated = await article.save();
      res.status(200).json(updated);
    } catch (err) {
      res.status(400).json({ message: err.message || 'Failed to update article.' });
    }
  }
);

// DELETE /api/news/:id - Delete a draft or published article
router.delete(
  '/:id',
  verifyToken,
  authorizeRoles('journalist', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ message: 'Invalid article ID.' });
      }

      const deleted = await News.findByIdAndDelete(id);
      if (!deleted) {
        return res.status(404).json({ message: 'Article not found.' });
      }

      res.status(200).json({ message: 'Article deleted.' });
    } catch (err) {
      res.status(500).json({ message: 'Failed to delete article.' });
    }
  }
);

module.exports = router;

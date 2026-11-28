const express = require('express');
const mongoose = require('mongoose');
const News = require('../models/News');
const { verifyToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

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
      const { title, category, content, author, readTime, image, imageUrl, status } = req.body;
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

      const { title, category, content, author, readTime, image, imageUrl, status } = req.body;

      if (title !== undefined) article.title = title.trim();
      if (category !== undefined) article.category = category.trim();
      if (content !== undefined) article.content = content.trim();
      if (author !== undefined && author.trim()) article.author = author.trim();
      if (image !== undefined || imageUrl !== undefined) {
        article.image = (image ?? imageUrl ?? '').trim();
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

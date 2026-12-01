const mongoose = require('mongoose');

const newsSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Article headline is required'],
      trim: true
    },
    category: {
      type: String,
      default: 'Market Report',
      trim: true
    },
    content: {
      type: String,
      default: ''
    },
    author: {
      type: String,
      default: 'Kilimo Coffee Editorial',
      trim: true
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    date: {
      type: String,
      default: () =>
        new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })
    },
    readTime: {
      type: String,
      default: '3 min read'
    },
    image: {
      type: String,
      default: ''
    },
    images: {
      type: [String],
      default: []
    },
    status: {
      type: String,
      enum: ['draft', 'published'],
      default: 'published',
      index: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('News', newsSchema);

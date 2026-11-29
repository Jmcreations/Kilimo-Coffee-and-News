const mongoose = require('mongoose');
const crypto = require('crypto');

const inquirySchema = new mongoose.Schema(
  {
    referenceCode: {
      type: String,
      unique: true,
      index: true
    },
    fullName: {
      type: String,
      required: true,
      trim: true
    },
    companyName: {
      type: String,
      trim: true,
      default: ''
    },
    country: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    phone: {
      type: String,
      trim: true,
      default: ''
    },
    beanType: {
      type: String,
      enum: ['Green Beans'],
      default: 'Green Beans'
    },
    grade: {
      type: String,
      required: true,
      enum: ['AA', 'AB', 'PB', 'E', 'C', 'TT']
    },
    preferredRegion: {
      type: String,
      trim: true,
      default: 'Any Highland Region'
    },
    volume: {
      type: String,
      required: true,
      trim: true
    },
    destination: {
      type: String,
      required: true,
      trim: true
    },
    incoterm: {
      type: String,
      trim: true,
      default: 'FOB Mombasa'
    },
    message: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: ['New', 'Quoted', 'Sample Sent', 'Contracted', 'Closed'],
      default: 'New'
    }
  },
  { timestamps: true }
);

inquirySchema.pre('validate', function (next) {
  if (!this.referenceCode) {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = crypto.randomInt(1000, 9999);
    this.referenceCode = `EXP-${datePart}-${randPart}`;
  }
  next();
});

module.exports = mongoose.model('Inquiry', inquirySchema);
